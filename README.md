# arrhub

> **Beta (0.x).** Usable every day, but settings and the API may still change between versions. Pin a version (`ghcr.io/majorpain007/arrhub:0.1`) if you do not want surprises.

One web interface for all your Sonarr, Radarr, SABnzbd, Prowlarr and Seerr instances, in a single small container that keeps the API keys on the server.

![Overview](docs/overview.webp)

| Library | Activity |
|---|---|
| ![Library](docs/library.webp) | ![Activity](docs/activity.webp) |

## Features

- **Overview** dashboard: a tile per app, totals, what needs attention, recently added and coming up; sections can be reordered and hidden.
- **Library** of every Sonarr and Radarr instance: list and poster views, filters, detail pages, add, edit, delete, files, rename, interactive search, manual import, mass editing; Radarr collections and discover.
- **Activity**: one merged queue and history of all Sonarr, Radarr and SABnzbd instances, with pause, resume, delete, priority, category and import of stuck downloads.
- **Calendar** of all instances and **Wanted** (missing, cutoff unmet) per instance.
- **Settings and system pages** of Sonarr, Radarr and SABnzbd, following the menus of the original apps.
- **Login** or no login behind another authentication layer, **API tokens** (`read`/`full`) with OpenAPI description, a **Homepage** widget and a **diagnostics** page.
- Search across all instances, dark and light mode, works on phones. Prowlarr and Seerr show status and health; their own pages are not done yet.

## Quick start

1. Copy [`compose.example.yml`](compose.example.yml) as `compose.yml` and [`.env.example`](.env.example) as `.env` into a new folder.
2. Fill in `.env` (user, time zone, API keys from Settings → General of each app) and remove the instances you do not have from `compose.yml`.
3. Create the config folder and start arrhub:

```bash
mkdir config && chown 1000:1000 config
docker compose up -d
```

The folder must belong to the user in `PUID` and `PGID`. On Unraid that is `99:100`: set `PUID=99` and `PGID=100` in `.env` and use `chown 99:100 config`.

Open `http://<server>:9797`. The example expects the instances in an external Docker network `proxy`; adjust it to yours. Labels for Traefik are included as a commented-out example, see [docs/configuration.md](docs/configuration.md#compose-file).

Open arrhub within 30 minutes after the start. The first visit asks whether arrhub uses a login (user name and password) or none. After 30 minutes the setup closes until the next restart, so nobody else on your network can take over a forgotten instance.

## Configuration

All settings are environment variables. The most important ones:

| Variable | Meaning |
|---|---|
| `ARRHUB_<ID>_TYPE`, `_URL`, `_APIKEY` | One instance: type (`sonarr`, `radarr`, `sabnzbd`, `prowlarr`, `seerr`), base URL and API key, e.g. `ARRHUB_SONARR_TYPE=sonarr`. Instances can also be added in the web interface |
| `ARRHUB_AUTH_MODE` | `local` (login) or `none`. Without it, the first-run setup asks |
| `ARRHUB_HOSTS` | Host names under which arrhub is opened, e.g. `arrhub.example.com`. IP addresses and `localhost` always work |
| `ARRHUB_TRUSTED_PROXIES` | Address or network of your reverse proxy, e.g. `172.18.0.0/16` |
| `PUID`, `PGID` | User and group that run the container, `1000` by default, `99`/`100` on Unraid |

The full list, including the variables of the example compose file: [docs/configuration.md](docs/configuration.md). API tokens, the Homepage widget, reverse proxy, host names, failed logins, password reset, diagnostics, health check and building from source: [docs/advanced.md](docs/advanced.md).

## Security

- The browser talks only to arrhub. API keys and other secrets in the answers of the instances are replaced by `(hidden)`; the remaining gaps are listed in [docs/advanced.md](docs/advanced.md#security-details).
- Use the login, or `none` only behind another authentication layer: with `none`, everyone who can reach arrhub controls all instances.
- Put arrhub behind a reverse proxy with TLS, set `ARRHUB_HOSTS` and `ARRHUB_TRUSTED_PROXIES`, and do not expose it to the internet without login.
- API tokens are shown once and stored as hashes. Give scripts a `read` token where possible.
- `/config/arrhub.json` holds the API keys of instances added in the web interface and the password hash. Protect the folder and its backups.

## Versions and updates

Images are built from version tags and published as `ghcr.io/majorpain007/arrhub` with the tags `0.x.y`, `0.x` and `latest` (`linux/amd64`). Versions follow [SemVer](https://semver.org); while they start with `0.`, a new minor version may change settings or the API.

To update:

```bash
docker compose pull arrhub
docker compose up -d arrhub
```

The version is shown on the diagnostics page and in the log.
