# Changelog

## 2.20.0 — 2026-12-12
- **Automatic backups** of History, on by default: every day at 03:00 into
  `data/backups/auto`. Choose daily, weekly or a cron expression (with the same live translation
  and examples as the automatic check), how many backups to keep (30 by default, 1 to 365; the
  oldest automatic backup goes when a new one arrives) and whether to skip a backup when History
  hasn't changed (on by default). Set it in **Settings → Backups**.
- **History → Backups** shows the folder, the number of backups (automatic and manual), the most
  recent one with its number of titles, when the next one runs and the space used. Each backup is
  labelled *Auto* or *Manual*, and **Back up now** makes one by hand.
- New **Automatic backups** notification (off by default): a message for every automatic backup.
  A failed backup is also sent when **Failed checks** is on.
- Nothing changes for existing backups: those from Clear history and Back up now stay in
  `data/backups` and are never removed. Restore works for both kinds.
- **Test all** moved up in Settings, right under the servers it tests. **Save settings** stays at
  the bottom and saves the whole form, backups included.
- **Backups** and **Clear history** in History are now regular buttons, like the export and
  import buttons next to them. README, SECURITY.md, website and the History screenshot updated.

## 2.19.0 — 2026-12-12
Security hardening. Nothing changes for existing installs: logins, sessions, settings and
notifications keep working as before.
- **Failed sign-ins notification** (off by default): a message when 10 wrong passwords or setup
  codes arrive within 10 minutes, at most once an hour. Together with the existing **Nukes**
  notification you hear about sign-in attempts and every nuke.
- **`NUKARR_PASSWORD_FILE`**: read the password for the environment login from a file, such as a
  Docker secret, instead of `NUKARR_PASSWORD`.
- Requests have a size limit (generous, so nothing that works today is refused) and passwords a
  maximum length of 1024 characters, so nobody can tie the server up before signing in.
- A wrong username takes as long to refuse as a wrong password. Passwords with special characters
  in `NUKARR_PASSWORD` no longer cause an error. New usernames can't contain `|`.
- The Plex token goes in a header when Nukarr asks Plex to update its library, so it stays out of
  access logs.
- New history backups are readable only by the container user, like `config.json`.
- Imported history keeps posters only when they're web addresses.
- SECURITY.md: how to verify the image's signed provenance, how to keep Nukarr off the open
  internet, port binding behind a reverse proxy, and backups of `data/`. `compose-example.yaml`
  has commented lines for extra container hardening.

## 2.18.0 — 2026-12-11
- **Settings → Theme** (was Appearance) shows the four themes as the same previews as the setup
  wizard instead of a dropdown. On phones the selected one shows its description.
- The storage meter says to empty the recycle bin on your storage after nuking, and that it updates
  every 5 minutes.
- README and website screenshots updated.

## 2.17.0 — 2026-12-11
- **Count a service for movies, series or both**: under Services → Your services every checked
  service has *Both / Movies / Series*. Set Videoland to *Series* and a film that's only on
  Videoland stays out of the blast radius, while a series on Videoland stays in. On Movies and
  Series the service still shows, struck through, so you can see why a title doesn't count.
- Unchecking a service or changing what it counts for applies right away, without a new fetch.
  The overview, storage meter, filters, notifications and the automatic check all follow it.
- README, website and the services screenshot updated.

## 2.16.0 — 2026-12-11
- **Quality column** on Movies and Series: the quality profile each title has in Radarr or Sonarr,
  sortable and searchable. It fills in on the next fetch.
- **Quality filter**: a second row of chips with one chip per profile in use and its count. It
  works together with the other filters, so *On my services* plus *Ultra-HD* shows the 4K titles
  that also stream.
- Selected filter chips (Movies, Series and History) use the theme's accent colour instead of
  white.
- README and website screenshots updated.

## 2.15.0 — 2026-12-11
- **A test button per service** in Settings (Radarr, Sonarr, Jellyfin, Plex, TMDb), plus **Test all**.
  Each answers with what matters: the Radarr/Sonarr version, quality profiles and root folders with
  free space; the Jellyfin server, version and how many movies and series it has; the Plex version
  and its movie and TV libraries; whether the TMDb token works and how many streaming services it
  knows in your country. Results show under each service, in the theme's colours. The setup wizard
  uses the same tests.
- The Plex test now checks the token too, not only whether the server answers.
- A Radarr or Sonarr test that passes reloads the re-add lists with what's in the form, so new
  profiles and root folders show up without saving first.

## 2.14.0 — 2026-12-11
- **Theme in the setup wizard**: the first step shows the four themes as small drawn previews in
  their own colours, type, star and warning bar. Picking one changes the app right away; the
  summary at the end names it. On phones the previews sit two by two.

## 2.13.0 — 2026-12-11
- **Ready-made image** for amd64 and arm64: `ghcr.io/carlovd1991/nukarr`, tagged `latest`, the
  version (`2.13.0`) and the minor version (`2.13`). Installing needs only the compose file;
  updating is `docker compose pull && docker compose up -d`. Every release is built and published
  by GitHub Actions, with a signed build provenance attestation.
