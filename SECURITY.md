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
git pull
docker compose up -d --build
```

## Good to know

- Nukarr is meant for your own network or behind a reverse proxy with HTTPS. Don't expose port
  8000 to the internet directly.
- Keys and tokens are stored in `data/config.json`. Keep that folder private and out of backups
  you share.
- Nuking deletes files through Radarr and Sonarr. Give Nukarr API keys only for the instances it
  should manage.
