"""Nukarr core: settings, history, streaming services and the Radarr/Sonarr/TMDb/Plex/Jellyfin calls.

All data lives in one folder (DATA_DIR, /data in Docker):
  config.json    settings (servers, keys, country, services, re-add, ntfy, login)
  history.json   nuke history (the "deleted_at" key name is kept for older exports)
  library.json   last fetch of Radarr and Sonarr (so lists survive a restart)
  backups/       history backups, one per "Clear history" or "Back up now"
  backups/auto/  automatic history backups (the oldest go when the limit is reached)
"""
from __future__ import annotations

import asyncio
import colorsys
import copy
import hashlib
import json
import os
import re
import secrets
import threading
import time
from datetime import datetime
from pathlib import Path

import httpx

DATA_DIR = Path(os.environ.get("NUKARR_DATA_DIR", "/data")).resolve()
CONFIG_FILE = DATA_DIR / "config.json"
HISTORY_FILE = DATA_DIR / "history.json"
BACKUP_DIR = DATA_DIR / "backups"
AUTO_BACKUP_DIR = BACKUP_DIR / "auto"
LIBRARY_FILE = DATA_DIR / "library.json"
POSTER_FILE = DATA_DIR / "posters.json"
POSTER_BASE = "https://image.tmdb.org/t/p/w342"
COLOR_FILE = DATA_DIR / "provider_colors.json"
LOGO_DIR = DATA_DIR / "logos"
TMDB_IMG = os.environ.get("NUKARR_TMDB_IMG", "https://image.tmdb.org/t/p")
COLOR_MAX_AGE = 7 * 24 * 3600  # re-read the logos once a week
LOGO_MAX_BYTES = 1_000_000      # a TMDb w92 logo is a few KB
LOGO_MAX_PIXELS = 1024 * 1024   # refuse anything that is not logo-sized before decoding
LOGO_PATH = re.compile(r"^/[A-Za-z0-9_-]{1,64}\.(?:png|jpe?g)$")
DATA_DIR.mkdir(parents=True, exist_ok=True)

TMDB_BASE = os.environ.get("NUKARR_TMDB_BASE", "https://api.themoviedb.org/3")
WORKERS = 8  # parallel TMDb lookups

# ── Streaming services ─────────────────────────────
PROVIDER_MAP = {
    "Netflix": "Netflix", "Amazon Prime Video": "Prime Video", "Disney Plus": "Disney+",
    "Max": "HBO Max", "Apple TV Plus": "Apple TV+", "Paramount Plus": "Paramount+",
    "Peacock": "Peacock", "Crunchyroll": "Crunchyroll", "MUBI": "MUBI", "Plex": "Plex",
    "Tubi TV": "Tubi", "Pluto TV": "Pluto TV", "Videoland": "Videoland", "Viaplay": "Viaplay",
    "NPO Start": "NPO Start", "NPO Start Plus": "NPO Start Plus", "NLziet": "NLziet",
    "Film1": "Film1", "Pathe Thuis": "Pathe Thuis", "Picl": "Picl", "SkyShowtime": "SkyShowtime",
    "discovery+": "discovery+", "Hayu": "Hayu", "Mubi": "MUBI", "Starz": "Starz",
    "BritBox": "BritBox", "Curiosity Stream": "CuriosityStream", "Shudder": "Shudder",
    "Criterion Channel": "Criterion", "DocPlay": "DocPlay", "Plex Player": "Plex", "WOW": "WOW",
    "NLZIET": "NLziet", "Ziggo Go": "Ziggo Go", "ESPN": "ESPN", "Eurosport": "Eurosport",
    "RTL+": "RTL+", "Talpa TV": "Talpa TV", "Cinetree": "Cinetree", "MNDFL TV": "MNDFL TV",
    "OUTtv": "OUTtv", "Topic": "Topic", "MHz Choice": "MHz Choice", "Arrow": "Arrow",
}

PROVIDER_COLORS = {
    "Netflix": ("#e50914", "#ffffff"), "Prime Video": ("#00a8e1", "#ffffff"),
    "Disney+": ("#113ccf", "#ffffff"), "HBO Max": ("#5822b4", "#ffffff"),
    "Apple TV+": ("#1c1c1e", "#ffffff"), "Paramount+": ("#0064ff", "#ffffff"),
    "Peacock": ("#000000", "#ffffff"), "Crunchyroll": ("#f47521", "#ffffff"),
    "MUBI": ("#202020", "#ffffff"), "Plex": ("#e5a00d", "#000000"), "Tubi": ("#fa4b00", "#ffffff"),
    "Pluto TV": ("#fff200", "#000000"), "Videoland": ("#ff4500", "#ffffff"),
    "Viaplay": ("#1a1a6e", "#ffffff"), "NPO Start": ("#e2001a", "#ffffff"),
    "NPO Start Plus": ("#c8001a", "#ffffff"), "NLziet": ("#ff6600", "#ffffff"),
    "Film1": ("#1a1a1a", "#ffffff"), "Pathe Thuis": ("#c8000a", "#ffffff"),
    "Picl": ("#00b4d8", "#ffffff"), "SkyShowtime": ("#003087", "#ffffff"),
    "discovery+": ("#2175d9", "#ffffff"), "Hayu": ("#ff1f7a", "#ffffff"),
    "Starz": ("#000000", "#ffffff"), "BritBox": ("#003d6b", "#ffffff"),
    "CuriosityStream": ("#1c3a6e", "#ffffff"), "Shudder": ("#1a0a00", "#ff3300"),
    "Criterion": ("#c8000a", "#ffffff"), "WOW": ("#00c8ff", "#000000"),
    "Ziggo Go": ("#e2001a", "#ffffff"), "ESPN": ("#cc0000", "#ffffff"),
    "Eurosport": ("#003399", "#ffffff"), "RTL+": ("#ff0000", "#ffffff"),
    "Talpa TV": ("#ff6600", "#ffffff"), "Cinetree": ("#2d2d2d", "#ffffff"),
    "MNDFL TV": ("#5c2d91", "#ffffff"), "OUTtv": ("#e91e8c", "#ffffff"),
    "Topic": ("#1a1a2e", "#ffffff"), "MHz Choice": ("#003366", "#ffffff"),
    "Arrow": ("#8b0000", "#ffffff"), "DocPlay": ("#005f99", "#ffffff"),
}

# Real subscriptions that TMDb sometimes lists under "free"/"ads" instead of "flatrate"
ALSO_CHECK_FREE = {
    "Videoland", "NPO Start", "NPO Start Plus", "NLziet", "Tubi",
    "Pluto TV", "Plex", "RTL+", "Talpa TV",
}


def is_amazon_channel(name: str) -> bool:
    low = name.lower()
    return ("amazon channel" in low or "apple tv channel" in low
            or ("channel" in low and ("prime" in low or "amazon" in low)))


def normalize(name: str) -> str:
    return PROVIDER_MAP.get(name, name)


def region(cfg: dict) -> str:
    """The country whose streaming offers count (TMDb watch region), e.g. NL, US, GB."""
    r = str(cfg.get("region") or "NL").strip().upper()
    return r if re.fullmatch(r"[A-Z]{2}", r) else "NL"


def extract_providers(nl: dict, selected: set[str]) -> list[str]:
    found: list[str] = []
    for p in nl.get("flatrate", []) or []:
        name = normalize(p.get("provider_name", ""))
        if name in selected and name not in found and not is_amazon_channel(name):
            found.append(name)
    for category in ("free", "ads"):
        for p in nl.get(category, []) or []:
            name = normalize(p.get("provider_name", ""))
            if (name in ALSO_CHECK_FREE and name in selected
                    and name not in found and not is_amazon_channel(name)):
                found.append(name)
    return found


