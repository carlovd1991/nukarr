# Security

## Reporting a vulnerability

Please don't open a public issue for a security problem. Report it privately instead:
**[Report a vulnerability](https://github.com/carlovd1991/nukarr/security/advisories/new)**
(Security tab → Report a vulnerability).

Include what you found, how to reproduce it and which version you run (Settings shows it at the
bottom). I'll get back to you as soon as I can, fix it, and credit you in the release notes if
you like.

## Supported versions

Only the latest release gets fixes. Update with:

```bash
docker compose pull && docker compose up -d
```

Building it yourself: `git pull && docker compose up -d --build`.

## Verify the image

Every image on ghcr.io is built by GitHub Actions from this repository and carries a signed build
provenance attestation. With the GitHub CLI you can check that an image really comes from here:

```bash
gh attestation verify oci://ghcr.io/carlovd1991/nukarr:latest -R carlovd1991/nukarr
```

## Good to know

- **Keep it off the open internet.** Nukarr is meant for your own network, a VPN, or a reverse
  proxy with HTTPS and its own sign-in in front of it (for example Cloudflare Access, Authelia or
  Authentik). Its login is the only thing between the internet and a tool that deletes files.
- **Behind a reverse proxy, don't publish port 8000 as well.** Leave out `ports:` in
  `compose.yaml` and let the proxy reach the container over its Docker network, or bind it to the
  server itself with `127.0.0.1:8000:8000`. Otherwise anyone on your network can go around the
  proxy.
- **Keys and tokens are stored in `data/config.json`**, readable only by the container user. Keep
  that folder private, and encrypt any backup of it that leaves the server. History backups in
  `data/backups` (and the automatic ones in `data/backups/auto`) hold no keys, and are also
  readable only by the container user.
- **Give Nukarr API keys only for the Radarr and Sonarr instances it should manage.** Nuking
  deletes files through them.
- **Turn on the Failed sign-ins and Nukes notifications** (Settings → Notifications) so you hear
  about sign-in attempts and every nuke.
- **Prefer your own ntfy server with an access token.** On the public ntfy.sh, anyone who knows or
  guesses the topic can read the messages.
- **Optional container hardening:** `compose-example.yaml` has commented lines for a read-only file
  system, dropped capabilities and memory and process limits.
