"""Automatic history backups: on a schedule, into data/backups/auto, keeping the newest N."""
from __future__ import annotations

import asyncio
import hashlib
import json
from datetime import datetime

from . import core, cron, notify
from .core import AUTO_BACKUP_DIR, APIError, BACKUP_DIR, DATA_DIR, load_config, load_history

DEFAULTS = {
    "enabled": True, "schedule": "daily", "weekday": 0, "time": "03:00", "cron": "0 3 * * *",
    "keep": 30, "skip_unchanged": True,
}
KEEP_MAX = 365


def settings(cfg: dict | None = None) -> dict:
    raw = (cfg or load_config()).get("backups") or {}
    out = {**DEFAULTS, **{k: v for k, v in raw.items() if k in DEFAULTS}}
    if out["schedule"] not in ("daily", "weekly", "cron"):
        out["schedule"] = DEFAULTS["schedule"]
    return out


def clean(body: dict, current: dict) -> dict:
    """Validated backup settings from the settings form."""
    out = settings({"backups": {**current, **body}})
    out["enabled"] = bool(out["enabled"])
    out["skip_unchanged"] = bool(out["skip_unchanged"])
    out["cron"] = " ".join(str(out["cron"] or "").split()) or DEFAULTS["cron"]
    if out["enabled"] and out["schedule"] == "cron" and (err := cron.error(out["cron"])):
        raise ValueError(f"Backup cron expression: {err}")
    try:
        out["weekday"] = min(6, max(0, int(out["weekday"])))
    except (TypeError, ValueError):
        out["weekday"] = 0
    try:
        h, m = str(out["time"]).split(":")[:2]
        out["time"] = f"{min(23, max(0, int(h))):02d}:{min(59, max(0, int(m))):02d}"
    except ValueError:
        out["time"] = DEFAULTS["time"]
    try:
        keep = int(out["keep"])
    except (TypeError, ValueError):
        raise ValueError("Keep backups: type a number from 1 to 365.") from None
    if not 1 <= keep <= KEEP_MAX:
        raise ValueError("Keep backups: type a number from 1 to 365.")
    out["keep"] = keep
    return out


def _slot_settings(b: dict) -> dict:
    """The fields notify.last_slot / next_slot understand."""
    return {"schedule": b["schedule"] if b["enabled"] else "off",
            "weekday": b["weekday"], "time": b["time"], "cron": b["cron"]}


def _digest(entries) -> str:
    return hashlib.sha256(json.dumps(entries, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def _auto_files():
    if not AUTO_BACKUP_DIR.is_dir():
        return []
    return sorted((p for p in AUTO_BACKUP_DIR.glob("history-*.json") if core._BACKUP_NAME.match(p.name)),
                  key=lambda p: p.name)


def prune(keep: int) -> int:
    """Removes the oldest automatic backups beyond `keep`. Manual backups are never touched."""
    files = _auto_files()
    removed = 0
    for p in files[:max(0, len(files) - keep)]:
        try:
            p.unlink()
            removed += 1
        except OSError:
            pass
    return removed


def run_backup(cfg: dict | None = None) -> dict:
    """One automatic backup. Returns {'name', 'count'} or {'skipped': True, 'count'}."""
    b = settings(cfg)
    h = load_history()
    if b["skip_unchanged"]:
        files = _auto_files()
        if files:
            try:
                same = _digest(json.loads(files[-1].read_text(encoding="utf-8"))) == _digest(h)
            except (OSError, ValueError):
                same = False
            if same:
                return {"skipped": True, "count": len(h)}
    res = core.backup_history(AUTO_BACKUP_DIR)
    res["removed"] = prune(b["keep"])
    return res


def _rel(path) -> str:
    try:
        return "data/" + str(path.relative_to(DATA_DIR))
    except ValueError:
        return str(path)


def status(cfg: dict | None = None) -> dict:
    cfg = cfg or load_config()
    b = settings(cfg)
    st = notify._state()
    nxt = notify.next_slot(_slot_settings(b), datetime.now(notify.TZ))
    items = core.history_backups()
    latest = items[0] if items else None
    return {
        "folder": _rel(BACKUP_DIR), "auto_folder": _rel(AUTO_BACKUP_DIR), "container_folder": str(BACKUP_DIR),
        "count": len(items), "auto": sum(1 for i in items if i["kind"] == "auto"),
        "manual": sum(1 for i in items if i["kind"] == "manual"),
        "size": sum(i["size"] for i in items), "latest": latest,
        "next": nxt.strftime("%Y-%m-%d %H:%M") if nxt else None,
        "last_run": st.get("backup_last_run"), "last_result": st.get("backup_last_result"),
        "tz": notify.TZ.key, "settings": b,
    }


async def _run_scheduled() -> None:
    cfg = load_config()
    stamp = datetime.now(notify.TZ).strftime("%Y-%m-%d %H:%M")
    try:
        res = await asyncio.to_thread(run_backup, cfg)
    except (OSError, ValueError, APIError) as e:
        if isinstance(e, OSError):  # "[Errno 13] Permission denied: '/data/…'" -> readable
            e = f"could not write to {_rel(AUTO_BACKUP_DIR)} ({(e.strerror or str(e)).lower()})"
        notify._save_state(backup_last_run=stamp, backup_last_result=f"Failed: {e}")
        if notify.enabled(cfg, "backups") or notify.enabled(cfg, "errors"):
            await notify.send_quietly(cfg, "Nukarr backup failed", f"The automatic History backup failed: {e}",
                                      ["warning"], priority=4, click="#/history")
        return
    if res.get("skipped"):
        result = f"Skipped — History unchanged ({res['count']} titles)"
    else:
        result = f"Saved {res['name']} ({res['count']} titles)"
        if notify.enabled(cfg, "backups"):
            extra = f" Removed {res['removed']} old backup{'s' if res['removed'] != 1 else ''}." if res.get("removed") else ""
            await notify.send_quietly(
                cfg, "History backed up",
                f"{res['count']} title{'s' if res['count'] != 1 else ''} saved to {_rel(AUTO_BACKUP_DIR)}.{extra}",
                ["floppy_disk"], click="#/history")
    notify._save_state(backup_last_run=stamp, backup_last_result=result)


async def scheduler() -> None:
    """Every 30 seconds: has a backup moment passed since the last one? Same logic as the automatic check."""
    while True:
        await asyncio.sleep(30)
        try:
            b = settings()
            now = datetime.now(notify.TZ)
            slot = notify.last_slot(_slot_settings(b), now)
            if slot is None:
                continue
            st = notify._state()
            armed = st.get("backup_armed")
            if not armed:  # just switched on (or a fresh install): count from now, no instant run
                notify._save_state(backup_armed=now.isoformat())
                continue
            if datetime.fromisoformat(armed) < slot and st.get("backup_last_slot") != slot.isoformat():
                notify._save_state(backup_last_slot=slot.isoformat())
                await _run_scheduled()
        except Exception:  # noqa: BLE001 — never let the loop die
            pass