def badge_colors(name: str, logo_colors: dict | None = None) -> tuple[str, str]:
    """Colour from the service's TMDb logo; else the built-in table; else a stable hash colour."""
    if logo_colors is None:
        logo_colors = load_logo_colors()
    if name in logo_colors:
        return logo_colors[name]["bg"], logo_colors[name]["fg"]
    if name in PROVIDER_COLORS:
        return PROVIDER_COLORS[name]
    h = int(hashlib.md5(name.encode()).hexdigest()[:6], 16)
    r, g, b = colorsys.hls_to_rgb((h % 360) / 360, 0.35, 0.65)
    bg = "#{:02x}{:02x}{:02x}".format(int(r * 255), int(g * 255), int(b * 255))
    fg = "#ffffff" if (0.299 * r + 0.587 * g + 0.114 * b) < 0.5 else "#000000"
    return bg, fg


# Old Dutch service names TMDb has since changed (only used when the country is NL);
# renamed everywhere on the next sync. Later renames are found through TMDb's provider IDs.
LEGACY_RENAMES = {
    "Pathe Thuis": "Pathé Thuis", "Apple TV+": "Apple TV",
    "NPO Start Plus": "NPO Plus", "Ziggo Go": "Ziggo TV",
}


def all_providers(cfg: dict) -> list[str]:
    """The NL services TMDb knows (from the last sync); the old built-in list until then."""
    synced = load_logo_colors()
    if synced:
        names = set(synced)
    else:
        names = set(PROVIDER_MAP.values()) | set(cfg.get("custom_providers", []))
    return sorted((n for n in names if n and not is_amazon_channel(n)), key=str.lower)


# ── Files ─────────────────────────────────────────────────────────────────────
SECRET_KEYS = ["radarr_key", "sonarr_key", "tmdb_key", "plex_token", "jellyfin_key", "ntfy_token"]
URL_KEYS = ["radarr_url", "sonarr_url", "plex_url", "jellyfin_url"]
THEMES = ("missile", "raketa", "daodan", "sarukh")  # first one is the default

DEFAULTS: dict = {
    **{k: "" for k in URL_KEYS + SECRET_KEYS},
    "providers": [],
    "provider_scope": {},  # service -> "movies" or "series" when it only counts for one kind
    "custom_providers": [],
    "region": "NL",        # TMDb / JustWatch country (ISO 3166-1)
    "setup_done": False,   # first-run wizard finished
    "ignored": [],
    "ui": {"theme": "missile"},
    "readd": {"quality_profile": "HD-1080p",  # older installs: one profile for both
              "movie_quality_profile": "", "tv_quality_profile": "",
              "movie_root": "/movies", "tv_root": "/tv", "language_profile": "English"},
    "auth": {"username": "", "password_hash": "", "secret": ""},
}

_lock = threading.RLock()


def _read_json(path: Path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return copy.deepcopy(default)


def _write_json(path: Path, data) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp, path)
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def load_config() -> dict:
    with _lock:
        raw = _read_json(CONFIG_FILE, {})
        cfg = copy.deepcopy(DEFAULTS)
        for k, v in raw.items():  # unknown keys (e.g. bazarr_*) are kept as they are
            if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                cfg[k] = {**cfg[k], **v}
            else:
                cfg[k] = v
        if any(not str(k).startswith((MOVIE + ":", SERIES + ":")) for k in cfg.get("ignored", [])):
            cfg["ignored"] = [_norm_key(k) for k in cfg["ignored"]]  # Film:/Serie: -> movie:/series:
            _write_json(CONFIG_FILE, {**raw, "ignored": cfg["ignored"]})
        for k in ("movie_quality_profile", "tv_quality_profile"):  # split per app since 2.9.0
            if not cfg["readd"].get(k):
                cfg["readd"][k] = cfg["readd"].get("quality_profile") or ""
        if cfg["ui"].get("theme") not in THEMES:  # unknown theme -> the default
            cfg["ui"]["theme"] = THEMES[0]
        cfg["ui"].pop("terminal_font", None)  # option removed in 2.10.0
        if "setup_done" not in raw:  # installs from before the wizard are already set up
            cfg["setup_done"] = bool(raw.get("radarr_url") or raw.get("sonarr_url"))
        if not cfg["auth"].get("secret"):
            cfg["auth"]["secret"] = secrets.token_hex(32)
            _write_json(CONFIG_FILE, cfg)
        return cfg


def save_config(cfg: dict) -> None:
    with _lock:
        _write_json(CONFIG_FILE, cfg)


# ── Title types ───────────────────────────────────────────────────────────────
# History entries carry "type": "movie" or "series". Older files (and exports) used the
# Dutch "Film" / "Serie"; they are converted when read.
MOVIE, SERIES = "movie", "series"


def norm_type(t) -> str:
    return SERIES if str(t or "").strip().lower() in ("serie", "series", "tv", "show") else MOVIE


def is_movie(e: dict) -> bool:
    return norm_type(e.get("type")) == MOVIE


def norm_history(h) -> list[dict]:
    """A history list with every type as movie/series (accepts old Film/Serie files)."""
    out = []
    for e in h if isinstance(h, list) else []:
        if isinstance(e, dict):
            out.append({**e, "type": norm_type(e.get("type"))})
    return out


def _norm_key(k: str) -> str:
    typ, sep, rest = str(k).partition(":")
    return f"{norm_type(typ)}:{rest}" if sep else k


def load_history() -> list[dict]:
    with _lock:
        raw = _read_json(HISTORY_FILE, [])
        h = norm_history(raw)
        if h != raw:  # one-time conversion of Film/Serie
            _write_json(HISTORY_FILE, h)
        return h


def save_history(h: list[dict]) -> None:
    with _lock:
        _write_json(HISTORY_FILE, h)


def load_library() -> dict:
    with _lock:
        lib = _read_json(LIBRARY_FILE, {})
        return lib if isinstance(lib, dict) else {}


def counts_for(cfg: dict, kind: str, name: str) -> bool:
    """Whether a selected service counts for movies or series (provider_scope narrows it to one)."""
    scope = (cfg.get("provider_scope") or {}).get(name)
    return not scope or scope == kind


def scoped(cfg: dict, kind: str, names) -> list[str]:
    selected = set(cfg.get("providers", []))
    return [n for n in names or [] if n in selected and counts_for(cfg, kind, n)]


def skipped(cfg: dict, kind: str, names) -> list[str]:
    """Selected services a title is on that don't count for its kind (shown dimmed)."""
    selected = set(cfg.get("providers", []))
    return [n for n in names or [] if n in selected and not counts_for(cfg, kind, n)]


def apply_scope(cfg: dict) -> None:
    """Re-applies the selected services and their scope to the last fetch, without fetching again.
    'providers_all' keeps every selected service a title was found on; 'providers' is what counts."""
    with _lock:
        lib = _read_json(LIBRARY_FILE, {})
        if not isinstance(lib, dict):
            return
        for kind, section in lib.items():
            if kind not in ("movies", "series"):
                continue
            for it in (section or {}).get("items", []):
                every = it.get("providers_all", it.get("providers") or [])
                it["providers_all"] = every
                it["providers"] = scoped(cfg, kind, every)
                it["skipped"] = skipped(cfg, kind, every)
        _write_json(LIBRARY_FILE, lib)


