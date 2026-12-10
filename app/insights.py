"""Watched status (Jellyfin / Plex), storage space and statistics."""
from __future__ import annotations

import time
from collections import Counter
from datetime import datetime

import httpx

from . import core
from .core import APIError, arr, item_key, library_keys, load_config, load_history, load_library


def plex_configured(cfg: dict) -> bool:
    return bool((cfg.get("plex_url") or "").strip())


def jellyfin_configured(cfg: dict) -> bool:
    return bool((cfg.get("jellyfin_url") or "").strip())


# ── Watched status ────────────────────────────────────────────────────────────
def _merge(into: dict, key: str, rec: dict) -> None:
    """Combine what several users / servers know about one title: watched by anyone counts."""
    cur = into.get(key)
    if not cur:
        into[key] = rec
        return
    cur["played"] = cur["played"] or rec["played"]
    cur["pct"] = max(cur["pct"], rec["pct"])
    cur["last"] = max(filter(None, [cur["last"], rec["last"]]), default=None)
    cur["by"] = sorted(set(cur["by"]) | set(rec["by"]))


def _rec(played: bool, pct: float, last: str | None, who: str) -> dict:
    pct = 100 if played else max(0, min(99, round(pct)))
    return {"played": bool(played), "pct": pct, "last": (last or "")[:10] or None,
            "by": [who] if played or pct > 0 else []}


async def _jellyfin(cfg: dict, kind: str) -> dict:
    url = core.base_url(cfg.get("jellyfin_url", ""))
    headers = core._jellyfin_headers(cfg)

    async def get(path: str, params: dict | None = None):
        try:
            r = await core.client().get(url + path, params=params, headers=headers, timeout=60)
        except httpx.HTTPError as e:
            raise APIError(f"Jellyfin: {core._net_error(e)}") from e
        if r.status_code != 200:
            raise APIError(f"Jellyfin: {core._error_text(r)}")
        return r.json()

    users = [u for u in await get("/Users") if not (u.get("Policy") or {}).get("IsDisabled")]
    out: dict = {}
    for u in users:
        uid, name = u["Id"], u.get("Name", "Jellyfin")
        items = (await get("/Items", {
            "userId": uid, "Recursive": "true", "EnableUserData": "true",
            "IncludeItemTypes": "Movie" if kind == "movies" else "Series",
            "Fields": "ProviderIds,RecursiveItemCount",
        })).get("Items", [])
        last_ep: dict[str, str] = {}
        if kind == "series":  # a series has no own 'last played': take its latest watched episode
            eps = (await get("/Items", {
                "userId": uid, "Recursive": "true", "IncludeItemTypes": "Episode",
                "Filters": "IsPlayed", "EnableUserData": "true",
            })).get("Items", [])
            for ep in eps:
                d = (ep.get("UserData") or {}).get("LastPlayedDate")
                sid = ep.get("SeriesId")
                if d and sid and d > last_ep.get(sid, ""):
                    last_ep[sid] = d
        for it in items:
            ud = it.get("UserData") or {}
            ids = {k.lower(): v for k, v in (it.get("ProviderIds") or {}).items()}
            if kind == "movies":
                ticks, run = ud.get("PlaybackPositionTicks") or 0, it.get("RunTimeTicks") or 0
                rec = _rec(ud.get("Played", False), ticks / run * 100 if run else 0,
                           ud.get("LastPlayedDate"), name)
            else:
                total = it.get("RecursiveItemCount") or 0
                unplayed = ud.get("UnplayedItemCount")
                pct = (total - unplayed) / total * 100 if total and unplayed is not None else 0
                rec = _rec(ud.get("Played", False), pct, last_ep.get(it.get("Id")) or ud.get("LastPlayedDate"), name)
            for src in ("tmdb", "tvdb"):
                if ids.get(src):
                    _merge(out, f"{src}:{ids[src]}", dict(rec, by=list(rec["by"])))
    return out


