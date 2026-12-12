"""ntfy notifications and the automatic (scheduled) check."""
from __future__ import annotations

import asyncio
import base64
import os
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from . import core, cron
from .core import APIError, DATA_DIR, _lock, _read_json, _write_json, entry_id, item_key, load_config

STATE_FILE = DATA_DIR / "schedule.json"
TZ = ZoneInfo(os.environ.get("TZ") or "Etc/UTC")
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

NTFY_DEFAULTS = {
    "url": "https://ntfy.sh", "topic": "",
    "schedule": "off", "weekday": 0, "time": "09:00", "cron": "0 9 * * 1", "priority": 3,
    "events": {"new_targets": True, "readd": True, "summary": False, "nuked": False, "errors": True, "logins": False, "backups": False},
}

public_base = ""  # remembered from requests, for the links in notifications


def settings(cfg: dict | None = None) -> dict:
    raw = (cfg or load_config()).get("ntfy") or {}
    out = {**NTFY_DEFAULTS, **{k: v for k, v in raw.items() if k in NTFY_DEFAULTS}}
    out["events"] = {**NTFY_DEFAULTS["events"],
                     **{k: bool(v) for k, v in (raw.get("events") or {}).items() if k in NTFY_DEFAULTS["events"]}}
    return out


def clean(body: dict, current: dict) -> dict:
    """Validated ntfy settings from the settings form."""
    out = settings({"ntfy": {**current, **body}})
    out["url"] = core.base_url(str(out["url"] or "").strip()) or NTFY_DEFAULTS["url"]
    out["topic"] = str(out["topic"] or "").strip().strip("/")
    if out["schedule"] not in ("off", "daily", "weekly", "cron"):
        out["schedule"] = "off"
    out["cron"] = " ".join(str(out["cron"] or "").split()) or NTFY_DEFAULTS["cron"]
    if out["schedule"] == "cron" and (err := cron.error(out["cron"])):
        raise ValueError(f"Cron expression: {err}")
    try:
        out["weekday"] = min(6, max(0, int(out["weekday"])))
    except (TypeError, ValueError):
        out["weekday"] = 0
    try:
        h, m = str(out["time"]).split(":")[:2]
        out["time"] = f"{min(23, max(0, int(h))):02d}:{min(59, max(0, int(m))):02d}"
    except ValueError:
        out["time"] = "09:00"
    try:
        out["priority"] = min(5, max(1, int(out["priority"])))
    except (TypeError, ValueError):
        out["priority"] = 3
    return out


# ── Sending ───────────────────────────────────────────────────────────────────
async def send(cfg: dict, title: str, message: str, tags: list[str] | None = None,
               priority: int | None = None, click: str = "") -> None:
    n = settings(cfg)
    if not n["topic"]:
        raise APIError("ntfy: no topic set")
    token = (cfg.get("ntfy_token") or "").strip()
    headers = {}
    if token:
        headers["Authorization"] = ("Basic " + base64.b64encode(token.encode()).decode()
                                    if ":" in token else "Bearer " + token)
    body = {"topic": n["topic"], "title": title, "message": message,
            "tags": tags or [], "priority": priority or n["priority"]}
    if click or public_base:
        body["click"] = click if click.startswith("http") else public_base.rstrip("/") + "/" + click.lstrip("/")
    try:
        r = await core.client().post(n["url"], json=body, headers=headers, timeout=15)
    except httpx.HTTPError as e:
        raise APIError(f"ntfy: {core._net_error(e)}") from e
    if r.status_code >= 300:
        raise APIError(f"ntfy: {core._error_text(r)}")


async def send_quietly(cfg: dict, *args, **kw) -> None:
    try:
        await send(cfg, *args, **kw)
    except APIError:
        pass  # a missed notification must never break the action itself


def enabled(cfg: dict, event: str) -> bool:
    n = settings(cfg)
    return bool(n["topic"]) and n["events"].get(event, False)


def _lines(items: list[str], limit: int = 12) -> str:
    out = [f"• {t}" for t in items[:limit]]
    if len(items) > limit:
        out.append(f"…and {len(items) - limit} more")
    return "\n".join(out)


