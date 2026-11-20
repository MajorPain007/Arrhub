# arrhub

One web interface for all your Sonarr, Radarr, SABnzbd, Prowlarr and Seerr instances.

arrhub runs as a single small container. It keeps the API keys of your instances on the server side and talks to the instances on behalf of the browser, so the keys never reach the browser.

Status: early development. The current version covers instance management, login and diagnostics.

## Installation

There is no prebuilt image yet. Build it from a clone of this repository (Docker Engine 25 or newer):

```bash
docker build --build-arg VERSION=2026.11.20.01 -t arrhub:latest .
```

Then copy `compose.example.yml` to your compose folder as `compose.yml`, remove the instances you do not have, adjust the rest and put the API keys into a `.env` file next to it:

```bash
PUID=99
PGID=100
SONARR_APIKEY=...
RADARR_APIKEY=...
SABNZBD_APIKEY=...
```

```bash
mkdir config && chown 99:100 config
docker compose up -d
```

Open arrhub in the browser. On the first visit it asks you to create a user name and a password (at least 10 characters).

Notes:

- The example joins an existing external Docker network called `proxy`, where Traefik and the instances are reachable by their container names. Adjust the network and the instance URLs to your setup.
- The config folder must belong to `PUID:PGID`. On Unraid the defaults `99:100` (nobody:users) match, and `/mnt/user/appdata/arrhub:/config` is the usual volume.
- To reach arrhub without a reverse proxy, add `ports: ["9797:9797"]` to the service.
- The container needs no capabilities and works with a read-only root filesystem. It writes only to `/config`: `arrhub.json` when settings change, and a short check file on start.

## Configuration

All settings are environment variables. Instances can also be added in the web interface (Settings).

| Variable | Default | Meaning |
|---|---|---|
| `ARRHUB_PORT` | `9797` | HTTP port inside the container |
| `ARRHUB_CONFIG_DIR` | `/config` | Folder for `arrhub.json` |
| `ARRHUB_LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `ARRHUB_RESET_PASSWORD` | – | `1` deletes the password on start, see [Password reset](#password-reset) |
| `ARRHUB_<ID>_TYPE` | – | Instance type: `sonarr`, `radarr`, `sabnzbd`, `prowlarr` or `seerr` |
| `ARRHUB_<ID>_URL` | – | Base URL of the instance, e.g. `http://sonarr:8989` or `http://host:8989/sonarr` |
| `ARRHUB_<ID>_APIKEY` | – | API key of the instance |
| `ARRHUB_<ID>_NAME` | ID | Display name |

`<ID>` becomes the instance ID in lower case: `ARRHUB_SONARR_4K_TYPE` defines the instance `sonarr_4k`. IDs may contain `a-z`, `0-9`, `_` and `-`, up to 32 characters.

Instances defined by environment variables are locked in the web interface. Instances added in the web interface are stored in `/config/arrhub.json`. If both define the same ID, the environment wins and the diagnostics page shows a notice.

arrhub refuses to start if a variable is invalid and names the variable and the allowed values.

## API tokens

Scripts, Home Assistant, n8n and similar tools use the same API as the web interface, with an API token instead of a login:

```sh
curl -H "Authorization: Bearer ah_..." https://arrhub.example.com/api/i/sonarr/api/v3/queue
```

