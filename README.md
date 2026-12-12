<p align="center">
  <img src="docs/images/banner.png" alt="Nukarr — find what's on your media shelf and on your streaming services, then nuke it" width="100%">
</p>

<p align="center">
  <a href="https://carlovd1991.github.io/nukarr/"><img src="https://img.shields.io/badge/website-carlovd1991.github.io%2Fnukarr-f2c230?style=flat-square&labelColor=191d16" alt="Website"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-f2c230?style=flat-square&labelColor=191d16" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/python-3.15-f2c230?style=flat-square&labelColor=191d16&logo=python&logoColor=white" alt="Python 3.15">
  <a href="https://github.com/carlovd1991/nukarr/pkgs/container/nukarr"><img src="https://img.shields.io/badge/image-ghcr.io%20%C2%B7%20amd64%20%C2%B7%20arm64-f2c230?style=flat-square&labelColor=191d16&logo=docker&logoColor=white" alt="Docker image on ghcr.io for amd64 and arm64"></a>
  <img src="https://img.shields.io/badge/works%20with-TMDb%20%C2%B7%20Radarr%20%C2%B7%20Sonarr%20%C2%B7%20Jellyfin%20%C2%B7%20Plex%20%C2%B7%20ntfy-f2c230?style=flat-square&labelColor=191d16" alt="Works with TMDb, Radarr, Sonarr, Jellyfin, Plex and ntfy">
</p>

## Full disclosure
This app and repo is unapologetically co-created and co-managed with AI in The Netherlands🇳🇱.

## App
**Nukarr** reads your library from Radarr and Sonarr and asks TMDb (JustWatch data) where every title
streams in your country. Everything that is also on a streaming service you pay for is *in the
blast radius*: select it, hold the button, and Radarr/Sonarr delete it including the files. Every
nuke is kept in a history, so you can see later whether a title is still streaming and re-add it
with one click when it is not.