def save_library(lib: dict) -> None:
    with _lock:
        _write_json(LIBRARY_FILE, lib)


def item_key(kind_or_type: str, tmdb_id, arr_id=None) -> str:
    """Stable key for a title: 'movie:913' / 'series:1399' (type first: TMDb movie and TV ids overlap)."""
    typ = MOVIE if kind_or_type == "movies" or norm_type(kind_or_type) == MOVIE else SERIES
    return f"{typ}:{tmdb_id}" if tmdb_id else f"{typ}:arr{arr_id}"


def _root(obj: dict) -> str | None:
    """Root folder of a Radarr movie / Sonarr series (to know which disk it is on)."""
    root = (obj.get("rootFolderPath") or "").rstrip("/")
    if not root and obj.get("path"):
        root = str(obj["path"]).rstrip("/").rsplit("/", 1)[0]
    return root or None


def poster_of(obj: dict) -> str | None:
    """Poster URL from a Radarr/Sonarr object (TMDb/TVDB remote URL, never the local one)."""
    for img in obj.get("images") or []:
        if img.get("coverType") == "poster" and img.get("remoteUrl"):
            return img["remoteUrl"]
    return None


# ── History backups ───────────────────────────────────────────────────────────
_BACKUP_NAME = re.compile(r"^(auto/)?history-\d{8}-\d{6}\.json$")


def backup_history(folder: Path | None = None) -> dict:
    """Write the current history to data/backups/history-YYYYmmdd-HHMMSS.json
    (or data/backups/auto/ for automatic backups)."""
    folder = folder or BACKUP_DIR
    with _lock:
        h = load_history()
        folder.mkdir(parents=True, exist_ok=True)
        name = datetime.now().strftime("history-%Y%m%d-%H%M%S.json")
        path = folder / name
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(h, indent=2, ensure_ascii=False), encoding="utf-8")
        try:
            os.chmod(tmp, 0o600)  # only the container user can read it, like config.json
        except OSError:
            pass
        tmp.replace(path)
        if len(json.loads(path.read_text(encoding="utf-8"))) != len(h):  # read back before anyone relies on it
            raise APIError("The backup could not be verified.")
    rel = name if folder == BACKUP_DIR else f"{folder.name}/{name}"
    return {"name": rel, "count": len(h)}


def _backup_files() -> list[tuple[Path, str]]:
    """(path, 'manual' | 'auto') for every backup file, newest first."""
    out = []
    for folder, kind in ((BACKUP_DIR, "manual"), (AUTO_BACKUP_DIR, "auto")):
        if folder.is_dir():
            out += [(p, kind) for p in folder.glob("history-*.json") if _BACKUP_NAME.match(p.name)]
    return sorted(out, key=lambda x: x[0].name, reverse=True)


def history_backups() -> list[dict]:
    out = []
    for p, kind in _backup_files():
        try:
            count = len(json.loads(p.read_text(encoding="utf-8")))
            size = p.stat().st_size
        except (OSError, ValueError):
            continue
        out.append({"name": p.name if kind == "manual" else f"auto/{p.name}", "count": count, "kind": kind,
                    "size": size, "at": datetime.strptime(p.name[8:23], "%Y%m%d-%H%M%S").strftime("%Y-%m-%d %H:%M:%S")})
    return out


def read_backup(name: str) -> list[dict]:
    if not _BACKUP_NAME.match(name or ""):
        raise APIError("Unknown backup.")
    path = BACKUP_DIR / name
    if not path.is_file():
        raise APIError("That backup no longer exists.")
    return norm_history(json.loads(path.read_text(encoding="utf-8")))


def entry_id(e: dict) -> str:
    return f"{e.get('type','')}|{e.get('tmdb_id','')}|{e.get('deleted_at','')}|{e.get('title','')}"


def library_keys(lib: dict | None = None) -> set[str]:
    """'movie:913', 'series:1399' — type is part of the key, so a movie and a series
    with the same TMDb number are never mixed up."""
    lib = lib if lib is not None else load_library()
    keys = set()
    for kind, typ in (("movies", MOVIE), ("series", SERIES)):
        for it in (lib.get(kind) or {}).get("items", []):
            if it.get("tmdb_id"):
                keys.add(f"{typ}:{it['tmdb_id']}")
    return keys


def now_str() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M")


# ── HTTP ──────────────────────────────────────────────────────────────────────
class APIError(Exception):
    pass


_client: httpx.AsyncClient | None = None


def client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=20, follow_redirects=True,
                                    headers={"User-Agent": "Nukarr/2.0"})
    return _client


def fmt_bytes(n: int) -> str:
    """Same style as the web app: 6.0 GB, 43 GB, 1.2 TB."""
    for unit, size in (("TB", 1e12), ("GB", 1e9), ("MB", 1e6)):
        if n >= size:
            v = n / size
            return f"{v:.1f} {unit}" if v < 10 else f"{v:.0f} {unit}"
    return f"{n} B"


def base_url(url: str) -> str:
    url = (url or "").strip().rstrip("/")
    if url and not url.lower().startswith("http"):
        url = "https://" + url
    return url


def _error_text(r: httpx.Response) -> str:
    try:
        j = r.json()
        if isinstance(j, list):
            msgs = [x.get("errorMessage") for x in j if isinstance(x, dict) and x.get("errorMessage")]
            if msgs:
                return "; ".join(msgs)
        if isinstance(j, dict):
            for k in ("message", "status_message", "error"):
                if j.get(k):
                    return f"HTTP {r.status_code}: {j[k]}"
    except Exception:
        pass
    if r.status_code == 401:
        return "HTTP 401: wrong API key or token"
    return f"HTTP {r.status_code}"


def _net_error(e: Exception) -> str:
    if isinstance(e, httpx.ConnectError):
        host = ""
        try:
            host = f" {e.request.url.host}:{e.request.url.port or ''}".rstrip(":")
        except RuntimeError:
            pass
        return f"can't connect to{host} — check the address and the port"
    if isinstance(e, httpx.TimeoutException):
        return "no answer in time (timeout)"
    text = str(e) or e.__class__.__name__
    return text[:160]


async def arr(cfg: dict, service: str, method: str, path: str,
              params: dict | None = None, body=None, timeout: float = 60):
    prefix = "radarr" if service == "Radarr" else "sonarr"
    url, key = base_url(cfg.get(f"{prefix}_url", "")), (cfg.get(f"{prefix}_key") or "").strip()
    if not url:
        raise APIError(f"{service}: no URL configured")
    if not key:
        raise APIError(f"{service}: no API key configured")
    try:
        r = await client().request(method, url + path, params=params, json=body,
                                   headers={"X-Api-Key": key}, timeout=timeout)
    except httpx.HTTPError as e:
        raise APIError(f"{service}: {_net_error(e)}") from e
    if r.status_code >= 300:
        raise APIError(f"{service}: {_error_text(r)}")
    return r.json() if r.content else None


async def tmdb(cfg: dict, path: str, params: dict | None = None) -> dict:
    token = "".join((cfg.get("tmdb_key") or "").split())
    if not token:
        raise APIError("TMDb: no token configured")
    try:
        r = await client().get(TMDB_BASE + path, params=params, timeout=15,
                               headers={"Authorization": "Bearer " + token, "accept": "application/json"})
    except httpx.HTTPError as e:
        raise APIError(f"TMDb: {_net_error(e)}") from e
    if r.status_code != 200:
        raise APIError(f"TMDb: {_error_text(r)}")
    return r.json()