def nuked(cfg: dict, items: list[dict]) -> None:
    """Called after titles were nuked by hand."""
    if not items or not enabled(cfg, "nuked"):
        return
    size = sum(i.get("size") or 0 for i in items)
    title = f"Nuked {len(items)} title{'s' if len(items) != 1 else ''}" + (f" · {core.fmt_bytes(size)} freed" if size else "")
    task = asyncio.create_task(send_quietly(
        cfg, title, _lines([f"{i['title']} ({i['year']})" for i in items]), ["boom"], click="#/history"))
    core._tasks.add(task)
    task.add_done_callback(core._tasks.discard)


loop: asyncio.AbstractEventLoop | None = None  # set at startup; sign-in runs in a worker thread
_last_login_alert = 0.0


def failed_logins(cfg: dict, attempts: int) -> None:
    """Called from the sign-in route when wrong passwords pile up; at most one message an hour."""
    global _last_login_alert
    now = datetime.now().timestamp()
    if not enabled(cfg, "logins") or now - _last_login_alert < 3600 or loop is None:
        return
    _last_login_alert = now
    asyncio.run_coroutine_threadsafe(send_quietly(
        cfg, "Failed sign-ins on Nukarr",
        f"{attempts} wrong passwords or setup codes in the last 10 minutes, so sign-in is paused for 10 minutes. "
        "If that wasn't you, someone is trying to get in.", ["warning"], priority=4), loop)


# ── Automatic check ───────────────────────────────────────────────────────────
def _state() -> dict:
    with _lock:
        return _read_json(STATE_FILE, {})


def _save_state(**kw) -> None:
    with _lock:
        st = _read_json(STATE_FILE, {})
        st.update(kw)
        _write_json(STATE_FILE, st)


def last_slot(n: dict, now: datetime) -> datetime | None:
    """The most recent scheduled moment at or before now."""
    if n["schedule"] == "off":
        return None
    if n["schedule"] == "cron":
        try:
            return cron.parse(n["cron"]).last(now)
        except ValueError:
            return None
    h, m = map(int, n["time"].split(":"))
    slot = now.replace(hour=h, minute=m, second=0, microsecond=0)
    if n["schedule"] == "daily":
        return slot if slot <= now else slot - timedelta(days=1)
    slot -= timedelta(days=(slot.weekday() - n["weekday"]) % 7)
    return slot if slot <= now else slot - timedelta(days=7)


def next_slot(n: dict, now: datetime) -> datetime | None:
    if n["schedule"] == "cron":
        try:
            return cron.parse(n["cron"]).next(now)
        except ValueError:
            return None
    last = last_slot(n, now)
    if last is None:
        return None
    return last + timedelta(days=1 if n["schedule"] == "daily" else 7)


def status(cfg: dict | None = None) -> dict:
    n = settings(cfg)
    st = _state()
    nxt = next_slot(n, datetime.now(TZ))
    return {"last_check": st.get("last_check"), "last_result": st.get("last_result"),
            "next_check": nxt.strftime("%Y-%m-%d %H:%M") if nxt else None,
            "running": bool(_running and not _running.done()), "tz": TZ.key}


def _targets() -> dict[str, dict]:
    lib = core.load_library()
    ignored = set(load_config().get("ignored", []))
    out = {}
    for kind in ("movies", "series"):
        for it in (lib.get(kind) or {}).get("items", []):
            key = item_key(kind, it.get("tmdb_id"), it.get("id"))
            if it.get("providers") and key not in ignored:
                out[key] = {**it, "kind": kind}
    return out


async def _job(name: str, coro) -> str | None:
    """Run a fetch/rescan as a normal job (so the app shows its progress); returns its error."""
    while core.jobs.get(name, {}).get("running"):
        await asyncio.sleep(2)
    core.jobs[name] = {"running": True, "done": 0, "total": 0, "error": None, "message": None}
    await core._run(name, coro)
    return core.jobs[name]["error"]