async def _plex(cfg: dict, kind: str) -> dict:
    as_given = core.base_url((cfg.get("plex_url") or "").replace("/web", ""))
    base = core._plex_base(cfg)
    token = (cfg.get("plex_token") or "").strip()
    headers = {"Accept": "application/json", "X-Plex-Token": token}
    last_err = "no answer"
    for attempt in dict.fromkeys((as_given, base, base + ":32400")):  # the URL as typed first
        try:
            r = await core.client().get(f"{attempt}/library/sections", headers=headers, timeout=20)
        except httpx.HTTPError as e:
            last_err = core._net_error(e)
            continue
        if r.status_code == 200:
            base = attempt
            break
        last_err = f"HTTP {r.status_code}"
    else:
        raise APIError(f"Plex: {last_err}")
    want = "movie" if kind == "movies" else "show"
    out: dict = {}
    for d in r.json().get("MediaContainer", {}).get("Directory", []):
        if d.get("type") != want:
            continue
        try:
            rr = await core.client().get(f"{base}/library/sections/{d['key']}/all",
                                         params={"includeGuids": 1}, headers=headers, timeout=60)
            rr.raise_for_status()
        except httpx.HTTPError as e:
            raise APIError(f"Plex: {core._net_error(e)}") from e
        for m in rr.json().get("MediaContainer", {}).get("Metadata", []):
            last = m.get("lastViewedAt")
            last = datetime.fromtimestamp(last).strftime("%Y-%m-%d") if last else None
            if want == "movie":
                pct = (m.get("viewOffset") or 0) / m["duration"] * 100 if m.get("duration") else 0
                rec = _rec((m.get("viewCount") or 0) > 0, pct, last, "Plex")
            else:
                leaves, seen = m.get("leafCount") or 0, m.get("viewedLeafCount") or 0
                rec = _rec(bool(leaves) and seen >= leaves, seen / leaves * 100 if leaves else 0, last, "Plex")
            for g in m.get("Guid") or []:
                src, _, val = str(g.get("id", "")).partition("://")
                if src in ("tmdb", "tvdb") and val:
                    _merge(out, f"{src}:{val}", dict(rec, by=list(rec["by"])))
    return out


async def watched_map(cfg: dict, kind: str) -> tuple[dict, list[str], list[str]]:
    """{'tmdb:123': {...}} from every configured media server, the servers used, and errors."""
    out: dict = {}
    sources, errors = [], []
    for name, ok, fn in (("Jellyfin", jellyfin_configured(cfg), _jellyfin), ("Plex", plex_configured(cfg), _plex)):
        if not ok:
            continue
        try:
            for k, rec in (await fn(cfg, kind)).items():
                _merge(out, k, rec)
            sources.append(name)
        except APIError as e:
            errors.append(str(e))
        except Exception as e:  # noqa: BLE001 — an odd answer must not break the fetch
            errors.append(f"{name}: {e.__class__.__name__}")
    return out, sources, errors


def watched_for(item: dict, wmap: dict) -> dict | None:
    for src in ("tmdb", "tvdb"):
        v = item.get(f"{src}_id")
        if v and f"{src}:{v}" in wmap:
            return wmap[f"{src}:{v}"]
    return None


# ── Disk space ────────────────────────────────────────────────────────────────
_disk_cache: dict = {"at": 0.0, "data": None}