See it in action on the website: **[carlovd1991.github.io/nukarr](https://carlovd1991.github.io/nukarr/)**

<p align="center"><img src="docs/images/overview.png" alt="Overview: 775 GB in the blast radius, storage meter, last nuked title" width="100%"></p>

## Features

### Pick your targets
Fetch from Radarr and Sonarr and every title is checked on TMDb. See size, quality profile, whether it's in
your library, where it streams (with links to JustWatch) and — with Jellyfin or Plex — whether and when you
watched it. Filter on **Watched + on my services** for the safest picks, narrow it down per quality profile,
and **Ignore** what you want to keep.

<p align="center"><img src="docs/images/movies.png" alt="Movies list with quality profiles, the quality filter and three titles armed" width="100%"></p>

### Hold to nuke
Selected titles are *armed*. Nuking takes a deliberate 1.5-second hold with a countdown; a short
click does nothing.

<p align="center"><img src="docs/images/hold.png" alt="Nuke dialog with the T-minus countdown" width="100%"></p>

Hold on, and it goes off. Radarr/Sonarr delete the titles and they move to History.

<p align="center"><img src="docs/images/blast.jpg" alt="The blast flash and shockwave over the movies list after a nuke" width="100%"></p>

### History and re-add
Everything you nuked, where it streamed then and where it streams now. The automatic check
rescans History, so when a title leaves your services you see it here (and get an ntfy
notification if you like). Then **re-add** it: pick the quality profile and root folder from the
lists in your Radarr or Sonarr, with your defaults from Settings already selected, and the search
starts right away. Like nuking, re-adding is always your call, never automatic. **Clear history**
writes a backup first and asks twice; **Backups** puts one back.

History is also backed up automatically, every night at 03:00 by default. Pick daily, weekly or
any cron expression, how many backups to keep (30 by default; the oldest goes when a new one
arrives), and whether to skip a backup when nothing changed. Turn it off in **Settings → Backups**.
**History → Backups** shows the folder, how many backups there are, the most recent one with its
number of titles, and when the next one runs. Backups from **Clear history** and **Back up now**
are never removed.

<p align="center"><img src="docs/images/history.png" alt="Nuke history with re-add buttons" width="100%"></p>

### Stats
Titles nuked per month, space freed, which services your nuked titles were on, and what happened
next: still streaming, gone from your services, or back in your library.

<p align="center"><img src="docs/images/stats.png" alt="Stats page with monthly chart and service breakdown" width="100%"></p>

### Your country, your services
Streaming offers differ per country. Nukarr uses TMDb's data for the country you pick and shows
its services in the colours of their own logos. **Sync with TMDb** adds new services and follows
renames everywhere. Each service you check counts for movies and series, or for only one of them:
set Videoland to *Series* and a film that's only on Videoland stays out of the blast radius, while
a series on Videoland is still in it. Changes apply right away, no new fetch needed.

<p align="center"><img src="docs/images/services.png" alt="Streaming services in their logo colours, Videoland set to count for series only" width="100%"></p>

### Setup wizard
The first visit walks you through the theme, TMDb, country and services, Radarr/Sonarr,
Jellyfin/Plex, re-add options, notifications and the automatic check — every step with a test
button where there's something to test. Settings has a test button for every service, which
answers with its version, libraries, root folders or streaming data, and **Test all** right under
the servers checks them in one go, with what is in the form, saved or not.

<p align="center"><img src="docs/images/setup.png" alt="Setup wizard, step 1: picking one of the four themes" width="100%"></p>

### On your phone
The whole app works on a phone, with a tab bar at the bottom. Add it to your home screen.

<p align="center"><img src="docs/images/mobile.png" alt="Overview and movies on a phone" width="70%"></p>

### And more
- **Storage meter**: free space, the part in the blast radius, and free space after nuking it all.
  It updates every 5 minutes. Using a recycle bin on your storage? Empty it after nuking to get the
  space back.
- **Files left behind**: after a nuke Nukarr checks that the folder is really gone and flags it in
  History if Radarr/Sonarr left files in your storage.
- **Notifications** via [ntfy](https://ntfy.sh) and an **automatic check** (daily, weekly or any
  cron expression, translated into plain English as you type): new
  titles to nuke, nuked titles that left your services, a blast-radius summary, failed checks,
  automatic backups.
- **Automatic backups** of History on a schedule, keeping the newest 30 (you choose how many).
- **Posters** on hover and a login screen (one account).

### Themes
Four themes, each with its own colours, heading type, chart colours, app icon and star. Pick one
in **Settings → Theme**. The choice is stored on the server, so every device follows it, and
it is applied before the page is drawn. Missile is the default and is used in the screenshots above.

<p align="center"><img src="docs/images/themes-desktop.png" alt="The overview in the four themes: Missile, Raketa, Daodan and Sarukh" width="100%"></p>

<p align="center"><img src="docs/images/themes.png" alt="The overview on a phone in the four themes" width="100%"></p>

| | Missile (default) | Raketa | Daodan | Sarukh |
|---|---|---|---|---|
| Variant | Western | Eurasian | Oriental | Levant |
| Colours | olive drab, hazard yellow | dark grey, desert beige | lacquer red, gold | near-black, pale gold |
| Star | white star in a broken circle | red star with a white band | faceted red star | star within two arcs |
| Shapes | rounded corners | hard edges | cut corners | arched tops |
| Headings | Big Shoulders Stencil | Russo One | ZCOOL QingKe HuangYou | El Messiri |
| Warning bar | diagonal hazard tape | red and white blocks | red and gold ribbon | gold rule with diamonds |

<sub>Screenshots use demo data. What changed per version: [CHANGELOG.md](CHANGELOG.md).</sub>

## Requirements

- Docker (Compose optional)
- Radarr and/or Sonarr (v3 or later)
- A free [TMDb](https://www.themoviedb.org) account: the **API Read Access Token** from
  Settings → API
- Optional: Jellyfin and/or Plex (watched status, library updates), an ntfy topic

## Install

Nukarr comes as a ready-made image for amd64 and arm64 (Raspberry Pi, most NAS boxes, Apple
Silicon): `ghcr.io/carlovd1991/nukarr`. All you need is the compose file.

```bash
mkdir nukarr && cd nukarr
mkdir data       # Nukarr runs as user 1000 and must be able to write here
curl -o compose.yaml https://raw.githubusercontent.com/carlovd1991/nukarr/main/compose-example.yaml
docker compose up -d
```

Adjust the port and `TZ` in `compose.yaml` if you like. If your own user ID isn't 1000 (`id -u`),
give the folder to the container user with `sudo chown 1000 data`, or set `user:` in the compose
file.

Open `http://<your-server>:8000` and create the login (username and password). The first screen asks
for a one-time **setup code**: Nukarr prints it in the container log (`docker logs nukarr`), so only
someone with access to the server can claim the app.
The setup wizard then walks you through the rest.

Settings and history are stored in `./data` (mounted at `/data`).

### Unraid, Portainer, Synology and other GUIs

Create a container from `ghcr.io/carlovd1991/nukarr:latest` with port `8000`, a folder mapped to
`/data` and the variable `TZ`. Or paste `compose-example.yaml` as a stack.

### Without Compose

```bash
docker run -d --name nukarr --restart unless-stopped \
  -p 8000:8000 -v "$(pwd)/data:/data" -e TZ=Europe/Amsterdam ghcr.io/carlovd1991/nukarr:latest
```

To update: `docker pull ghcr.io/carlovd1991/nukarr:latest`, `docker rm -f nukarr` and the same
`docker run`.

### Build it yourself

```bash
git clone https://github.com/carlovd1991/nukarr.git && cd nukarr
mkdir data && cp compose-example.yaml compose.yaml
```

In `compose.yaml`, swap the `image:` line for `build: .`, then `docker compose up -d --build`.
`compose.yaml` is your own copy and is ignored by git, so `git pull` never overwrites it.

### Behind a reverse proxy

Nukarr listens on port 8000 and honours `X-Forwarded-*` headers. For Traefik on an external
`proxy` network, your `compose.yaml` could look like this:

```yaml
services:
  nukarr:
    image: ghcr.io/carlovd1991/nukarr:latest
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
docker compose pull
docker compose up -d
```

Every release is published as `latest`, as its version (`2.20.0`) and as its minor version
(`2.19`). Pin `:2.19` in `compose.yaml` to get fixes but no new features. Building it yourself:
`git pull && docker compose up -d --build`.

The app loads its scripts and styles with a fingerprint of their contents in the address, so
browsers pick up the new version right after an update; no hard refresh needed.

## Configuration

Everything is set in the app (wizard, **Settings**, **Services**). Keys and tokens are stored in
`data/config.json` and never shown again in the browser.

| Environment variable | Default | Purpose |
|---|---|---|
| `TZ` | `Etc/UTC` | time zone for dates and the automatic check |
| `NUKARR_USERNAME`, `NUKARR_PASSWORD` | – | fix the login in the environment instead of creating it in the app |
| `NUKARR_PASSWORD_FILE` | – | instead of `NUKARR_PASSWORD`: a file with the password on its first line, e.g. a Docker secret |
| `NUKARR_DATA_DIR` | `/data` | data folder |
| `NUKARR_TMDB_BASE`, `NUKARR_TMDB_IMG` | TMDb | only for testing against a fake TMDb |

### Country

Streaming offers differ per country. Pick yours in the wizard or on **Services**; Nukarr then
uses TMDb's data for that country and links to the matching JustWatch site. After changing the
country, fetch your movies and series again.

### Automatic check

**Settings → Notifications** runs a fetch and a History rescan on a schedule, then notifies you:
every day, every week, or **Custom (cron)** with a standard five-field expression
(minute, hour, day of month, month, day of week). Lists (`1,15`), ranges (`1-5`), steps (`*/6`),
names (`mon`, `dec`) and the shortcuts `@hourly`, `@daily`, `@weekly`, `@monthly` and `@yearly`
work. Below the field Nukarr says in words what the expression means and when the next three
checks are, and it updates while you type. When both day of month and day of week are set, a day
that matches either one counts, as in classic cron. Every check fetches all of Radarr, Sonarr and
TMDb, so you get a warning for schedules that run more often than once an hour. Times follow `TZ`.

**The check never nukes anything.** It only fetches, rescans and notifies; deleting always takes
you, a selection and the 1.5-second hold. Streaming data from TMDb (JustWatch) is nearly always
right, but it can't be guaranteed: a title can be listed on a service for a day before it's
really there, or linger after it left. An automatic nuke would delete the files on that bet.
Want it anyway? Feel free to fork Nukarr and build it yourself.

| Expression | Means |
|---|---|
| `30 6 * * 1-5` | At 06:30, Monday to Friday. |
| `0 */6 * * *` | At 00:00, 06:00, 12:00 and 18:00, every day. |
| `0 9 1,15 * *` | At 09:00, on days 1 and 15 of the month. |
| `0 3 * * sat,sun` | At 03:00, on Saturday and Sunday. |

### Files in `data/`

| File | Contents |
|---|---|
| `config.json` | servers, keys, country, selected services, ignored titles, re-add, ntfy, login |
| `history.json` | the nuke history |
| `library.json` | the last fetch of Radarr and Sonarr, with watched status and root folder per title |
| `posters.json` | posters looked up for history entries |
| `provider_colors.json`, `logos/` | the services TMDb knows for your country: logo, colour and ID |
| `schedule.json` | state of the automatic check and automatic backups |
| `backups/` | history backups from "Clear history" and "Back up now"; never removed by Nukarr |
| `backups/auto/` | automatic history backups; the oldest go when the limit in Settings is reached |

## Security

- One account; the password is stored as a scrypt hash, sessions are signed cookies (90 days).
- Creating that account needs a one-time setup code from the container log, unless the login is
  set with `NUKARR_USERNAME`/`NUKARR_PASSWORD` (or `NUKARR_PASSWORD_FILE`).
- Saved keys and tokens only go to the server they were saved for. Point an address at another
  host and the key has to be typed again; the server refuses to send the saved one there.
- At most 10 failed logins per 10 minutes. Turn on the **Failed sign-ins** notification to hear
  about it when that limit is hit, and **Nukes** to get a message every time titles are nuked.
- Requests have a size limit and passwords a maximum length, so nobody can tie the server up
  before signing in. A wrong username takes as long to refuse as a wrong password.
- Backups are only readable by the container user, like `config.json`. Imported history keeps
  only web addresses as posters.
- Nuking needs a deliberate 1.5-second hold; clearing the history needs a fresh backup and two
  confirmations, and the server refuses to clear without that backup.
- After nuking, Nukarr checks that Radarr/Sonarr really removed the folder and warns if files
  were left behind.
- Images from TMDb are only decoded as PNG or JPEG, with size limits. Dependencies are watched
  by Dependabot.
- Each image comes with a signed build provenance attestation; see [SECURITY.md](SECURITY.md) to
  verify it, and for tips on exposing Nukarr safely.

## Development

Python 3.15, FastAPI, httpx, Pillow; the frontend is plain HTML/CSS/JS without a build step. Each
release builds the image for amd64 and arm64 with GitHub Actions (`.github/workflows/docker.yml`)
and publishes it to ghcr.io with a signed build provenance attestation.

```bash
pip install -r requirements.txt
NUKARR_DATA_DIR=./data uvicorn app.main:app --reload
```

- `app/core.py` — settings, history, Radarr/Sonarr/TMDb, fetch, nuke, rescan, re-add, services
- `app/insights.py` — watched status (Jellyfin/Plex), disk space, statistics
- `app/notify.py` — ntfy and the automatic check
- `app/backups.py` — automatic history backups
- `app/cron.py` — cron expressions for the automatic check (the web app has the same rules in `app.js`)
- `app/main.py` — API, login, static files
- `app/static/` — the web app; fonts (Archivo, Big Shoulders Stencil, Russo One, ZCOOL QingKe HuangYou, El Messiri) are OFL
- `app/static/themes/` — the star, app icon and background patterns per theme; the theme styles
  themselves are at the end of `app.css`, one block per `data-theme`

## License

[MIT](LICENSE). Not affiliated with TMDb, JustWatch, Radarr, Sonarr, Jellyfin or Plex. This product
uses the TMDb API but is not endorsed or certified by TMDb.
