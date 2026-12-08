# Nukarr

**Find the movies and series on your NAS that you can also stream — and nuke them.**

Nukarr reads your library from Radarr and Sonarr and asks TMDb (JustWatch data) where every title
streams in your country. Everything that is also on a streaming service you pay for is *in the
blast radius*: select it, hold the button, and Radarr/Sonarr delete it including the files. Every
nuke is kept in a history, so you can see later whether a title is still streaming and re-add it
with one click when it is not.

Current version: **2.7.1** — see [CHANGELOG.md](CHANGELOG.md).

## Features

- **Setup wizard** on the first visit: TMDb, country and services, Radarr/Sonarr, Jellyfin/Plex,
  re-add options, notifications and the automatic check — every step with a test button.
- **Overview**: space in the blast radius, a NAS meter (free space, the part you can nuke, free space
  afterwards), last nuked title with poster, library numbers, media-server library updates.
- **Movies and Series**: fetch from Radarr/Sonarr, check every title on TMDb, search, filter, sort.
  Shows size, NAS status, where it streams (links to JustWatch) and — with Jellyfin or Plex — whether
  you watched it. Posters on hover. **Ignore** titles you want to keep; they don't count on the
  overview.
- **Hold to nuke**: select titles, hold the button for 1.5 s (with a countdown). A short click does
  nothing.
- **History**: everything you nuked, where it streamed then and now (**Rescan**), **Re-add** with
  your quality profile and root folder, export to txt/JSON, import JSON.
  **Clear history** writes a backup first and asks twice; **Backups** restores one.
- **Stats**: titles nuked per month, space freed, which services the nuked titles were on, and what
  happened next (still streaming, left your services, back in your library).
- **Services**: the streaming services TMDb knows for your country, coloured like their own logo.
  **Sync with TMDb** adds new services and follows renames everywhere (settings and history).
- **Notifications** via [ntfy](https://ntfy.sh) and an **automatic check** (daily or weekly):
  new titles to nuke, nuked titles that left your services, a blast-radius summary, failed checks.
- Login screen (one account), dark military theme, works on a phone, optional terminal font.

## Requirements

- Docker with Compose
- Radarr and/or Sonarr (v3 or later)
- A free [TMDb](https://www.themoviedb.org) account: the **API Read Access Token** from
  Settings → API
- Optional: Jellyfin and/or Plex (watched status, library updates), an ntfy topic

## Install

```bash
git clone https://github.com/carlovd1991/nukarr.git
cd nukarr
cp compose-example.yaml compose.yaml   # adjust port, TZ and data folder if you like
docker compose up -d --build
```

`compose.yaml` is your own copy and is ignored by git, so `git pull` never overwrites it.

Open `http://<your-server>:8000`. The first visitor creates the login (username and password).
The setup wizard then walks you through the rest.

Settings and history are stored in `./data` (mounted at `/data`). Set your time zone with `TZ` in
`compose.yaml`; the automatic check uses it.

### Behind a reverse proxy

Nukarr listens on port 8000 and honours `X-Forwarded-*` headers. For Traefik on an external
`proxy` network, your `compose.yaml` could look like this:

```yaml
services:
  nukarr:
    build: .
    container_name: nukarr
    restart: unless-stopped
    volumes:
      - ./data:/data
    environment:
      TZ: Europe/Amsterdam
    networks: [proxy]
    labels:
      - traefik.enable=true
      - traefik.http.routers.nukarr.rule=Host(`nukarr.example.com`)
      - traefik.http.services.nukarr.loadbalancer.server.port=8000
networks:
  proxy:
    external: true
```

If Radarr and Sonarr are on the same Docker network, use addresses like `http://radarr:7878` and
`http://sonarr:8989`.

### Update

```bash
git pull
docker compose up -d --build
```

## Configuration

Everything is set in the app (wizard, **Settings**, **Services**). Keys and tokens are stored in
`data/config.json` and never shown again in the browser.

| Environment variable | Default | Purpose |
|---|---|---|
| `TZ` | `Etc/UTC` | time zone for dates and the automatic check |
| `NUKARR_USERNAME`, `NUKARR_PASSWORD` | – | fix the login in the environment instead of creating it in the app |
| `NUKARR_DATA_DIR` | `/data` | data folder |
| `NUKARR_TMDB_BASE`, `NUKARR_TMDB_IMG` | TMDb | only for testing against a fake TMDb |

### Country

Streaming offers differ per country. Pick yours in the wizard or on **Services**; Nukarr then
uses TMDb's data for that country and links to the matching JustWatch site. After changing the
country, fetch your movies and series again.

### Files in `data/`

| File | Contents |
|---|---|
| `config.json` | servers, keys, country, selected services, ignored titles, re-add, ntfy, login |
| `history.json` | the nuke history |
| `library.json` | the last fetch of Radarr and Sonarr, with watched status and root folder per title |
| `posters.json` | posters looked up for history entries |
| `provider_colors.json`, `logos/` | the services TMDb knows for your country: logo, colour and ID |
| `schedule.json` | state of the automatic check |
| `backups/` | history backups, one per "Clear history" |

## Security

- One account; the password is stored as a scrypt hash, sessions are signed cookies (90 days).
- At most 10 failed logins per 10 minutes.
- Nuking needs a deliberate 1.5-second hold; clearing the history needs a fresh backup and two
  confirmations, and the server refuses to clear without that backup.

## Development

Python 3.13, FastAPI, httpx, Pillow; the frontend is plain HTML/CSS/JS without a build step.

```bash
pip install -r requirements.txt
NUKARR_DATA_DIR=./data uvicorn app.main:app --reload
```

- `app/core.py` — settings, history, Radarr/Sonarr/TMDb, fetch, nuke, rescan, re-add, services
- `app/insights.py` — watched status (Jellyfin/Plex), disk space, statistics
- `app/notify.py` — ntfy and the automatic check
- `app/main.py` — API, login, static files
- `app/static/` — the web app; fonts (Archivo, Big Shoulders Stencil, IBM Plex Mono) are OFL

## License

[MIT](LICENSE). Not affiliated with TMDb, JustWatch, Radarr, Sonarr, Jellyfin or Plex. This product
uses the TMDb API but is not endorsed or certified by TMDb.