async def disks(force: bool = False) -> dict:
    """Storage disks as Radarr/Sonarr see them, with the root folders on each. Cached 5 minutes."""
    if not force and _disk_cache["data"] and time.time() - _disk_cache["at"] < 300:
        return _disk_cache["data"]
    cfg = load_config()
    found: list[dict] = []
    errors = []
    for service in ("Radarr", "Sonarr"):
        if not cfg.get(f"{service.lower()}_url"):
            continue
        try:
            space = await arr(cfg, service, "GET", "/api/v3/diskspace", timeout=15) or []
            roots = await arr(cfg, service, "GET", "/api/v3/rootfolder", timeout=15) or []
        except APIError as e:
            errors.append(str(e))
            continue
        for root in roots:
            rp = (root.get("path") or "").rstrip("/") or "/"
            # Radarr/Sonarr measure the root folder itself: that is the truth for this folder.
            free = int(root.get("freeSpace") or 0)
            total = int(root.get("totalSpace") or 0)
            if not total:
                # Older versions give no total: take it from the mount that holds this folder.
                # Never fall back to "/" — that is the container's own disk (the server SSD),
                # not the share the folder lives on.
                mounts = [d for d in space if d.get("path", "").rstrip("/") not in ("", "/")
                          and (rp == d["path"].rstrip("/") or rp.startswith(d["path"].rstrip("/") + "/"))]
                if mounts:
                    disk = max(mounts, key=lambda d: len(d["path"]))
                    total = int(disk.get("totalSpace") or 0)
                    free = free or int(disk.get("freeSpace") or 0)
            if not free and not total:
                continue
            # The same share mounted in Radarr and Sonarr reports the same free space: one disk
            tol = max((total or free) // 500, 2**30)
            same = next((f for f in found if abs(f["free"] - free) <= tol
                         and (not total or not f["total"] or f["total"] == total)), None)
            if same:
                same["roots"] = sorted(set(same["roots"]) | {rp})
                same["free"] = min(same["free"], free)
                same["total"] = same["total"] or total
            else:
                found.append({"total": total, "free": free, "roots": [rp]})
    data = {"disks": found, "errors": errors}
    _disk_cache.update(at=time.time(), data=data)
    return data


def blast_per_disk(disk_list: list[dict]) -> list[int]:
    """Space in the blast radius on each disk (items that know their root folder)."""
    lib, cfg = load_library(), load_config()
    ignored = set(cfg.get("ignored", []))
    out = [0] * len(disk_list)
    for kind in ("movies", "series"):
        for it in (lib.get(kind) or {}).get("items", []):
            if not it.get("providers") or it.get("status") != "Present":
                continue
            if item_key(kind, it.get("tmdb_id"), it.get("id")) in ignored:
                continue
            root = (it.get("root") or "").rstrip("/")
            idx = next((i for i, d in enumerate(disk_list) if root in d["roots"]), None)
            if idx is None and len(disk_list) == 1:
                idx = 0
            if idx is not None:
                out[idx] += int(it.get("size") or 0)
    return out


# ── Statistics ────────────────────────────────────────────────────────────────
def _when(e: dict) -> datetime | None:
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(str(e.get("deleted_at", ""))[:19], fmt)
        except ValueError:
            continue
    return None


def _split(v) -> list[str]:
    return [p.strip() for p in str(v or "").split(",") if p.strip() and p.strip() != "-"]


def stats() -> dict:
    history = load_history()
    keys = library_keys()
    dated = [(e, _when(e)) for e in history]
    dates = [d for _, d in dated if d]
    now = datetime.now()

    months: list[dict] = []
    if dates:
        y, m = min(dates).year, min(dates).month
        while (y, m) <= (now.year, now.month):
            months.append({"month": f"{y}-{m:02d}", "movies": 0, "series": 0, "bytes": 0})
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    by_month = {x["month"]: x for x in months}
    services: Counter = Counter()
    service_bytes: Counter = Counter()
    outcome = Counter()
    watched_known = watched = 0
    for e, d in dated:
        typ = "movies" if core.is_movie(e) else "series"
        size = int(e.get("size") or 0)
        if d:
            slot = by_month[f"{d.year}-{d.month:02d}"]
            slot[typ] += 1
            slot["bytes"] += size
        was = _split(e.get("providers"))
        for p in was:
            services[p] += 1
            service_bytes[p] += size
        if not was:
            services["Not on your services"] += 1
        tid = str(e.get("tmdb_id") or "-")
        if tid.isdigit() and item_key(e.get("type"), tid) in keys:
            outcome["back"] += 1
        elif "now_providers" not in e:
            outcome["unknown"] += 1
        elif _split(e.get("now_providers")):
            outcome["streaming"] += 1
        else:
            outcome["left"] += 1
        if e.get("watched"):
            watched_known += 1
            watched += bool(e["watched"].get("played"))

    sized = [e for e in history if int(e.get("size") or 0) > 0]
    biggest = sorted(sized, key=lambda e: -int(e["size"]))[:5]
    return {
        "total": len(history),
        "movies": sum(1 for e in history if core.is_movie(e)),
        "series": sum(1 for e in history if not core.is_movie(e)),
        "first": min(dates).strftime("%Y-%m-%d") if dates else None,
        "freed": core.freed_bytes(history)[0],
        "unconfirmed": core.freed_bytes(history)[1],
        "left_behind": sum(1 for e in history if e.get("leftover")),
        "sized": len(sized),
        "readded": sum(1 for e in history if e.get("readded_at")),
        "months": months,
        "services": [{"name": n, "count": c, "bytes": service_bytes.get(n, 0)}
                     for n, c in services.most_common()],
        "outcome": {k: outcome.get(k, 0) for k in ("streaming", "left", "back", "unknown")},
        "watched": {"known": watched_known, "played": watched},
        "biggest": [{"title": e.get("title"), "year": e.get("year"), "type": core.norm_type(e.get("type")),
                     "size": int(e["size"]), "deleted_at": e.get("deleted_at")} for e in biggest],
    }
