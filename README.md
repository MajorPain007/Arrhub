# arrhub

> **Beta (0.x).** Usable every day, but settings and the API may still change between versions. Pin a version (`ghcr.io/majorpain007/arrhub:0.1`) if you do not want surprises.

One web interface for all your Sonarr, Radarr, SABnzbd and Prowlarr instances, in a single small container that keeps the API keys on the server.

![Overview](docs/overview.webp)

| Series page | Activity |
|---|---|
| ![Series page](docs/library.webp) | ![Activity](docs/activity.webp) |

| Settings | Glass look |
|---|---|
| ![Settings](docs/settings.webp) | ![Glass look](docs/glass.webp) |

## Features

- **Overview** of all apps: recently added titles, calendar, health messages and failed downloads, totals and a tile per app. Sections can be reordered and hidden.
- **Media search** on the overview: find movies and series, pick instance, folder and quality profile, add them and start the search for releases.
- **Library** of every Sonarr and Radarr instance: list and poster views, filters, detail pages, add, edit, delete, files, rename, interactive search, manual import, mass editing, Radarr collections and discover.
- **Activity**: one merged queue and history of all Sonarr, Radarr and SABnzbd instances, with pause, resume, delete, priority, category and import of stuck downloads.
- **Calendar** of all instances and **Wanted** (missing, cutoff unmet) per instance.
- **Settings and system pages** of Sonarr, Radarr, SABnzbd and Prowlarr, following the menus of the original apps. SABnzbd needs version 5.2 or newer.
- **Prowlarr**: indexers (add from the definitions, test, bulk edit), statistics, release search with grab and download, and history.
- **Login** or no login behind another authentication layer, **API tokens** (`read`/`full`) with OpenAPI description, a **Homepage** widget and a **diagnostics** page.
- **Looks and works like Sonarr and Radarr**: menus, toolbars, tables and settings sit where you know them. A glass look with the same layout is in Settings → Appearance.
- **One language for all apps**: English or German, picked once in arrhub. arrhub sets it in Sonarr, Radarr, Prowlarr and SABnzbd at that moment. An app you change later keeps its own language. Texts, date and time formats come from the apps themselves.
- Search across all instances, dark and light mode, works on phones.

## Quick start

1. Copy [`compose.example.yml`](compose.example.yml) as `compose.yml` and [`.env.example`](.env.example) as `.env` into a new folder.
2. Fill in `.env` (user, time zone, API keys from Settings → General of each app) and remove the instances you do not have from `compose.yml`.
3. Create the config folder and start arrhub:

```bash
mkdir config && chown 1000:1000 config
docker compose up -d
```

The folder must belong to the user in `PUID` and `PGID`. On Unraid that is `99:100`: set `PUID=99` and `PGID=100` in `.env` and use `chown 99:100 config`.

Open `http://<server>:9797`. The example expects the instances in an external Docker network `proxy`. Adjust it to yours. Behind Traefik, Caddy or Nginx Proxy Manager see [Reverse proxy](docs/advanced.md#reverse-proxy).

Open arrhub within 30 minutes after the start. The first visit asks whether arrhub uses a login (user name and password), sign-in with an OIDC provider or none. After 30 minutes the setup closes until the next restart, so nobody else on your network can take over a forgotten instance.

## Configuration

All settings are environment variables. The most important ones:

| Variable | Meaning |
|---|---|
| `ARRHUB_<ID>_TYPE`, `_URL`, `_APIKEY` | One instance: type (`sonarr`, `radarr`, `sabnzbd`, `prowlarr`), base URL and API key, e.g. `ARRHUB_SONARR_TYPE=sonarr`. Instances can also be added in the web interface |
| `ARRHUB_AUTH_MODE` | `local` (login), `oidc` or `none`. Without it, the first-run setup asks |
| `ARRHUB_HOSTS` | Host names under which arrhub is opened, e.g. `arrhub.example.com`. IP addresses and `localhost` always work |
| `ARRHUB_TRUSTED_PROXIES` | Address or network of your reverse proxy, e.g. `172.18.0.0/16` |
| `PUID`, `PGID` | User and group that run the container, `1000` by default, `99`/`100` on Unraid |

The full list, including the variables of the example compose file: [docs/configuration.md](docs/configuration.md). API tokens, the Homepage widget, reverse proxy, host names, failed logins, password reset, diagnostics, health check and building from source: [docs/advanced.md](docs/advanced.md).

## Security

- The browser talks only to arrhub, except for posters of movies in Radarr's collections and discover, which load from `image.tmdb.org` as in Radarr. API keys and other secrets in the answers of the instances are replaced by `(hidden)`. The remaining gaps are listed in [docs/advanced.md](docs/advanced.md#security-details).
- Use the login, or `none` only behind another authentication layer: with `none`, everyone who can reach arrhub controls all instances.
- Sign-in with an OIDC provider such as Pocket ID is possible, with the local login as emergency access. See [OIDC](docs/configuration.md#oidc).
- Put arrhub behind a reverse proxy with TLS, set `ARRHUB_HOSTS` and `ARRHUB_TRUSTED_PROXIES`, and do not expose it to the internet without login.
- The login can ask for a second factor: a code from an authenticator app or a passkey. See [Two-factor login](docs/configuration.md#two-factor-login).
- API tokens are shown once and stored as hashes. Give scripts a `read` token where possible.
- `/config/arrhub.json` holds the API keys of instances added in the web interface and the password hash. Protect the folder and its backups.

## Updates

To update:

```bash
docker compose pull arrhub
docker compose up -d arrhub
```

The version is shown on the diagnostics page and in the log.

## Credits

The license texts are in `web/public/assets/licenses/` and inside the image. The bundled font [Roboto](https://github.com/googlefonts/roboto-classic) is licensed under the SIL Open Font License 1.1, the icons are from [Font Awesome Free](https://fontawesome.com) (icons CC BY 4.0, code MIT). The background pictures are listed in [web/BACKDROPS.md](web/BACKDROPS.md). arrhub is an independent project and contains no code or logos of Sonarr, Radarr, Prowlarr or SABnzbd.