async def providers_for(cfg: dict, is_movie: bool, tmdb_id, selected: set[str]) -> list[str] | None:
    """None = request failed (a rescan then keeps the previous value)."""
    try:
        j = await tmdb(cfg, f"/{'movie' if is_movie else 'tv'}/{tmdb_id}/watch/providers")
    except APIError:
        return None
    return extract_providers((j.get("results") or {}).get(region(cfg)) or {}, selected)


FALLBACK_REGIONS = {  # used until a TMDb token is set
    "AU": "Australia", "AT": "Austria", "BE": "Belgium", "BR": "Brazil", "CA": "Canada",
    "DK": "Denmark", "FI": "Finland", "FR": "France", "DE": "Germany", "IE": "Ireland",
    "IT": "Italy", "JP": "Japan", "MX": "Mexico", "NL": "Netherlands", "NZ": "New Zealand",
    "NO": "Norway", "PL": "Poland", "PT": "Portugal", "ES": "Spain", "SE": "Sweden",
    "CH": "Switzerland", "GB": "United Kingdom", "US": "United States of America",
}


async def regions(cfg: dict) -> list[dict]:
    """Countries TMDb has streaming data for: [{code, name}], sorted by name."""
    found = dict(FALLBACK_REGIONS)
    if (cfg.get("tmdb_key") or "").strip():
        try:
            j = await tmdb(cfg, "/watch/providers/regions", {"language": "en-US"})
            found = {r["iso_3166_1"]: r.get("english_name") or r["iso_3166_1"]
                     for r in j.get("results", []) if r.get("iso_3166_1")}
        except APIError:
            pass
    return sorted(({"code": c, "name": n} for c, n in found.items()), key=lambda r: r["name"])


async def readd_options(cfg: dict) -> dict:
    """Quality profiles, root folders and language profiles as Radarr/Sonarr have them."""
    out: dict = {}
    for service, key in (("Radarr", "radarr"), ("Sonarr", "sonarr")):
        if not cfg.get(f"{key}_url"):
            out[key] = {"configured": False}
            continue
        try:
            qp = await arr(cfg, service, "GET", "/api/v3/qualityprofile", timeout=10) or []
            rf = await arr(cfg, service, "GET", "/api/v3/rootfolder", timeout=10) or []
            entry = {"configured": True, "ok": True,
                     "quality_profiles": [q.get("name") for q in qp if q.get("name")],
                     "root_folders": [r.get("path", "").rstrip("/") or "/" for r in rf if r.get("path")]}
            if service == "Sonarr":
                try:  # Sonarr v3 only; v4 has no language profiles
                    lp = await arr(cfg, service, "GET", "/api/v3/languageprofile", timeout=10) or []
                    entry["language_profiles"] = [x.get("name") for x in lp if x.get("name")]
                except APIError:
                    entry["language_profiles"] = []
            out[key] = entry
        except APIError as e:
            out[key] = {"configured": True, "ok": False, "error": str(e).removeprefix(f"{service}: ")}
    return out


async def tmdb_from_tvdb(cfg: dict, tvdb_id) -> int | None:
    try:
        j = await tmdb(cfg, f"/find/{tvdb_id}", {"external_source": "tvdb_id"})
    except APIError:
        return None
    res = j.get("tv_results") or []
    return res[0].get("id") if res else None


async def tvdb_from_tmdb(cfg: dict, tmdb_id) -> int | None:
    try:
        j = await tmdb(cfg, f"/tv/{tmdb_id}/external_ids")
    except APIError:
        return None
    return j.get("tvdb_id")


# ── Background jobs (fetch + rescan) ──────────────────────────────────────────
jobs: dict[str, dict] = {}       # "movies" | "series" | "rescan" -> {running, done, total, error, message}
_tasks: set[asyncio.Task] = set()


def start(name: str, coro) -> bool:
    if jobs.get(name, {}).get("running"):
        coro.close()
        return False
    jobs[name] = {"running": True, "done": 0, "total": 0, "error": None, "message": None}
    task = asyncio.create_task(_run(name, coro))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return True


async def _run(name: str, coro):
    try:
        await coro
    except Exception as e:  # noqa: BLE001 — shown in the UI
        jobs[name]["error"] = str(e) or e.__class__.__name__
    finally:
        jobs[name]["running"] = False


async def fetch_library(kind: str) -> None:
    cfg = load_config()
    selected = set(cfg.get("providers", []))
    job = jobs[kind]
    service = "Radarr" if kind == "movies" else "Sonarr"
    try:  # quality profile names by id, for the Quality column
        profiles = {q["id"]: q.get("name") for q in await arr(cfg, service, "GET", "/api/v3/qualityprofile", timeout=15) or []}
    except (APIError, KeyError, TypeError):
        profiles = {}
    if kind == "movies":
        raw = await arr(cfg, "Radarr", "GET", "/api/v3/movie")
        base = [{
            "id": m["id"], "title": m.get("title") or "-",
            "year": str(m.get("year") or "-"),
            "status": "Present" if m.get("hasFile") else "Monitored",
            "size": int(m.get("sizeOnDisk") or 0),
            "tmdb_id": m.get("tmdbId") or None, "tvdb_id": None,
            "poster": poster_of(m), "root": _root(m), "path": m.get("path") or None,
            "quality": profiles.get(m.get("qualityProfileId")),
        } for m in raw or []]
    else:
        raw = await arr(cfg, "Sonarr", "GET", "/api/v3/series")
        base = []
        for s in raw or []:
            stats = s.get("statistics") or {}
            files = stats.get("episodeFileCount", s.get("episodeFileCount", 0)) or 0
            base.append({
                "id": s["id"], "title": s.get("title") or "-",
                "year": str(s.get("year") or "-"),
                "status": "Present" if files > 0 else "Monitored",
                "size": int(stats.get("sizeOnDisk") or s.get("sizeOnDisk") or 0),
                "tmdb_id": s.get("tmdbId") or None, "tvdb_id": s.get("tvdbId") or None,
                "poster": poster_of(s), "root": _root(s), "path": s.get("path") or None,
                "quality": profiles.get(s.get("qualityProfileId")),
            })
    job["total"] = len(base)
    sem = asyncio.Semaphore(WORKERS)
    has_token = bool((cfg.get("tmdb_key") or "").strip())

    async def one(it: dict) -> dict:
        async with sem:
            if has_token and not it["tmdb_id"] and it["tvdb_id"]:
                it["tmdb_id"] = await tmdb_from_tvdb(cfg, it["tvdb_id"])
            found = None
            if has_token and it["tmdb_id"]:
                found = await providers_for(cfg, kind == "movies", it["tmdb_id"], selected)
            it["providers_all"] = found or []
            it["providers"] = scoped(cfg, kind, found)
            it["skipped"] = skipped(cfg, kind, found)
            job["done"] += 1
            return it

    items = await asyncio.gather(*(one(i) for i in base))
    items.sort(key=lambda x: x["title"].lower())
    from .insights import watched_for, watched_map  # here to avoid a circular import
    wmap, wsources, werrors = await watched_map(cfg, kind)
    for it in items:
        it["watched"] = watched_for(it, wmap)
    lib = load_library()
    lib[kind] = {"items": items, "fetched_at": now_str(),
                 "watched_from": wsources, "watched_errors": werrors}
    save_library(lib)
    avail = sum(1 for i in items if i["providers"])
    pct = round(avail / len(items) * 100) if items else 0
    job["message"] = f"{len(items)} items | {avail} available ({pct}%)"