async def run_check() -> str:
    cfg = load_config()
    had = {k: bool((core.load_library().get(k) or {}).get("fetched_at")) for k in ("movies", "series")}
    before = _targets()
    hist_before = {entry_id(e): e.get("now_providers") for e in core.load_history()}
    errors = []
    for kind, service in (("movies", "Radarr"), ("series", "Sonarr")):
        if cfg.get(f"{service.lower()}_url"):
            err = await _job(kind, core.fetch_library(kind))
            if err:
                errors.append(f"{service}: {str(err).removeprefix(service + ': ')}")
    if core.load_history() and (cfg.get("tmdb_key") or "").strip():
        err = await _job("rescan", core.rescan_history())
        if err:
            errors.append(f"History rescan: {err}")

    cfg = load_config()
    after = _targets()
    new = [after[k] for k in after if k not in before and had.get(after[k]["kind"])]
    lib_keys = core.library_keys()
    left = [e for e in core.load_history()
            if e.get("now_providers") == "-" and hist_before.get(entry_id(e)) not in (None, "-")
            and item_key(e.get("type"), e.get("tmdb_id")) not in lib_keys]

    sent = []
    if new and enabled(cfg, "new_targets"):
        size = sum(i.get("size") or 0 for i in new)
        await send_quietly(
            cfg, f"{len(new)} new target{'s' if len(new) != 1 else ''} in the blast radius"
            + (f" · {core.fmt_bytes(size)}" if size else ""),
            "Now on your streaming services, ready to nuke:\n"
            + _lines([f"{i['title']} ({i['year']}) — {', '.join(i['providers'])}" for i in new]),
            ["radioactive"], click="#/movies" if all(i["kind"] == "movies" for i in new) else "#/overview")
        sent.append(f"{len(new)} new")
    if left and enabled(cfg, "readd"):
        await send_quietly(
            cfg, f"{len(left)} nuked title{'s' if len(left) != 1 else ''} left your services",
            "No longer streaming on your services. Re-add them from History:\n"
            + _lines([f"{e['title']} ({e.get('year', '-')}) — was on {e.get('providers', '-')}" for e in left]),
            ["recycle"], click="#/history")
        sent.append(f"{len(left)} to re-add")
    size = sum(i.get("size") or 0 for i in after.values())
    if enabled(cfg, "summary") and not errors and after and size > 0:  # nothing to nuke: stay quiet
        movies = [i for i in after.values() if i["kind"] == "movies"]
        series = [i for i in after.values() if i["kind"] == "series"]
        await send_quietly(
            cfg, f"{core.fmt_bytes(size)} in the blast radius",
            f"{len(movies)} movie{'s' if len(movies) != 1 else ''} and {len(series)} series "
            "on your media shelf are also on your streaming services.", ["bomb"], click="#/overview")
    if errors and enabled(cfg, "errors"):
        await send_quietly(cfg, "Nukarr check failed", "\n".join(errors), ["warning"], priority=4, click="#/settings")

    result = ("Failed: " + "; ".join(errors)) if errors else (
        "Done" + (f" — notified: {', '.join(sent)}" if sent else " — nothing new"))
    _save_state(last_check=datetime.now(TZ).strftime("%Y-%m-%d %H:%M"), last_result=result)
    return result


_running: asyncio.Task | None = None


def run_now() -> bool:
    global _running
    if _running and not _running.done():
        return False
    _running = asyncio.create_task(run_check())
    core._tasks.add(_running)
    _running.add_done_callback(core._tasks.discard)
    return True


async def scheduler() -> None:
    """Checks every 30 seconds whether a scheduled moment has passed since the last check."""
    while True:
        await asyncio.sleep(30)
        try:
            n = settings()
            now = datetime.now(TZ)
            slot = last_slot(n, now)
            if slot is None:
                continue
            st = _state()
            armed = st.get("armed")
            if not armed:  # schedule just switched on: start counting from now, no instant run
                _save_state(armed=now.isoformat())
                continue
            ran = st.get("last_run_slot")
            if datetime.fromisoformat(armed) < slot and ran != slot.isoformat():
                _save_state(last_run_slot=slot.isoformat())
                run_now()
        except Exception:  # noqa: BLE001 — never let the loop die
            pass
