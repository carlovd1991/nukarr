"""Nukarr — web app: find what's on your streaming services, nuke the local copy, keep a history."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import os
import re
import secrets
import time
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from . import backups, core, insights, notify
from .core import (
    APIError, SECRET_KEYS, URL_KEYS, all_providers, badge_colors, entry_id, item_key, jobs,
    library_keys, load_config, load_history, load_library, save_config, save_history,
)

VERSION = os.environ.get("NUKARR_VERSION", "2.20.0")
STATIC_DIR = Path(os.environ.get("NUKARR_STATIC_DIR", Path(__file__).parent / "static"))

app = FastAPI(title="Nukarr", docs_url=None, redoc_url=None, openapi_url=None)

COOKIE = "nukarr_session"
SESSION_DAYS = 90
SECRET_MASK = "••••••••"
_failed_logins: list[float] = []


_setup_code = ""  # one-time code for creating the account, printed to the container log


def _setup_needed() -> bool:
    user, stored = _credentials()
    return not (user and stored)


def _announce_setup_code() -> None:
    global _setup_code
    if not _setup_needed():
        return
    _setup_code = "-".join(secrets.token_hex(2).upper() for _ in range(3))
    bar = "=" * 60
    print(f"{bar}\n  Nukarr has no account yet. Setup code: {_setup_code}\n"
          f"  Type it on the first screen to create the login.\n{bar}", flush=True)


@app.on_event("startup")
async def _background():
    notify.loop = asyncio.get_running_loop()
    _announce_setup_code()
    core.refresh_logo_colors_soon()
    for loop_fn in (notify.scheduler, backups.scheduler):
        task = asyncio.create_task(loop_fn())
        core._tasks.add(task)


@app.on_event("shutdown")
async def _close_client():
    if core._client is not None:
        await core._client.aclose()


# ── Login (scrypt password, signed session cookie) ───────────────────────────────────────
def _hash_pw(pw: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1)
    return "scrypt$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(h).decode()


def _check_pw(pw: str, stored: str) -> bool:
    try:
        _, salt, h = stored.split("$")
        calc = _hash_pw(pw, base64.b64decode(salt)).split("$")[2]
        return hmac.compare_digest(calc, h)
    except ValueError:
        return False


MAX_PASSWORD = 1024  # longer passwords are refused before scrypt runs
_DUMMY_HASH = ""     # scrypt runs for unknown usernames too, so timing says nothing


def _env_password() -> str | None:
    """NUKARR_PASSWORD, or the first line of the file in NUKARR_PASSWORD_FILE (Docker secrets)."""
    pw = os.environ.get("NUKARR_PASSWORD")
    if pw:
        return pw
    path = os.environ.get("NUKARR_PASSWORD_FILE")
    if path:
        try:
            return Path(path).read_text(encoding="utf-8").splitlines()[0] or None
        except (OSError, IndexError):
            return None
    return None


def _credentials() -> tuple[str, str]:
    """Username + hash; NUKARR_USERNAME with NUKARR_PASSWORD(_FILE) in the compose file win."""
    env_user, env_pw = os.environ.get("NUKARR_USERNAME"), _env_password()
    if env_user and env_pw:
        return env_user, "env:" + env_pw
    a = load_config()["auth"]
    return a.get("username", ""), a.get("password_hash", "")


def _verify(user: str, pw: str) -> bool:
    global _DUMMY_HASH
    if len(pw) > MAX_PASSWORD:
        return False
    u, stored = _credentials()
    if not u or not stored or not hmac.compare_digest(user.strip().lower().encode(), u.strip().lower().encode()):
        _DUMMY_HASH = _DUMMY_HASH or _hash_pw("nukarr")
        _check_pw(pw, _DUMMY_HASH)
        return False
    if stored.startswith("env:"):
        return hmac.compare_digest(pw.encode(), stored[4:].encode())
    return _check_pw(pw, stored)


def _check_new_login(username: str, pw: str) -> None:
    if not username or len(pw) < 8:
        raise HTTPException(400, "Choose a username and a password of at least 8 characters.")
    if "|" in username or len(username) > 100:
        raise HTTPException(400, "Use a username of at most 100 characters, without |.")
    if len(pw) > MAX_PASSWORD:
        raise HTTPException(400, f"Use a password of at most {MAX_PASSWORD} characters.")


def _sign(payload: str) -> str:
    secret = load_config()["auth"]["secret"]
    return hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()


def _pw_tag() -> str:
    return hashlib.sha256(_credentials()[1].encode()).hexdigest()[:12]


def _make_session(user: str) -> str:
    exp = int(time.time()) + SESSION_DAYS * 86400
    payload = f"{user}|{exp}|{_pw_tag()}"  # a new password signs out old sessions
    return base64.urlsafe_b64encode(f"{payload}|{_sign(payload)}".encode()).decode()


def _session_user(token: str | None) -> str | None:
    if not token:
        return None
    try:
        user, exp, tag, sig = base64.urlsafe_b64decode(token.encode()).decode().split("|")
    except Exception:
        return None
    payload = f"{user}|{exp}|{tag}"
    if not hmac.compare_digest(sig, _sign(payload)) or int(exp) < time.time() or tag != _pw_tag():
        return None
    return user


def _set_cookie(resp: Response, request: Request, user: str):
    secure = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    resp.set_cookie(COOKIE, _make_session(user), max_age=SESSION_DAYS * 86400,
                    httponly=True, samesite="lax", secure=secure)


OPEN_PATHS = {"/api/health", "/api/auth/status", "/api/auth/login", "/api/auth/setup"}


# Request bodies: generous limits, so nothing that works today is refused
BODY_LIMITS = {"/api/history/import": 50 * 2**20, "/api/auth/login": 16 * 2**10, "/api/auth/setup": 16 * 2**10}
BODY_LIMIT = 2 * 2**20


@app.middleware("http")
async def auth_guard(request: Request, call_next):
    path = request.url.path
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        try:
            size = int(request.headers.get("content-length") or 0)
        except ValueError:
            size = 0
        if size > BODY_LIMITS.get(path, BODY_LIMIT):
            return JSONResponse({"detail": "Request too large."}, status_code=413)
    if path.startswith("/api/") and path not in OPEN_PATHS:
        if not _session_user(request.cookies.get(COOKIE)):
            return JSONResponse({"detail": "Not signed in"}, status_code=401)
        notify.public_base = str(request.base_url)  # for the links in notifications
    resp = await call_next(request)
    if path.startswith("/api/"):
        resp.headers.setdefault("Cache-Control", "no-store")
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    return resp


@app.get("/api/health")
def health():
    return {"ok": True, "version": VERSION}


@app.get("/api/auth/status")
def auth_status(request: Request):
    user, stored = _credentials()
    me = _session_user(request.cookies.get(COOKIE))
    return {"setup_required": not (user and stored), "logged_in": bool(me),
            "username": me or "", "version": VERSION,
            "env_login": stored.startswith("env:")}


@app.post("/api/auth/setup")
def auth_setup(request: Request, body: dict = Body(...)):
    global _setup_code
    if not _setup_needed():
        raise HTTPException(409, "An account already exists. Sign in instead.")
    now = time.time()
    _failed_logins[:] = [t for t in _failed_logins if now - t < 600]
    if len(_failed_logins) >= 10:
        raise HTTPException(429, "Too many attempts. Try again in 10 minutes.")
    code = re.sub(r"[^0-9A-F]", "", str(body.get("code") or "").upper())
    if not _setup_code:
        _announce_setup_code()
    if not hmac.compare_digest(code, _setup_code.replace("-", "")):
        _failed_logins.append(now)
        if len(_failed_logins) >= 10:
            notify.failed_logins(load_config(), len(_failed_logins))
        raise HTTPException(403, "Wrong setup code. It's in the container log: docker logs nukarr")
    username = (body.get("username") or "").strip()
    pw = body.get("password") or ""
    _check_new_login(username, pw)
    cfg = load_config()
    cfg["auth"]["username"], cfg["auth"]["password_hash"] = username, _hash_pw(pw)
    save_config(cfg)
    _setup_code = ""
    resp = JSONResponse({"ok": True})
    _set_cookie(resp, request, username)
    return resp


@app.post("/api/auth/login")
def auth_login(request: Request, body: dict = Body(...)):
    now = time.time()
    _failed_logins[:] = [t for t in _failed_logins if now - t < 600]
    if len(_failed_logins) >= 10:
        raise HTTPException(429, "Too many attempts. Try again in 10 minutes.")
    user, pw = (body.get("username") or "").strip(), body.get("password") or ""
    if not _verify(user, pw):
        _failed_logins.append(now)
        if len(_failed_logins) >= 10:
            notify.failed_logins(load_config(), len(_failed_logins))
        raise HTTPException(401, "Wrong username or password.")
    resp = JSONResponse({"ok": True})
    _set_cookie(resp, request, _credentials()[0])
    return resp


@app.post("/api/auth/logout")
def auth_logout():
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(COOKIE)
    return resp


@app.post("/api/auth/password")
def change_password(request: Request, body: dict = Body(...)):
    user, stored = _credentials()
    if stored.startswith("env:"):
        raise HTTPException(400, "The login is set in compose.yaml; change it there.")
    if not _verify(user, body.get("current") or ""):
        raise HTTPException(400, "Current password is wrong.")
    new = body.get("new") or ""
    if len(new) < 8:
        raise HTTPException(400, "Use at least 8 characters.")
    if len(new) > MAX_PASSWORD:
        raise HTTPException(400, f"Use at most {MAX_PASSWORD} characters.")
    cfg = load_config()
    cfg["auth"]["password_hash"] = _hash_pw(new)
    save_config(cfg)
    resp = JSONResponse({"ok": True})
    _set_cookie(resp, request, user)
    return resp


def _fail(e: Exception):
    raise HTTPException(502, str(e)) from e


# ── State, dashboard ──────────────────────────────────────────────────────────
@app.get("/api/jobs")
def get_jobs():
    return jobs


@app.get("/api/dashboard")
def dashboard():
    lib, history, cfg = load_library(), load_history(), load_config()
    ignored = set(cfg.get("ignored", []))
    last = history[0] if history else None
    if last:
        last = {**last, "key": item_key(last.get("type"), last.get("tmdb_id")
                                        if str(last.get("tmdb_id", "-")).isdigit() else None)}
    out = {"last": last, "history_count": len(history),
           "freed": core.freed_bytes(history)[0], "kinds": {}}
    for kind in ("movies", "series"):
        sec = lib.get(kind) or {}
        items = [i for i in sec.get("items", [])
                 if item_key(kind, i.get("tmdb_id"), i.get("id")) not in ignored]
        avail = [i for i in items if i.get("providers")]
        out["kinds"][kind] = {
            "fetched_at": sec.get("fetched_at"), "count": len(items),
            "available": len(avail),
            "reclaimable": sum(i.get("size", 0) for i in avail if i.get("status") == "Present"),
            "ignored": len(sec.get("items", [])) - len(items),
        }
    out["servers"] = {"plex": insights.plex_configured(cfg), "jellyfin": insights.jellyfin_configured(cfg)}
    out["selected_providers"] = len(cfg.get("providers", []))
    out["ui"] = cfg["ui"]
    out["region"] = core.region(cfg)
    out["setup_done"] = bool(cfg.get("setup_done"))
    return out


@app.get("/api/storage")
async def storage(refresh: bool = False):
    data = await insights.disks(force=refresh)
    disks = [dict(d) for d in data["disks"]]
    for d, blast in zip(disks, insights.blast_per_disk(disks)):
        d["blast"] = blast
    return {"disks": disks, "errors": data["errors"]}


@app.get("/api/stats")
def get_stats():
    return insights.stats()


# ── Movies / Series ───────────────────────────────────────────────────────────
def _kind(kind: str) -> str:
    if kind not in ("movies", "series"):
        raise HTTPException(404, "Unknown list")
    return kind


@app.get("/api/library/{kind}")
def get_library(kind: str):
    sec = load_library().get(_kind(kind)) or {}
    ignored = set(load_config().get("ignored", []))
    items = [{**i, "key": item_key(kind, i.get("tmdb_id"), i.get("id"))} for i in sec.get("items", [])]
    for i in items:
        i["ignored"] = i["key"] in ignored
    cfg = load_config()
    servers = [n for n, ok in (("Jellyfin", insights.jellyfin_configured(cfg)), ("Plex", insights.plex_configured(cfg))) if ok]
    return {"items": items, "fetched_at": sec.get("fetched_at"), "job": jobs.get(kind),
            "watched_from": sec.get("watched_from"), "watched_errors": sec.get("watched_errors") or [],
            "media_servers": servers}


@app.post("/api/ignore")
def set_ignored(body: dict = Body(...)):
    keys = [str(k) for k in body.get("keys", [])]
    cfg = load_config()
    current = list(cfg.get("ignored", []))
    if body.get("ignored", True):
        current += [k for k in keys if k not in current]
    else:
        current = [k for k in current if k not in keys]
    cfg["ignored"] = current
    save_config(cfg)
    return {"ignored": current}


@app.post("/api/library/{kind}/fetch")
async def fetch(kind: str):
    started = core.start(_kind(kind), core.fetch_library(kind))
    return {"started": started, "job": jobs[kind]}


@app.post("/api/library/{kind}/delete")
async def delete(kind: str, body: dict = Body(...)):
    ids = [int(i) for i in body.get("ids", [])]
    if not ids:
        raise HTTPException(400, "Select at least one title to nuke.")
    k = _kind(kind)
    by_id = {it["id"]: it for it in (core.load_library().get(k) or {}).get("items", [])}
    res = await core.delete_items(k, ids)
    gone = set(res["deleted"])
    notify.nuked(load_config(), [it for i, it in by_id.items() if i in ids and it["title"] in gone])
    return res


# ── History ───────────────────────────────────────────────────────────────────
@app.get("/api/history")
def get_history():
    lib = load_library()
    keys = library_keys(lib)
    has_lib = bool(lib.get("movies") or lib.get("series"))
    items = []
    for e in load_history():
        key = item_key(e.get("type"), e.get("tmdb_id", "-"))
        items.append({**e, "id": entry_id(e), "in_library": key in keys if has_lib else None})
    # history.json key stays "deleted_at" for compatibility with older exports
    return {"items": items, "has_library": has_lib, "job": jobs.get("rescan"),
            "readd": load_config()["readd"]}


@app.post("/api/history/rescan")
async def rescan():
    started = core.start("rescan", core.rescan_history())
    return {"started": started, "job": jobs["rescan"]}


@app.post("/api/history/readd")
async def readd(body: dict = Body(...)):
    eid = body.get("id")
    entry = next((e for e in load_history() if entry_id(e) == eid), None)
    if not entry:
        raise HTTPException(404, "This entry is no longer in the history.")
    try:
        msg = await core.readd(entry, {k: body.get(k) for k in ("quality_profile", "root_folder", "language_profile")})
    except APIError as e:
        _fail(e)
    history = load_history()
    for e in history:
        if entry_id(e) == eid:
            e["readded_at"] = core.now_str()  # counted in Stats
    core.save_history(history)
    return {"message": msg}


@app.post("/api/history/verify")
async def history_verify():
    """'Check again': are folders of nuked titles still in storage?"""
    await core.verify_nuked()
    left = [e for e in load_history() if e.get("leftover")]
    return {"left_behind": len(left)}


@app.post("/api/history/backup")
def history_backup():
    try:
        return core.backup_history()
    except (APIError, OSError) as e:
        raise HTTPException(500, f"Could not write a backup: {e}") from e


@app.get("/api/history/backups")
def history_backups():
    return {"backups": core.history_backups(), "status": backups.status()}


@app.delete("/api/history")
def clear_history(backup: str = ""):
    """Only clears with a fresh, complete backup of exactly the current history."""
    try:
        saved = core.read_backup(backup)
    except (APIError, ValueError) as e:
        raise HTTPException(409, f"No valid backup ({str(e).rstrip('.').lower()}). Nothing was cleared.") from e
    current = load_history()
    if {entry_id(e) for e in saved} != {entry_id(e) for e in current}:
        raise HTTPException(409, "The history changed after the backup was made. Nothing was cleared; start again.")
    save_history([])
    return {"ok": True, "backup": backup, "cleared": len(current)}


@app.post("/api/history/restore")
def restore_history(body: dict = Body(...)):
    """Puts a backup back. Entries nuked since then are kept (merged, newest first)."""
    try:
        saved = core.read_backup(str(body.get("name", "")))
    except (APIError, ValueError) as e:
        raise HTTPException(404, str(e)) from e
    h = load_history()
    known = {entry_id(e) for e in h}
    new = [e for e in saved if entry_id(e) not in known]
    save_history(sorted(h + new, key=lambda e: str(e.get("deleted_at", "")), reverse=True))
    return {"restored": len(new)}


@app.get("/api/history/export.txt")
def export_txt():
    return PlainTextResponse(core.export_text(load_history()),
                             headers={"Content-Disposition": 'attachment; filename="nuke_history.txt"'})


@app.get("/api/history/export.json")
def export_json():
    return JSONResponse(load_history(),
                        headers={"Content-Disposition": 'attachment; filename="history.json"'})


@app.post("/api/history/import")
def import_history(body: list = Body(...)):
    if not all(isinstance(e, dict) and e.get("title") for e in body):
        raise HTTPException(400, "This is not a Nukarr history.json file.")
    body = core.norm_history(body)  # older exports use Film/Serie
    for e in body:  # a poster is only ever a web address; anything else is dropped
        if "poster" in e and not (isinstance(e["poster"], str) and e["poster"].startswith(("https://", "http://"))):
            e.pop("poster")
    h = load_history()
    known = {entry_id(e) for e in h}
    new = [e for e in body if entry_id(e) not in known]
    h = sorted(h + new, key=lambda e: str(e.get("deleted_at", "")), reverse=True)
    save_history(h)
    return {"added": len(new)}


@app.get("/api/poster/{typ}/{tmdb_id}")
async def poster(typ: str, tmdb_id: str):
    if typ not in ("movie", "series", "Film", "Serie") or not tmdb_id.isdigit():
        raise HTTPException(404, "No poster")
    url = await core.poster_url(typ, tmdb_id)
    if not url:
        raise HTTPException(404, "No poster")
    return RedirectResponse(url, status_code=302, headers={"Cache-Control": "private, max-age=86400"})


# ── Streaming services ────────────────────────────────────────────────────────
@app.get("/api/providers")
def providers():
    cfg = load_config()
    selected = set(cfg.get("providers", []))
    names = all_providers(cfg)
    for s in selected:  # a selected service always shows, even if it is unusual
        if s not in names:
            names.append(s)
    out, logo = [], core.load_logo_colors()
    for n in names:
        bg, fg = badge_colors(n, logo)
        out.append({"name": n, "bg": bg, "fg": fg, "selected": n in selected,
                    "scope": (cfg.get("provider_scope") or {}).get(n, "both")})
    return {"providers": out}


@app.put("/api/providers")
def put_providers(body: dict = Body(...)):
    cfg = load_config()
    cfg["providers"] = [str(p) for p in body.get("selected", [])]
    save_config(cfg)
    core.apply_scope(cfg)  # an unchecked service stops counting right away
    return {"ok": True}


@app.put("/api/providers/scope")
def put_provider_scope(body: dict = Body(...)):
    """Whether a service counts for movies and series, only movies or only series."""
    name, scope = str(body.get("name") or ""), body.get("scope")
    if scope not in ("both", "movies", "series"):
        raise HTTPException(400, "Scope must be both, movies or series.")
    cfg = load_config()
    if name not in cfg.get("providers", []):
        raise HTTPException(400, "Select the service first.")
    sc = {k: v for k, v in (cfg.get("provider_scope") or {}).items() if k in cfg["providers"]}
    if scope == "both":
        sc.pop(name, None)
    else:
        sc[name] = scope
    cfg["provider_scope"] = sc
    save_config(cfg)
    core.apply_scope(cfg)
    return {"ok": True, "scope": scope}


@app.post("/api/providers/check")
async def check_providers():
    try:
        return {"message": await core.check_new_providers()}
    except APIError as e:
        _fail(e)


@app.get("/api/colors")
async def colors():
    """Badge colours for every service name in the lists, incl. ones no longer selected."""
    cfg = load_config()
    names = set(all_providers(cfg)) | set(cfg.get("providers", []))
    for e in load_history():
        for f in ("providers", "now_providers"):
            names |= {p.strip() for p in str(e.get(f) or "").split(",") if p.strip() and p.strip() != "-"}
    logo = core.load_logo_colors()
    if names - set(logo):
        core.refresh_logo_colors_soon(wanted=names - set(logo))  # weekly; picks up new services and changed logos
    return {n: badge_colors(n, logo) for n in names}


# ── Settings ──────────────────────────────────────────────────────────────────
@app.get("/api/settings")
def get_settings():
    cfg = load_config()
    out = {k: cfg.get(k, "") for k in URL_KEYS}
    out.update({k: SECRET_MASK if cfg.get(k) else "" for k in SECRET_KEYS})
    out["readd"] = cfg["readd"]
    out["ntfy"] = notify.settings(cfg)
    out["ui"] = cfg["ui"]
    out["region"] = core.region(cfg)
    out["setup_done"] = bool(cfg.get("setup_done"))
    out["schedule"] = notify.status(cfg)
    out["backups"] = backups.status(cfg)
    out["username"] = _credentials()[0]
    out["env_login"] = _credentials()[1].startswith("env:")
    out["version"] = VERSION
    return out


SECRET_FOR_URL = {"radarr_url": ("radarr_key", "Radarr API key"), "sonarr_url": ("sonarr_key", "Sonarr API key"),
                  "jellyfin_url": ("jellyfin_key", "Jellyfin API key"), "plex_url": ("plex_token", "Plex token")}


def _server(url: str) -> str:
    """Host and port of a URL: the part a saved key belongs to."""
    try:
        u = urlsplit(url if "://" in url else "http://" + url)
        return f"{(u.hostname or '').lower()}:{u.port or ''}"
    except ValueError:
        return url


def _keep_secret(old_url: str, new_url: str, secret: str, label: str) -> None:
    """A saved key only goes to the server it was saved for: a new server needs it typed again."""
    if secret and new_url and _server(new_url) != _server(old_url):
        raise HTTPException(400, f"The address points to another server: type the {label} again.")


def _merged_settings(body: dict) -> dict:
    cfg = load_config()
    old = {**cfg, "ntfy_url": notify.settings(cfg)["url"]}
    for k in URL_KEYS:
        if k in body:
            cfg[k] = str(body[k] or "").strip()
    for k in SECRET_KEYS:
        if k in body and body[k] != SECRET_MASK:
            cfg[k] = str(body[k] or "").strip()
    if isinstance(body.get("readd"), dict):
        for k in cfg["readd"]:
            if k in body["readd"]:
                cfg["readd"][k] = str(body["readd"][k] or "").strip() or cfg["readd"][k]
    if "region" in body and re.fullmatch(r"[A-Za-z]{2}", str(body["region"] or "")):
        cfg["region"] = str(body["region"]).upper()
    if "setup_done" in body:
        cfg["setup_done"] = bool(body["setup_done"])
    if isinstance(body.get("ui"), dict):
        ui = body["ui"]
        if ui.get("theme") in core.THEMES:
            cfg["ui"] = {**cfg["ui"], "theme": ui["theme"]}
    if isinstance(body.get("ntfy"), dict):
        try:
            cfg["ntfy"] = notify.clean(body["ntfy"], notify.settings(cfg))
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
    if isinstance(body.get("backups"), dict):
        try:
            cfg["backups"] = backups.clean(body["backups"], backups.settings(cfg))
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
    # Saved keys that were not typed again (the form sends the mask) stay with their own server
    for url_key, (key, label) in SECRET_FOR_URL.items():
        if body.get(key) in (None, SECRET_MASK):
            _keep_secret(old.get(url_key, ""), cfg[url_key], old.get(key, ""), label)
    if body.get("ntfy_token") in (None, SECRET_MASK):
        _keep_secret(old["ntfy_url"], notify.settings(cfg)["url"], old.get("ntfy_token", ""), "ntfy access token")
    return cfg


@app.put("/api/settings")
async def put_settings(body: dict = Body(...)):
    old = notify.settings()
    old_bk = backups.settings()
    old_region = core.region(load_config())
    cfg = _merged_settings(body)
    save_config(cfg)
    if core.region(cfg) != old_region:
        core.refresh_logo_colors_soon(force=True)  # services and colours of the new country
    new = notify.settings(cfg)
    if any(old[k] != new[k] for k in ("schedule", "weekday", "time", "cron")):
        notify._save_state(armed=None)  # the new schedule starts counting from now
    new_bk = backups.settings(cfg)
    if any(old_bk[k] != new_bk[k] for k in ("enabled", "schedule", "weekday", "time", "cron")):
        notify._save_state(backup_armed=None)
    return get_settings()


@app.get("/api/regions")
async def get_regions():
    return {"regions": await core.regions(load_config()), "current": core.region(load_config())}


@app.post("/api/readd/options")
async def get_readd_options(body: dict = Body(default={})):
    """Profiles and root folders from Radarr/Sonarr, using what is in the form (saved or not)."""
    return await core.readd_options(_merged_settings(body or {}))


@app.post("/api/ntfy/test")
async def ntfy_test(body: dict = Body(default={})):
    """Sends a test notification with what is in the form, saved or not."""
    cfg = _merged_settings(body or {})
    try:
        await notify.send(cfg, "Nukarr is armed", "Test notification. Nukarr will report here.",
                          ["radioactive"], click="#/overview")
    except APIError as e:
        _fail(e)
    return {"message": f"Sent to {notify.settings(cfg)['topic']}."}


@app.post("/api/check/run")
async def check_run():
    if not notify.run_now():
        raise HTTPException(409, "A check is already running.")
    return {"ok": True}


@app.get("/api/check/status")
def check_status():
    return notify.status()


@app.post("/api/settings/test")
async def test_settings(body: dict = Body(default={}), only: str = ""):
    """Tests what is in the form, saved or not; ?only=Radarr,Sonarr tests just those."""
    names = {n.strip() for n in only.split(",") if n.strip()} or None
    return {"results": await core.test_connections(_merged_settings(body or {}), names)}


# ── Media servers ─────────────────────────────────────────────────────────────
@app.post("/api/servers/{name}/refresh")
async def server_refresh(name: str):
    cfg = load_config()
    if name == "plex":
        ok, msg = await core.plex_refresh(cfg)
    elif name == "jellyfin":
        ok, msg = await core.jellyfin_refresh(cfg)
    else:
        raise HTTPException(404, "Unknown server")
    return {"ok": ok, "message": msg}


# ── Frontend ──────────────────────────────────────────────────────────────────
def _asset_tag() -> str:
    """Changes whenever the frontend files change, so browsers never keep an old app.js or app.css."""
    h = hashlib.sha1()
    names = ["app.js", "app.css", "icon.svg", "manifest.json"]
    names += sorted(f"themes/{p.name}" for p in (STATIC_DIR / "themes").glob("*.svg"))
    for name in names:
        try:
            h.update((STATIC_DIR / name).read_bytes())
        except OSError:
            pass
    return h.hexdigest()[:10]


ASSET_TAG = _asset_tag()


@app.get("/", include_in_schema=False)
def index():
    html = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
    html = re.sub(r"\?v=[\w.\-]+", f"?v={ASSET_TAG}", html)
    return HTMLResponse(html, headers={"Cache-Control": "no-cache"})


app.mount("/", StaticFiles(directory=STATIC_DIR), name="static")