async def delete_items(kind: str, ids: list[int]) -> dict:
    cfg = load_config()
    lib = load_library()
    section = lib.get(kind) or {"items": []}
    by_id = {it["id"]: it for it in section["items"]}
    deleted, errors = [], []  # "deleted" = nuked
    history = load_history()
    for i in ids:
        it = by_id.get(i)
        if not it:
            continue
        try:
            if kind == "movies":
                await arr(cfg, "Radarr", "DELETE", f"/api/v3/movie/{i}",
                          {"deleteFiles": "true", "addImportExclusion": "false"})
            else:
                await arr(cfg, "Sonarr", "DELETE", f"/api/v3/series/{i}", {"deleteFiles": "true"})
        except APIError as e:
            errors.append(f"{it['title']}: {e}")
            continue
        history.insert(0, {
            "title": it["title"], "year": it["year"],
            "type": MOVIE if kind == "movies" else SERIES,
            "tmdb_id": str(it["tmdb_id"]) if it.get("tmdb_id") else "-",
            "providers": ", ".join(it["providers"]) if it.get("providers") else "-",
            "deleted_at": now_str(),
            "size": it.get("size", 0),
            "poster": it.get("poster"),
            "watched": it.get("watched"),
            "path": it.get("path"),
            **({"verify_pending": False} if it.get("path") else {}),
        })
        section["items"] = [x for x in section["items"] if x["id"] != i]
        deleted.append(it["title"])
    lib[kind] = section
    save_library(lib)
    save_history(history)
    if deleted:
        verify_nuked_soon()
    return {"deleted": deleted, "errors": errors}


def freed_bytes(history: list[dict]) -> tuple[int, int]:
    """(confirmed, unconfirmed) bytes freed; titles whose folder was left behind are unconfirmed."""
    ok = sum(int(e.get("size") or 0) for e in history if not e.get("leftover"))
    return ok, sum(int(e.get("size") or 0) for e in history if e.get("leftover"))


# ── Did the files really go? ──────────────────────────────────────────────────
# Radarr/Sonarr answer the DELETE right away and remove the files afterwards in the
# background. If that fails (e.g. "Directory not empty" on an SMB share) the folder stays.
# A folder that no movie/series owns any more is listed in the root folder's
# "unmappedFolders", so that is checked — no file access needed.
VERIFY_DELAYS = (60, 300)  # seconds: first look, then confirm before warning
_verify_task: asyncio.Task | None = None


def _norm_path(p) -> str:
    return str(p or "").replace("\\", "/").rstrip("/")


async def leftover_folders(cfg: dict) -> dict[str, set[str]]:
    """{'movie': {...paths}, 'series': {...}} of folders in the root folders that Radarr/Sonarr
    no longer own. A service that can't be reached is left out (unknown, not 'gone')."""
    out: dict[str, set[str]] = {}
    for typ, service in ((MOVIE, "Radarr"), (SERIES, "Sonarr")):
        if not cfg.get(f"{service.lower()}_url"):
            continue
        try:
            roots = await arr(cfg, service, "GET", "/api/v3/rootfolder", timeout=20) or []
        except APIError:
            continue
        out[typ] = {_norm_path(u.get("path")) for r in roots for u in (r.get("unmappedFolders") or [])
                    if u.get("path")}
    return out


async def verify_nuked(only_pending: bool = False) -> list[dict]:
    """Check nuked titles whose files are not confirmed gone. Sets/clears "leftover" on history
    entries and returns the entries that newly got a leftover flag."""
    cfg = load_config()
    found = await leftover_folders(cfg)
    if not found:
        return []
    newly = []
    with _lock:
        history = load_history()
        changed = False
        for e in history:
            path, typ = _norm_path(e.get("path")), norm_type(e.get("type"))
            if not path or typ not in found or e.get("files_gone"):
                continue
            if only_pending and "leftover" not in e and e.get("verify_pending") is None:
                continue
            if path in found[typ]:
                if "leftover" not in e:
                    if e.get("verify_pending"):  # seen twice: really left behind
                        e["leftover"] = {"path": e["path"], "since": now_str()}
                        e.pop("verify_pending", None)
                        newly.append(e)
                    else:
                        e["verify_pending"] = True
                    changed = True
            else:
                e.pop("leftover", None)
                e.pop("verify_pending", None)
                e["files_gone"] = True
                changed = True
        if changed:
            save_history(history)
    return newly


async def _verify_after_nuke() -> None:
    from . import notify  # here to avoid a circular import
    for delay in VERIFY_DELAYS:
        await asyncio.sleep(delay)
        newly = await verify_nuked(only_pending=True)
        if newly:
            cfg = load_config()
            if notify.enabled(cfg, "errors"):
                await notify.send_quietly(
                    cfg, f"Files left behind for {len(newly)} nuked title{'s' if len(newly) != 1 else ''}",
                    "Removed from Radarr/Sonarr, but the folder is still in your storage:\n"
                    + "\n".join(f"• {e['title']} — {e['leftover']['path']}" for e in newly[:12]),
                    ["warning"], priority=4, click="#/history")


def verify_nuked_soon() -> None:
    """Check in the background whether just-nuked folders really disappear."""
    global _verify_task
    if _verify_task and not _verify_task.done():
        _verify_task.cancel()  # restart the timer: one check covers every recent nuke
    _verify_task = asyncio.create_task(_verify_after_nuke())
    _tasks.add(_verify_task)
    _verify_task.add_done_callback(_tasks.discard)


async def rescan_history() -> None:
    cfg = load_config()
    if not (cfg.get("tmdb_key") or "").strip():
        raise APIError("No TMDb token configured")
    selected = set(cfg.get("providers", []))
    snapshot = load_history()
    job = jobs["rescan"]
    job["total"] = len(snapshot)
    sem = asyncio.Semaphore(WORKERS)
    results: dict[str, str] = {}
    failed = 0

    async def one(e: dict):
        nonlocal failed
        async with sem:
            tid = str(e.get("tmdb_id") or "-")
            if not tid.isdigit():
                results[entry_id(e)] = "-"
            else:
                found = await providers_for(cfg, is_movie(e), tid, selected)
                if found is None:
                    failed += 1
                else:
                    results[entry_id(e)] = ", ".join(found) if found else "-"
            job["done"] += 1

    await asyncio.gather(*(one(e) for e in snapshot))
    history = load_history()  # deletions during the rescan are kept
    for e in history:
        if entry_id(e) in results:
            e["now_providers"] = results[entry_id(e)]
    save_history(history)
    try:
        await verify_nuked()  # also see whether left-behind folders were cleaned up
    except Exception:  # noqa: BLE001 — the rescan itself succeeded
        pass
    job["message"] = ("Rescan complete" if not failed
                      else f"Rescan complete — {failed} failed (kept previous value)")


def _pick(items: list[dict], name: str) -> dict | None:
    for it in items or []:
        if str(it.get("name", "")).lower() == name.lower():
            return it
    return (items or [None])[0]


def _choose(items: list[dict], wanted: str | None, default: str, what: str, service: str) -> dict | None:
    """The profile picked in the re-add dialog (must exist), else the one from Settings
    (falls back to the first when Settings names one that is gone)."""
    if wanted:
        for it in items or []:
            if str(it.get("name", "")).lower() == wanted.lower():
                return it
        raise APIError(f"{service} has no {what} '{wanted}'.")
    return _pick(items, default)