- `compose-example.yaml` uses the image, with building from source as a commented alternative, an
  optional `user:` for other user IDs and `no-new-privileges`.
- README: install from the image, a section for Unraid, Portainer and Synology, and building it
  yourself as an option.
- Dependabot also keeps the GitHub Actions in the workflow up to date.

## 2.12.0 — 2026-12-11
- **Security**: saved keys and tokens stay with their own server. When the Radarr, Sonarr,
  Jellyfin, Plex or ntfy address points to another host, the saved key has to be typed again;
  saving, testing and the re-add lists refuse to send it there. The form clears the key field as
  soon as the address changes host, and puts it back when you change it back.
- **Security**: creating the account needs a one-time setup code, printed in the container log
  (`docker logs nukarr`) on every start until an account exists. Wrong codes count towards the
  login limit. Not needed when `NUKARR_USERNAME`/`NUKARR_PASSWORD` are set.
- Thanks to [@mrcspyhooma](https://github.com/mrcspyhooma) for reporting both.

## 2.11.1 — 2026-12-11
- Docker shows the right version in Settings (the Dockerfile no longer sets its own).
- README: Compose is optional, with the plain `docker run` commands, and a note to create `data/`
  first so the container user (1000) can write to it.

## 2.11.0 — 2026-12-11
- **Cron schedule** for the automatic check: next to every day and every week, Frequency has
  **Custom (cron)** with a five-field expression. Below the field Nukarr translates it into plain
  English and lists the next three checks, live while you type; mistakes are named field by
  field. Example buttons fill in common schedules. Schedules more often than once an hour get a
  warning. The setup wizard has the same option.
- Lists, ranges, steps, month and day names, Sunday as 0 or 7, and `@hourly`, `@daily`,
  `@weekly`, `@monthly` and `@yearly` are supported. The server checks the expression too and
  refuses an invalid one.

## 2.10.0 — 2026-12-11
- **Themes**: Settings → Appearance has a theme choice, stored on the server for every device and
  applied before the page is drawn. Four themes, each with its own colours, heading type, chart
  colours, app icon and star:
  - **Missile** (Western, the default): olive drab, hazard yellow and the white star.
  - **Raketa** (Eurasian): dark grey, desert beige, the red star and hard edges.
  - **Daodan** (Oriental): lacquer red, gold, the faceted star and cut corners.
  - **Sarukh** (Levant): near-black, pale gold, the star within two arcs and arched tops.
- The star sits large and faint beside the blast radius, small in the sidebar, behind the sign-in
  panel and in the corner of the nuke dialog.
- Headings are in capitals. Present and watched use the theme's light yellow.
- **Disarm** is a proper button in the armed bar, so it stands out next to Nuke.
- The terminal font option is gone.
- Better fit on every screen: the bottom bar on phones no longer makes the page scroll sideways,
  the time field and country dropdown stay inside their box on iPhone, lone text fields are one
  column wide, tables fit without sideways scrolling down to tablet width, and the page is centred
  on wide screens.
- Browsers always load the newest app.js and app.css after an update: their address carries a
  fingerprint of the files.

## 2.9.1 — 2026-12-10
- The overview meter is called **Storage** and the column on Movies and Series **Library**; texts
  and notifications speak of your library, storage and media shelf.

## 2.9.0 — 2026-12-08
- **Re-add with dropdowns**: quality profiles, root folders and language profiles are read from
  Radarr and Sonarr. Settings and the setup wizard show them as dropdowns, with a separate quality
  profile for Radarr and for Sonarr (the old shared setting is taken over for both). The re-add
  dialog lets you pick another profile or root folder for that one title; Nukarr only accepts
  profiles and folders that Radarr/Sonarr actually have.

## 2.8.1 — 2026-12-08
- Python 3.15 (Docker image `python:3.15-slim`), FastAPI 0.165.2, uvicorn 0.55.0, httpx 0.29.0.
- Dependabot no longer checks GitHub Actions (the repository has no workflows).

## 2.8.0 — 2026-12-08
- **Files left behind** ([#2](https://github.com/carlovd1991/nukarr/issues/2)): Radarr/Sonarr confirm a
  delete before the files are gone. Nukarr now remembers each title's folder and checks one and
  five minutes after nuking whether it is still in storage (listed as unmapped in the root folder;
  no file access needed). If so, the title gets a *Files left behind* label in History with
  *Check again*, its space counts as unconfirmed in Stats, and ntfy sends a warning (Failed
  checks). Rescans check again too.
- **Security** ([#1](https://github.com/carlovd1991/nukarr/issues/1)): Pillow 13.0.0 (fixes known CVEs,
  including JPEG decoding). Logos are only decoded as PNG or JPEG, downloads are capped at 1 MB
  and logo-sized images, and logo file names from TMDb are validated before they are written.
  Dependabot watches pip, Docker and GitHub Actions.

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
- Storage meter: a root folder is no longer matched to the container's own disk when Radarr/Sonarr
  don't list its mount; the root folder's own measurement is used.

## 2.4.0
- Watched column from Jellyfin and/or Plex, with sorting and a "Watched + on my services" filter.
- Storage meter on the overview.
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
