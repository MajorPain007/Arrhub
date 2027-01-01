# arrhub

> **Beta (0.x).** Usable every day, but settings may still change between versions. Pin a version (`ghcr.io/majorpain007/arrhub:0.8`) if you do not want surprises.

One place for all your Sonarr, Radarr, SABnzbd and Prowlarr instances: their original web interfaces side by side in one tab, in a single small container.

![Sonarr in arrhub](docs/overview.webp)

| Settings | Phone |
|---|---|
| ![Settings](docs/settings.webp) | ![Phone](docs/phone.webp) |

## Features

- **The original interfaces**: every page and function of your apps, exactly as you know them. arrhub passes them through and adds a bar to switch between them.
- **One address, one login** for all apps: user name and password with an optional second factor, or OIDC (Pocket ID, Authentik, Keycloak). Only arrhub needs to be reachable, the apps can stay in the Docker network.
- **Status of each app** in the bar: green, orange (warnings) or red (errors or not reachable), with the reason in the tooltip.
- **Stays where you were**: switching keeps every app open, and a reload brings back the page you had open.
- **One language**: English or German, picked once in arrhub and set in all apps at that moment. An app you change later keeps its own language.
- Dark and light mode, works on phones.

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

The full list, including the variables of the example compose file: [docs/configuration.md](docs/configuration.md). Reverse proxy, host names, failed logins, password reset, troubleshooting, health check and building from source: [docs/advanced.md](docs/advanced.md).

## Security

- arrhub adds the API keys on the server. Everyone who is signed in to arrhub can use the apps fully and sees their settings, including their API keys, as in the apps themselves. Details: [docs/advanced.md](docs/advanced.md#security-details).
- Use the login, or `none` only behind another authentication layer: with `none`, everyone who can reach arrhub controls all instances.
- Sign-in with an OIDC provider such as Pocket ID is possible, with the local login as emergency access. See [OIDC](docs/configuration.md#oidc).
- Put arrhub behind a reverse proxy with TLS, set `ARRHUB_HOSTS` and `ARRHUB_TRUSTED_PROXIES`, and do not expose it to the internet without login.
- The login can ask for a second factor: a code from an authenticator app or a passkey. See [Two-factor login](docs/configuration.md#two-factor-login).
- `/config/arrhub.json` holds the API keys of instances added in the web interface and the password hash. Protect the folder and its backups.

## Updates

To update:

```bash
docker compose pull arrhub
docker compose up -d arrhub
```

The version is shown at the end of the settings and in the log.

## Credits

The license texts are in `web/public/assets/licenses/` and inside the image. The bundled font [Roboto](https://github.com/googlefonts/roboto-classic) is licensed under the SIL Open Font License 1.1, the icons are from [Font Awesome Free](https://fontawesome.com) (icons CC BY 4.0, code MIT). arrhub is an independent project and contains no code of Sonarr, Radarr, Prowlarr or SABnzbd. It shows the interfaces of the apps you run yourself.