async def _root_folder(cfg: dict, service: str, wanted: str | None, default: str) -> str:
    """Root folder picked in the dialog; only folders Radarr/Sonarr actually have are accepted."""
    if not wanted:
        return default
    folders = await arr(cfg, service, "GET", "/api/v3/rootfolder") or []
    paths = {str(f.get("path", "")).rstrip("/") or "/" for f in folders if f.get("path")}
    if wanted.rstrip("/") not in paths:
        raise APIError(f"{service} has no root folder '{wanted}'.")
    return wanted


async def readd(entry: dict, choice: dict | None = None) -> str:
    """Re-add a nuked title. choice may hold quality_profile, root_folder and language_profile
    picked in the re-add dialog; anything missing comes from Settings."""
    cfg = load_config()
    opts = cfg["readd"]
    choice = {k: str(v).strip() for k, v in (choice or {}).items() if v and str(v).strip()}
    title, tid = entry.get("title", "?"), str(entry.get("tmdb_id") or "-")
    if not tid.isdigit():
        raise APIError(f"No TMDb ID stored for '{title}' — cannot re-add.")
    if is_movie(entry):
        qp = _choose(await arr(cfg, "Radarr", "GET", "/api/v3/qualityprofile"),
                     choice.get("quality_profile"), opts["movie_quality_profile"], "quality profile", "Radarr")
        if not qp:
            raise APIError("Radarr: no quality profiles found.")
        root = await _root_folder(cfg, "Radarr", choice.get("root_folder"), opts["movie_root"])
        movie = await arr(cfg, "Radarr", "GET", "/api/v3/movie/lookup/tmdb", {"tmdbId": tid})
        if not isinstance(movie, dict) or not movie.get("title"):
            raise APIError(f"Radarr could not find TMDb ID {tid}.")
        if movie.get("id"):
            raise APIError(f"'{title}' is already in Radarr.")
        movie.update({"qualityProfileId": qp["id"], "rootFolderPath": root,
                      "monitored": True, "minimumAvailability": "announced",
                      "addOptions": {"searchForMovie": True}})
        added = await arr(cfg, "Radarr", "POST", "/api/v3/movie", body=movie)
        _add_to_library("movies", added, movie)
        return f"Re-added '{title}' ({entry.get('year','-')}) to Radarr with {qp['name']}."
    tvdb = await tvdb_from_tmdb(cfg, tid)
    if not tvdb:
        raise APIError(f"Could not find a TVDB ID for '{title}' — cannot re-add to Sonarr.")
    qp = _choose(await arr(cfg, "Sonarr", "GET", "/api/v3/qualityprofile"),
                 choice.get("quality_profile"), opts["tv_quality_profile"], "quality profile", "Sonarr")
    if not qp:
        raise APIError("Sonarr: no quality profiles found.")
    root = await _root_folder(cfg, "Sonarr", choice.get("root_folder"), opts["tv_root"])
    found = await arr(cfg, "Sonarr", "GET", "/api/v3/series/lookup", {"term": f"tvdb:{tvdb}"})
    if not found:
        raise APIError(f"Sonarr could not find TVDB ID {tvdb}.")
    series = found[0]
    if series.get("id"):
        raise APIError(f"'{title}' is already in Sonarr.")
    try:  # Sonarr v3 needs a language profile; v4 ignores it
        lps = await arr(cfg, "Sonarr", "GET", "/api/v3/languageprofile")
    except APIError:
        lps = None
    if lps:
        lp = _choose(lps, choice.get("language_profile"), opts["language_profile"], "language profile", "Sonarr")
        if lp:
            series["languageProfileId"] = lp["id"]
    series.update({"qualityProfileId": qp["id"], "rootFolderPath": root,
                   "monitored": True, "seasonFolder": True,
                   "addOptions": {"monitor": "all", "searchForMissingEpisodes": True,
                                  "searchForCutoffUnmetEpisodes": False}})
    added = await arr(cfg, "Sonarr", "POST", "/api/v3/series", body=series)
    _add_to_library("series", added, series, tmdb_id=int(tid))
    return f"Re-added '{title}' ({entry.get('year','-')}) to Sonarr with {qp['name']}."


def _add_to_library(kind: str, added, fallback: dict, tmdb_id: int | None = None) -> None:
    """Put a re-added title in the cached library so 'In library' is right immediately."""
    src = added if isinstance(added, dict) and added.get("id") else fallback
    lib = load_library()
    section = lib.setdefault(kind, {"items": [], "fetched_at": now_str()})
    section["items"].append({
        "id": src.get("id") or 0, "title": src.get("title") or "-",
        "year": str(src.get("year") or "-"), "status": "Monitored", "size": 0,
        "tmdb_id": tmdb_id or src.get("tmdbId"), "tvdb_id": src.get("tvdbId"), "providers": [],
        "poster": poster_of(src),
    })
    section["items"].sort(key=lambda x: x["title"].lower())
    save_library(lib)


# ── Posters ───────────────────────────────────────────────────────────────────
async def poster_url(typ: str, tmdb_id: str) -> str | None:
    """Poster for a title, looked up once on TMDb and cached in posters.json."""
    key = item_key(typ, tmdb_id)
    with _lock:
        cache = _read_json(POSTER_FILE, {})
        if any(not k.startswith((MOVIE + ":", SERIES + ":")) for k in cache):
            cache = {_norm_key(k): v for k, v in cache.items()}  # Film:/Serie: keys from older versions
            _write_json(POSTER_FILE, cache)
    if key in cache:
        return cache[key]
    for kind in ("movies", "series"):
        for it in (load_library().get(kind) or {}).get("items", []):
            if item_key(kind, it.get("tmdb_id"), it.get("id")) == key and it.get("poster"):
                return it["poster"]
    cfg = load_config()
    try:
        j = await tmdb(cfg, f"/{'movie' if norm_type(typ) == MOVIE else 'tv'}/{tmdb_id}")
    except APIError:
        return None  # not cached: try again next time
    url = POSTER_BASE + j["poster_path"] if j.get("poster_path") else None
    with _lock:
        cache = _read_json(POSTER_FILE, {})
        cache[key] = url
        _write_json(POSTER_FILE, cache)
    return url


# ── Service colours from TMDb logos ───────────────────────────────────────────
def load_logo_colors() -> dict:
    with _lock:
        return _read_json(COLOR_FILE, {}).get("providers", {})


def _hex(rgb) -> str:
    return "#{:02x}{:02x}{:02x}".format(*rgb)


def _text_on(rgb) -> str:
    """White text like most streaming logos, black only on light colours (yellow, white)."""
    def lin(c):
        c /= 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    lum = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])
    return "#ffffff" if 1.05 / (lum + 0.05) >= 2.4 else "#000000"