- Tokens are managed by a logged-in user (or by anyone in login mode `none`) under Settings → API tokens. The same works by API: `GET /api/tokens` lists them, `POST /api/tokens` with `{"name": "home-assistant", "scope": "read"}` creates one, `DELETE /api/tokens/<id>` revokes it. Changing requests from the browser need the header `X-Arrhub: 1`.
- The token is shown only once, right after creating it (in the dialog or in the answer to `POST /api/tokens`). arrhub stores only its SHA-256 hash in `arrhub.json`. A lost token cannot be shown again; revoke it and create a new one.
- `full`: everything a logged-in user may do, except managing logins and tokens (`/api/auth/*`, `/api/tokens`), which answer 403.
- `read`: only `GET` and `HEAD` on arrhub's own endpoints and on a fixed list of instance endpoints without secrets: Sonarr/Radarr `queue`, `history`, `calendar`, `wanted`, `series`, `movie`, `episode`, `episodefile`, `moviefile`, `system/status`, `health`, `diskspace`, `command`, `MediaCover`; Prowlarr `indexer`, `indexerstats`, `history`, `health`, `system/status`; SABnzbd `mode=queue`, `history`, `version`, `warnings`, `server_stats` (without `name`, which SABnzbd uses for actions); Seerr `request`, `issue`, `status`, `movie`, `tv`. Everything else answers 403 "read token". New instance endpoints stay blocked for read tokens until they are added to the list.
- Requests with a token need no `X-Arrhub` header. A missing, wrong or revoked token answers 401. Wrong tokens count into the same limit as failed logins: after 5 failures within 15 minutes, logins and all token requests are blocked for 60 seconds (429).
- "Last used" is kept in memory and written to `arrhub.json` with the next other change, so token requests cause no disk writes.

## Reverse proxy

- Pass the `Host` header through unchanged. arrhub answers 403 to changing requests (POST, PUT, DELETE) from other origins; for browsers that do not send `Sec-Fetch-Site` it compares `Origin` with `Host`. Traefik keeps the header by default; with nginx use `proxy_set_header Host $host;`.
- Set `X-Forwarded-Proto: https` when the proxy terminates TLS (Traefik does this by default). arrhub then marks the session cookie as `Secure`. Plain HTTP in the LAN also works, without the `Secure` flag.
- Serve arrhub at the root of its own host name (`https://arrhub.example.com/`). A sub path such as `/arrhub/` is not supported.
- Answers from the instances may take up to 120 seconds (interactive search). Keep the proxy timeout at least that long.

## Password reset

1. Set `ARRHUB_RESET_PASSWORD=1` and restart the container. The log confirms that the password was deleted.
2. Open arrhub and set a new user name and password.
3. Remove the variable and restart again. As long as it is set, the password is deleted on every start.

## Health check

`GET /healthz` answers 200 without login. The image runs `/arrhub healthcheck` as Docker health check, which calls `/healthz` on `127.0.0.1:$ARRHUB_PORT` and exits with 0 or 1.

## Security

- The browser only talks to arrhub. arrhub adds the API key when it forwards a request to an instance and removes cookies, `Authorization` and API keys sent by the browser.
- `/config/arrhub.json` contains the API keys of the instances added in the web interface, the password hash (PBKDF2-SHA256) and the SHA-256 hashes of the API tokens. It is written with permissions 0600. Protect the config folder and its backups accordingly.
- Login modes: `local` (default) with user name and password, or `none` (Settings). With `none`, everyone who can reach arrhub controls all instances. Use it only behind another authentication layer.
- Sessions live in memory for 30 days of inactivity and end with a restart or log out. After 5 failed logins or API token checks within 15 minutes all logins and token requests are blocked for 60 seconds.
- Do not expose arrhub to the internet without TLS and login.
- The image is based on distroless `static`, runs as non-root (UID 65532 or `PUID:PGID`) and contains no shell. arrhub makes no requests except to your instances: no telemetry, no external fonts or scripts.

## Building from source

Requirements: Node.js 22.18 or newer, Go 1.27.4 or newer.

```bash
cd web && npm ci && npm run build && cd ..
go build -trimpath -ldflags "-X main.version=2026.11.20.01" -o arrhub .
ARRHUB_CONFIG_DIR=./data ./arrhub
```

The web interface is built first because the Go binary embeds `web/dist/ui`. Without it, Go still builds, but `/` answers 503 and the log shows a warning. Without `-ldflags` the version is `dev`.

Tests:

```bash
cd web && npm run check && cd ..
go test -race ./...
```

`testenv/` contains a compose file with real Sonarr, Radarr, Prowlarr and SABnzbd containers for testing, see `testenv/README.md`.
