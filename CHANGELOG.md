# Changelog

## 2.7.1 — 2026-12-08
- History entries use `"type": "movie"` / `"series"` (was the Dutch `Film` / `Serie`). Existing
  history, ignored titles, the poster cache, backups and imported older exports are converted
  automatically.

## 2.7.0 — 2026-12-08
- **Setup wizard** on the first visit (and from Settings): TMDb, country and services,
  Radarr/Sonarr, Jellyfin/Plex, re-add options (picked from your Radarr/Sonarr lists),
  notifications and the automatic check. Every step has a test button.
- **Country** setting: TMDb streaming data and JustWatch links for any country TMDb supports
  (was fixed to the Netherlands). Changeable on Services.
- Ready for GitHub: `compose-example.yaml` (port 8000, `./data`; copy it to `compose.yaml`),
  time zone defaults to UTC,
  English documentation, MIT license.

## 2.6.0
- Clear history writes a backup to `data/backups/` first, then asks twice (the second time with
  hold-to-wipe). The server refuses to clear without a fresh, valid backup.
- History → Backups: list and restore backups.

## 2.5.x
- Optional terminal font (IBM Plex Mono); the stencil type stays.
- NAS meter: a root folder is no longer matched to the container's own disk when Radarr/Sonarr
  don't list its mount; the root folder's own measurement is used.

## 2.4.0
- Watched column from Jellyfin and/or Plex, with sorting and a "Watched + on my services" filter.
- NAS meter on the overview.
- Stats page over the whole history.
- Plex is hidden everywhere until it is configured.

## 2.3.x
- Notifications through ntfy and an automatic daily/weekly check.

## 2.2.x
- Service colours taken from each service's own TMDb logo.
- Sync with TMDb: new services added, renamed services followed everywhere.

## 2.1.x
- Posters on hover, Ignore, Re-add button, "nuke" wording, military theme, dark only.

## 2.0.0
- Web app in Docker (FastAPI) with a login screen.