def logo_color(data: bytes) -> tuple[str, str]:
    """Brand colour of a logo tile: its background if that is colourful,
    otherwise the main colourful mark on it (Netflix: red N on black)."""
    from io import BytesIO

    from PIL import Image
    if len(data) > LOGO_MAX_BYTES:
        raise ValueError("logo too large")
    with Image.open(BytesIO(data), formats=["PNG", "JPEG"]) as src:  # nothing else gets decoded
        if src.width * src.height > LOGO_MAX_PIXELS:
            raise ValueError("logo too large")
        im = src.convert("RGB")
    im.thumbnail((64, 64))
    q = im.quantize(colors=8, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    counts = sorted(q.getcolors(), reverse=True)
    total = sum(c for c, _ in counts)
    cand = []
    for c, i in counts:
        rgb = tuple(pal[i * 3:i * 3 + 3])
        _, l, sat = colorsys.rgb_to_hls(*(v / 255 for v in rgb))
        cand.append((c / total, rgb, l, sat))
    share, rgb, l, sat = cand[0]
    colourful = lambda x: x[3] >= 0.35 and 0.08 <= x[2] <= 0.9  # noqa: E731
    if not colourful(cand[0]):
        marks = [x for x in cand[1:] if colourful(x) and x[0] >= 0.06 and x[2] >= 0.15]
        if marks:
            rgb = marks[0][1]
    return _hex(rgb), _text_on(rgb)


async def refresh_logo_colors(force: bool = False, wanted: set[str] | None = None) -> int:
    """Read the service logos for the configured country from TMDb and store their colours.
    Runs fully once a week, when the country changes, or sooner when a service in `wanted`
    has no colour yet. Returns how many changed."""
    cfg = load_config()
    if not (cfg.get("tmdb_key") or "").strip():
        return 0
    with _lock:
        stored = _read_json(COLOR_FILE, {})
    have = stored.get("providers", {})
    same_region = stored.get("region", "NL") == region(cfg)
    old_ids = stored.get("ids", {}) if same_region else {}  # renames only within one country
    fresh = same_region and time.time() - stored.get("checked", 0) < COLOR_MAX_AGE
    missing = (wanted or set()) - set(have) - set(stored.get("not_on_tmdb", []))
    if not force and fresh and not missing:
        return 0
    logos: dict[str, tuple[int, str]] = {}
    ids: dict[str, str] = {}
    for kind in ("movie", "tv"):
        j = await tmdb(cfg, f"/watch/providers/{kind}", {"watch_region": region(cfg)})
        for p in j.get("results", []):
            raw, path = p.get("provider_name") or "", p.get("logo_path")
            if not raw or not path or is_amazon_channel(raw):
                continue
            if not LOGO_PATH.match(str(path)):  # also used as a file name below
                continue
            name = normalize(raw)
            if p.get("provider_id") is not None:
                ids[str(p["provider_id"])] = name
            prio = 0 if raw == name else p.get("display_priority", 999) + 1
            if name not in logos or prio < logos[name][0]:
                logos[name] = (prio, path)
    LOGO_DIR.mkdir(exist_ok=True)
    sem = asyncio.Semaphore(WORKERS)
    changed = 0
    out = {n: have[n] for n in logos if n in have}  # services TMDb dropped disappear

    async def one(name: str, path: str):
        nonlocal changed
        if have.get(name, {}).get("logo") == path:
            return
        async with sem:
            try:
                r = await client().get(f"{TMDB_IMG}/w92{path}", timeout=15)
                r.raise_for_status()
                bg, fg = await asyncio.to_thread(logo_color, r.content)
            except Exception:  # noqa: BLE001 — keep the old colour, try again next time
                return
        (LOGO_DIR / path.lstrip("/")).write_bytes(r.content)
        out[name] = {"bg": bg, "fg": fg, "logo": path}
        changed += 1

    await asyncio.gather(*(one(n, p) for n, (_, p) in logos.items()))
    renames = ({old: new for old, new in LEGACY_RENAMES.items() if new in logos}
               if region(cfg) == "NL" else {})
    for pid, old in old_ids.items():
        new = ids.get(pid)
        if new and new != old and old not in logos:
            renames[old] = new
    with _lock:
        _write_json(COLOR_FILE, {"checked": time.time(), "region": region(cfg), "providers": out, "ids": ids,
                                 "not_on_tmdb": sorted(missing - set(logos))})
    global last_renames
    last_renames = apply_renames(renames)
    return changed


last_renames: dict[str, str] = {}


def apply_renames(renames: dict[str, str]) -> dict[str, str]:
    """Replace old service names by their current TMDb name in settings, history and
    library. Returns the renames that actually changed something."""
    if not renames:
        return {}
    used: dict[str, str] = {}

    def fix(names: list[str]) -> list[str]:
        out = []
        for n in names:
            if n in renames:
                used[n] = renames[n]
                n = renames[n]
            if n not in out:
                out.append(n)
        return out

    def fix_str(v):
        if not v or v == "-":
            return v
        return ", ".join(fix([p.strip() for p in str(v).split(",") if p.strip()]))

    with _lock:
        cfg = load_config()
        cfg["providers"] = fix(cfg.get("providers", []))
        cfg["custom_providers"] = [n for n in cfg.get("custom_providers", []) if n not in renames]
        save_config(cfg)
        history = load_history()
        for e in history:
            for f in ("providers", "now_providers"):
                if f in e:
                    e[f] = fix_str(e[f])
        save_history(history)
        lib = load_library()
        for section in lib.values():
            for it in (section or {}).get("items", []):
                it["providers"] = fix(it.get("providers") or [])
                if "providers_all" in it:
                    it["providers_all"] = fix(it["providers_all"])
        save_library(lib)
    return used


_color_task: asyncio.Task | None = None


def refresh_logo_colors_soon(force: bool = False, wanted: set[str] | None = None) -> None:
    """Run the logo check in the background, once at a time."""
    global _color_task
    if _color_task and not _color_task.done():
        return
    _color_task = asyncio.create_task(refresh_logo_colors(force, wanted))
    _tasks.add(_color_task)
    _color_task.add_done_callback(_tasks.discard)
    _color_task.add_done_callback(lambda t: t.cancelled() or t.exception())


# ── Media servers ─────────────────────────────────────────────────────────────
def _plex_base(cfg: dict) -> str:
    raw = (cfg.get("plex_url") or "").strip().replace("/web", "").rstrip("/")
    if raw and ":" in raw.split("/")[-1]:
        raw = raw[:raw.rfind(":")]
    return base_url(raw)


def _jellyfin_headers(cfg: dict) -> dict:
    key = (cfg.get("jellyfin_key") or "").strip()
    return {"Authorization": f'MediaBrowser Token="{key}", Client="Nukarr", '
                             f'Device="Web", DeviceId="nukarr-web", Version="2.0"'}


async def plex_refresh(cfg: dict) -> tuple[bool, str]:
    base = _plex_base(cfg)
    if not base:
        return False, "Plex is not configured"
    last = ""
    for attempt in (base, base + ":32400"):
        try:
            r = await client().get(f"{attempt}/library/sections/all/refresh", timeout=15,  # token in a header, not in logs
                                   headers={"X-Plex-Token": (cfg.get("plex_token") or "").strip()})
            if r.status_code in (200, 204):
                return True, "Library update started"
            last = f"HTTP {r.status_code}"
        except httpx.HTTPError as e:
            last = _net_error(e)
    return False, "Plex: " + last


async def jellyfin_refresh(cfg: dict) -> tuple[bool, str]:
    url = base_url(cfg.get("jellyfin_url", ""))
    if not url:
        return False, "Jellyfin is not configured"
    try:
        r = await client().post(f"{url}/Library/Refresh", headers=_jellyfin_headers(cfg), timeout=15)
    except httpx.HTTPError as e:
        return False, "Jellyfin: " + _net_error(e)
    if r.status_code in (200, 204):
        return True, "Library update started"
    return False, "Jellyfin: " + _error_text(r)


# ── Test connection ───────────────────────────────────────────────────────────
def _size(n) -> str:
    n = float(n or 0)
    return f"{n / 1e12:.1f} TB" if n >= 1e12 else f"{n / 1e9:.0f} GB"


def _plural(n: int, one: str, many: str | None = None) -> str:
    return f"{n} {one if n == 1 else (many or one + 's')}"


async def test_connections(cfg: dict, only: set[str] | None = None) -> list[dict]:
    """One line per service with what matters for Nukarr: version, libraries, folders, data."""
    async def radarr_sonarr(service: str):
        prefix = service.lower()
        if not cfg.get(f"{prefix}_url"):
            return {"name": service, "ok": None, "detail": "Not configured"}
        try:
            st, qp, rf = await asyncio.gather(
                arr(cfg, service, "GET", "/api/v3/system/status", timeout=10),
                arr(cfg, service, "GET", "/api/v3/qualityprofile", timeout=10),
                arr(cfg, service, "GET", "/api/v3/rootfolder", timeout=10))
        except APIError as e:
            return {"name": service, "ok": False, "detail": str(e).removeprefix(f"{service}: ")}
        roots = [f"{(r.get('path') or '').rstrip('/') or '/'} ({_size(r.get('freeSpace'))} free)" for r in (rf or [])]
        parts = [_plural(len(qp or []), "quality profile")]
        parts.append(("root folder " if len(roots) == 1 else "root folders ") + ", ".join(roots) if roots
                     else "no root folders, so re-adding won't work")
        return {"name": service, "ok": bool(roots), "warn": not roots,
                "detail": f"{st.get('appName') or service} {st.get('version', '?')}: " + "; ".join(parts)}

    async def t_tmdb():
        if not (cfg.get("tmdb_key") or "").strip():
            return {"name": "TMDb", "ok": None, "detail": "Not configured"}
        cc = region(cfg)
        try:
            await tmdb(cfg, "/authentication")
            j = await tmdb(cfg, "/watch/providers/movie", {"watch_region": cc})
        except APIError as e:
            return {"name": "TMDb", "ok": False, "detail": str(e).removeprefix("TMDb: ")}
        n = len(j.get("results") or [])
        if not n:
            return {"name": "TMDb", "ok": False, "detail": f"Token works, but TMDb has no streaming data for {cc}"}
        return {"name": "TMDb", "ok": True, "detail": f"Token works: {_plural(n, 'streaming service')} in {cc}"}

    async def t_plex():
        raw = base_url((cfg.get("plex_url") or "").strip().replace("/web", "").rstrip("/"))
        if not raw:
            return {"name": "Plex", "ok": None, "detail": "Not configured"}
        token = (cfg.get("plex_token") or "").strip()
        last = "can't connect: check the address and the port"
        for base in dict.fromkeys([raw, _plex_base(cfg), _plex_base(cfg) + ":32400"]):
            try:
                r = await client().get(f"{base}/library/sections", timeout=8,
                                       headers={"Accept": "application/json", "X-Plex-Token": token})
            except httpx.HTTPError as e:
                last = _net_error(e)
                continue
            if r.status_code == 401:
                return {"name": "Plex", "ok": False, "detail": "Plex answers, but the token is rejected"}
            if r.status_code != 200:
                last = _error_text(r)
                continue
            dirs = (r.json().get("MediaContainer") or {}).get("Directory") or []
            movies = sum(1 for d in dirs if d.get("type") == "movie")
            shows = sum(1 for d in dirs if d.get("type") == "show")
            version = ""
            try:
                ident = await client().get(f"{base}/identity", timeout=5, headers={"Accept": "application/json"})
                version = " " + ".".join(str((ident.json().get("MediaContainer") or {}).get("version", "")).split("-")[0].split(".")[:3])
            except (httpx.HTTPError, ValueError):
                pass
            libs = f"{_plural(movies, 'movie library', 'movie libraries')}, {_plural(shows, 'TV library', 'TV libraries')}"
            return {"name": "Plex", "ok": bool(movies or shows), "warn": not (movies or shows),
                    "detail": f"Plex{version.rstrip()}: " + (libs if movies or shows else "no movie or TV libraries found")}
        return {"name": "Plex", "ok": False, "detail": last}

    async def t_jellyfin():
        url = base_url(cfg.get("jellyfin_url", ""))
        if not url:
            return {"name": "Jellyfin", "ok": None, "detail": "Not configured"}
        try:
            r = await client().get(f"{url}/System/Info", headers=_jellyfin_headers(cfg), timeout=8)
        except httpx.HTTPError as e:
            return {"name": "Jellyfin", "ok": False, "detail": _net_error(e)}
        if r.status_code != 200:
            return {"name": "Jellyfin", "ok": False, "detail": _error_text(r)}
        info = r.json()
        detail = f"{info.get('ServerName', 'Jellyfin')}, Jellyfin {info.get('Version', '?')}"
        try:
            c = await client().get(f"{url}/Items/Counts", headers=_jellyfin_headers(cfg), timeout=8)
            if c.status_code == 200:
                cj = c.json()
                detail += f": {_plural(cj.get('MovieCount', 0), 'movie')}, {_plural(cj.get('SeriesCount', 0), 'series', 'series')}"
        except (httpx.HTTPError, ValueError):
            pass
        return {"name": "Jellyfin", "ok": True, "detail": detail}

    tests = {"Radarr": lambda: radarr_sonarr("Radarr"), "Sonarr": lambda: radarr_sonarr("Sonarr"),
             "TMDb": t_tmdb, "Plex": t_plex, "Jellyfin": t_jellyfin}
    names = [n for n in tests if not only or n in only]
    return list(await asyncio.gather(*(tests[n]() for n in names)))


async def check_new_providers() -> str:
    """Sync the service list with TMDb: add new NL services, rename ones TMDb renamed,
    drop ones TMDb no longer lists (unless selected) and read the logo colours."""
    cfg = load_config()
    if not (cfg.get("tmdb_key") or "").strip():
        raise APIError("No TMDb token configured")
    before = set(all_providers(cfg))
    await refresh_logo_colors(force=True)
    cfg = load_config()
    cfg["custom_providers"] = []  # the list now comes straight from TMDb
    save_config(cfg)
    after = set(all_providers(cfg))
    renamed = {o: n for o, n in last_renames.items()}
    renamed.update({o: n for o, n in LEGACY_RENAMES.items() if o in before and n in after})
    new = sorted(after - before - set(renamed.values()), key=str.lower)
    gone = sorted(before - after - set(renamed), key=str.lower)
    parts = []
    if new:
        parts.append(f"{len(new)} new: " + ", ".join(new))
    if renamed:
        parts.append(f"{len(renamed)} renamed: " + ", ".join(f"{o} → {n}" for o, n in sorted(renamed.items())))
    if gone:
        parts.append(f"{len(gone)} removed (not on TMDb for NL): " + ", ".join(gone))
    return "\n".join(parts) if parts else "Services are up to date."


def export_text(history: list[dict]) -> str:
    out = ["Nukarr — Nuke History", "=" * 60, ""]
    for e in history:
        out += [
            "Title     : " + str(e.get("title", "-")),
            "Year      : " + str(e.get("year", "-")),
            "Type      : " + ("Movie" if is_movie(e) else "Series"),
            "TMDb ID   : " + str(e.get("tmdb_id", "-")),
            "Was on    : " + str(e.get("providers", "-")),
            "Now on    : " + str(e.get("now_providers", "-")),
            "Nuked     : " + str(e.get("deleted_at", "-")),
            "-" * 60,
        ]
    return "\n".join(out)
