# arrhub

> **This project is vibe coded.** arrhub was built with Claude (Claude Code), an AI coding assistant, under the direction of a homelab admin who is not a professional programmer. The code is reviewed by tests, linters, security scanners and mutation tests, but not line by line by a human expert. Read the [Security](#security) section and decide for yourself whether you want to run it.

> **Beta (0.x).** arrhub is usable every day, but things may still change between versions, including settings and the API. Pin a version (`ghcr.io/majorpain007/arrhub:0.1`) if you do not want surprises.

One web interface for all your Sonarr, Radarr, SABnzbd, Prowlarr and Seerr instances.

arrhub runs as a single small container. It keeps the API keys of your instances on the server side and talks to the instances on behalf of the browser. It hides keys and other secrets in the answers of the instances as `(hidden)`, with the gaps listed under [Security](#security); a backup ZIP of Sonarr, Radarr or Prowlarr downloaded through arrhub contains the API key of that app.

![Overview](docs/overview.webp)

| Library | Activity |
|---|---|
| ![Library](docs/library.webp) | ![Activity](docs/activity.webp) |

## Features

- **Overview**: a dashboard with a tile per app, totals, what needs attention, recently added titles and what is coming up. Sections can be reordered and hidden (Customize).
- **Library** of every Sonarr and Radarr instance: list and poster views, filters, detail pages, adding, editing, deleting, files, rename, interactive search, manual import, mass editing, history; Radarr collections and discover.
- **Activity**: the merged download queue of all Sonarr, Radarr and SABnzbd instances (refreshed every 4 s while the page is visible) and the merged history, with actions such as pause, resume, delete, priority, category and import of stuck downloads.
- **Calendar** of all Sonarr and Radarr instances (month, week, forecast, day, agenda) and **Wanted** (missing, cutoff unmet) per instance.
- **Settings and system pages** of Sonarr, Radarr and SABnzbd (indexers, download clients, profiles, custom formats, naming, servers, categories, scheduling, logs, backups and more), following the menu structure of the original apps.
- **Login** with a first-run setup, or no login behind another authentication layer; **API tokens** (`read` or `full`) with an API page and OpenAPI description; a **Homepage** widget endpoint; a **diagnostics** page.
- Search across all instances, dark and light mode, works on phones.
- Prowlarr and Seerr are listed with status and health; their own pages are not done yet.

## Quick start

1. Copy [`compose.example.yml`](compose.example.yml) as `compose.yml` and [`.env.example`](.env.example) as `.env` into a new folder.
2. Fill in `.env`: the user and group that run arrhub (`PUID`, `PGID`), the host name of arrhub, the subnet of your reverse proxy network and the API keys of your instances (Settings → General in each app). Remove the instances you do not have from `compose.yml`.
3. Create the config folder for the user that runs arrhub and start it:

```bash
mkdir config && chown 1000:1000 config
docker compose up -d
```

The config folder must belong to the user set in `PUID` and `PGID`. On Unraid that is `99:100` (nobody:users): set `PUID=99` and `PGID=100` in `.env` and use `chown 99:100 config`.

Open arrhub in the browser within 30 minutes after the container starts. On the first visit it asks how arrhub should be protected:

- **With login**: enter a user name and a password (at least 10 characters, twice). You are logged in right away.
- **Without login**: after a warning, everyone who can reach arrhub on your network can use it. Only choose this if arrhub is protected otherwise, for example by a reverse proxy with its own login. You can turn the login on later in Settings. Until then anyone who can reach arrhub can also turn it on with their own password and lock you out; `ARRHUB_RESET_PASSWORD` gets you back in.

The setup is only possible within 30 minutes after the start, so nobody else on your network can set up a forgotten instance later. After that the page says "Restart the container to set up arrhub"; a restart opens the setup for another 30 minutes. Setup requests after the 30 minutes count as failed logins. The time lives in memory only and starts again with every start.

To skip the choice, set `ARRHUB_AUTH_MODE`. With `none` there is no setup and no login. With `local` the setup only offers the login.

Notes:

- The example joins an existing external Docker network called `proxy`, where Traefik and the instances are reachable by their container names. Adjust the network and the instance URLs to your setup.
- `ARRHUB_HOSTS` must contain the host name of the Traefik rule, otherwise arrhub rejects the requests, see [Host names](#host-names).
- `ARRHUB_TRUSTED_PROXIES` must be the subnet of that network, so that arrhub sees the address of each client instead of Traefik's, see [Reverse proxy](#reverse-proxy). Show it with `docker network inspect proxy --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}'`.
- The config folder must belong to `PUID:PGID` (`1000:1000` by default). On Unraid use `99:100` (nobody:users), with `/mnt/user/appdata/arrhub` as `ARRHUB_CONFIG`.
- To reach arrhub without a reverse proxy, add `ports: ["9797:9797"]` to the service.
- The example uses the Traefik entrypoint `websecure`; use the name of your HTTPS entrypoint.
- `ARRHUB_CONFIG` in `.env` is the host folder for `/config`, `./config` by default.
- The container needs no capabilities and works with a read-only root filesystem. It writes only to `/config`: `arrhub.json` when settings change, and a short check file on start.

## Configuration

All settings are environment variables. Instances can also be added in the web interface (Settings).

| Variable | Default | Meaning |
|---|---|---|
| `ARRHUB_PORT` | `9797` | HTTP port inside the container |
| `ARRHUB_CONFIG_DIR` | `/config` | Folder for `arrhub.json` |
| `ARRHUB_LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `ARRHUB_AUTH_MODE` | – | `local` (login) or `none` (no login). Fixes the login mode and wins over the choice in the web interface; without it, the setup asks, see [Installation](#installation) |
| `ARRHUB_RESET_PASSWORD` | – | A new value deletes the login on the next start, see [Password reset](#password-reset) |
| `ARRHUB_HOSTS` | – | Comma-separated host names under which arrhub is opened, e.g. `arrhub.example.com,tower.local`, without scheme and port. IP addresses and `localhost` always work, see [Host names](#host-names) |
| `ARRHUB_TRUSTED_PROXIES` | – | Comma-separated IP addresses or CIDR networks of reverse proxies whose `X-Forwarded-For` and `X-Real-IP` headers arrhub trusts, e.g. `172.18.0.0/16`, see [Reverse proxy](#reverse-proxy) |
| `ARRHUB_<ID>_TYPE` | – | Instance type: `sonarr`, `radarr`, `sabnzbd`, `prowlarr` or `seerr` |
| `ARRHUB_<ID>_URL` | – | Base URL of the instance, e.g. `http://sonarr:8989` or `http://host:8989/sonarr` |
| `ARRHUB_<ID>_APIKEY` | – | API key of the instance |
| `ARRHUB_<ID>_NAME` | ID | Display name |
| `ARRHUB_<ID>_SHORT` | from the name | Short label in the app bar, up to 3 letters or digits, e.g. `Ani` |
| `ARRHUB_<ID>_CALENDAR` | `true` | `false` hides the instance in the mixed calendar and in Coming up; its own calendar keeps it. For instances defined by variables only; instances in `arrhub.json` have the switch under Settings → Instances |
| `ARRHUB_<ID>_DASHBOARD` | `true` | `false` hides the instance on the dashboard (totals, tiles, recently added, needs attention); it stays in the sidebar and keeps its own pages |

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
- `read`: only `GET` and `HEAD` on arrhub's own endpoints and on a fixed list of instance endpoints: Sonarr/Radarr `queue`, `history`, `calendar`, `wanted`, `series`, `movie`, `episode`, `episodefile`, `moviefile`, `system/status`, `health`, `diskspace`, `command`, `MediaCover`; Prowlarr `indexer`, `indexerstats`, `history`, `health`, `system/status`; SABnzbd `mode=queue`, `history`, `version`, `warnings`, `server_stats` (without `name`, which SABnzbd uses for actions); Seerr `request`, `issue`, `status`, `movie`, `tv`. Everything else answers 403 "read token". In every answer to a read token arrhub replaces secrets in URLs with `(hidden)`: parameters whose name contains `key`, `pass`, `token`, `secret` or `auth`, the Newznab `r`, a key as path segment after `/api/`, long key-like path segments (16 or more hex digits, or 32 or more letters and digits), tracker URLs in magnet links, user info and the keys of all instances. Images, audio and video pass unchanged. Read tokens cannot read logs (except the SABnzbd warnings) or download backups. New instance endpoints stay blocked for read tokens until they are added to the list. `GET /api/diag` answers a read token without addresses and configuration, see [Diagnostics](#diagnostics).
- A token is checked wherever it is sent, also on public paths such as `/healthz` and the web interface, where a wrong token answers 401. `/api/auth/*` (also `/api/auth/status`) answers 403 to every token. Do not add a token to health checks.
- Requests with a token need no `X-Arrhub` header. A missing, wrong or revoked token answers 401. Wrong tokens are limited per client address, see [Failed logins and wrong tokens](#failed-logins-and-wrong-tokens). A valid token is never blocked.
- "Last used" is kept in memory and written to `arrhub.json` with the next other change, so token requests cause no disk writes.

The page API in the web interface lists all endpoints with parameters, answers, access levels and curl examples. The same description is available as OpenAPI 3.1 at `GET /api/openapi.json` (login or token needed), for tools that generate clients or import it.

## Homepage

[Homepage](https://gethomepage.dev) (gethomepage) shows arrhub with its `customapi` widget. `GET /api/widget` gives one flat JSON object for it: `downloadsActive`, `downloadsTotal`, `downloadSpeed` (bytes per second), `downloadTimeLeft` (seconds), `series`, `episodes`, `episodesMissing`, `movies`, `moviesMissing`, `healthWarnings`, `healthErrors`, `instancesOnline`, `instancesTotal`, `nextTitle` and `nextDate`. Library numbers and missing counts come from the 5 minute memory of the overview, health, queue and calendar are asked from the instances on every call, so let Homepage poll once a minute (`refreshInterval: 60000`). The widget leaves out instances that are hidden on the dashboard (the next appointment leaves out instances hidden in the calendar). Create a `read` token under Settings → API tokens and put it in `services.yaml`:

```yaml
- Media:
    - arrhub:
        icon: mdi-television-play
        href: https://arrhub.example.com
        description: Sonarr, Radarr and SABnzbd
        widget:
          type: customapi
          url: http://arrhub:9797/api/widget
          refreshInterval: 60000
          headers:
            Authorization: Bearer <read-token>
          mappings:
            - field: downloadsActive
              label: Downloading
              format: number
            - field: downloadSpeed
              label: Speed
              format: bytes
              suffix: /s
            - field: episodesMissing
              label: Missing
              format: number
            - field: nextDate
              label: Next
              format: relativeDate
    - arrhub details:
        icon: mdi-television-play
        href: https://arrhub.example.com
        widget:
          type: customapi
          url: http://arrhub:9797/api/widget
          refreshInterval: 60000
          display: list
          headers:
            Authorization: Bearer <read-token>
          mappings:
            - field: instancesOnline
              label: Instances online
              format: number
            - field: series
              label: Series
              format: number
            - field: movies
              label: Movies
              format: number
            - field: moviesMissing
              label: Movies missing
              format: number
            - field: healthWarnings
              label: Health warnings
              format: number
            - field: healthErrors
              label: Health errors
              format: number
            - field: downloadTimeLeft
              label: Time left
              format: duration
            - field: nextTitle
              label: Next appointment
              format: text
```

The block view of Homepage shows only the first four fields, the `list` view shows all of them. Use the address under which Homepage reaches arrhub (the container name in the same Docker network, or the host name); a request with a token needs no allowed host name. `Time left` stays empty while nothing downloads. Tested with Homepage v2.8.0.

## Reverse proxy

- Pass the `Host` header through unchanged and add the host name to `ARRHUB_HOSTS`, see [Host names](#host-names). arrhub answers 403 to changing requests (POST, PUT, DELETE) from other origins; for browsers that do not send `Sec-Fetch-Site` it compares `Origin` with `Host`. Traefik keeps the header by default; with nginx use `proxy_set_header Host $host;`.
- Set `X-Forwarded-Proto: https` when the proxy terminates TLS (Traefik does this by default). arrhub then marks the session cookie as `Secure`. Plain HTTP in the LAN also works, without the `Secure` flag.
- Serve arrhub at the root of its own host name (`https://arrhub.example.com/`). A sub path such as `/arrhub/` is not supported.
- Answers from the instances may take up to 15 minutes for the interactive search (Sonarr/Radarr `GET release`, Prowlarr `GET search`); all other requests are cut off after 120 seconds. Keep the proxy timeout for these paths at least 15 minutes, or without an answer timeout (the Traefik default).
- Set `ARRHUB_TRUSTED_PROXIES` to the address or network of the proxy (with Traefik in Docker: the subnet of the shared network). Only for requests from these addresses arrhub reads the client address from `X-Forwarded-For` (from right to left, skipping trusted proxies) or `X-Real-IP`. From all other addresses these headers are ignored, so a client cannot fake its address. Without the variable, every client behind the proxy has the proxy's address and shares one failure counter; the diagnostics page then lists the proxy's address as blocked. Trust only the proxy network: every container in it can set these headers.
- To check the setting, open the diagnostics page through the proxy: "Your address" must be the address of your device, "Connected from" is the proxy. If the request comes from a Docker network address (172.16.0.0/12) while `ARRHUB_TRUSTED_PROXIES` is empty, the page shows a hint. Without a reverse proxy (published port) this hint can be ignored.

## Host names

arrhub answers only to IP addresses, `localhost` and the names in `ARRHUB_HOSTS`. Opened under any other name (also through a reverse proxy, which passes its host name on), every page and API request answers 403 with the rejected name and the hint to add it to `ARRHUB_HOSTS`; the log and the diagnostics page (opened by IP address) list such names, up to 20 until the next restart. Set the variable to the name in your reverse proxy rule, for example `ARRHUB_HOSTS: arrhub.example.com`, and add the LAN name if you open arrhub by it (`tower.local`). Names are compared without port and case; a name does not cover its sub domains, and wildcards are not supported. `/healthz` and requests with an API token (`Authorization: Bearer`) are not checked, so health checks and scripts may use any name; a wrong token still answers 401.

The check protects against DNS rebinding: a web page on a foreign domain can let its name point to the LAN address of arrhub after loading, and the browser then treats arrhub as part of that page. With a check of the name, such requests carry the foreign name and are rejected.

## Failed logins and wrong tokens

- Failed logins and wrong API tokens have separate counters per client address (IPv6 per /64 network). After 5 failures within 15 minutes that address gets 429 with `Retry-After` for 60 seconds. Each further block of the same address lasts twice as long, up to 15 minutes; after 24 hours without a failure it starts again at 60 seconds. Other addresses are not affected.
- While an address is blocked for logins, even the correct password answers 429. Valid API tokens and existing sessions are never blocked.
- In addition, 50 failed logins within 15 minutes from all addresses together block all logins for 5 minutes, so that guessing from many addresses does not help. API tokens and sessions keep working.
- Each block writes a warning to the log with address, kind (`login` or `token`) and duration. The diagnostics page lists the currently blocked addresses. Blocks live in memory and end with a restart.
- arrhub tracks at most 10 000 addresses per kind and forgets addresses that are not blocked first, so a flood of addresses cannot fill the memory.

## Password reset

1. Set `ARRHUB_RESET_PASSWORD` to a random string, for example the output of `openssl rand -hex 8`, and restart the container. The log confirms that the login was deleted.
2. Open arrhub within 30 minutes and set it up again: with a new user name and password, or without login.
3. Remove the variable.

arrhub stores a SHA-256 hash of the value in `arrhub.json` and resets only when the value differs from the one of the last reset. A variable left in place therefore does not delete the password again on the next restart (for example after an update by Watchtower); the log and the diagnostics page show a warning until it is removed. To reset again later, use a new value. A fixed value like `1` works only once per `arrhub.json`, which is why a random string is better. `0` and `false` do nothing. Existing API tokens stay valid after a reset; revoke them in Settings if needed.

## Diagnostics

The page Diagnostics (`GET /api/diag`) asks every instance for its version. If an instance does not answer correctly, it shows the reason in plain words with a hint what to check, for example a host name that cannot be resolved, a refused connection, no answer in time, a TLS problem, a rejected API key, an unknown address (wrong URL base) or an answer without a version (wrong type). The technical cause is under "Details" and in the log. It also shows the client address arrhub determined for your request, the direct peer and the trusted proxies, see [Reverse proxy](#reverse-proxy). A `read` token gets only the arrhub version and the check of each instance; blocked addresses, client address, trusted proxies, the configuration path and the notices are left out. Requests through arrhub to an unreachable instance answer 502 with the same reason in `error` and the technical cause in `detail`.

## Health check

`GET /healthz` answers 200 without login. An `Authorization: Bearer` header is checked on every path, also here and on the web interface: a wrong token answers 401 (429 when blocked), so health checks should not send a token. The image runs `/arrhub healthcheck` as Docker health check, which calls `/healthz` on `127.0.0.1:$ARRHUB_PORT` and exits with 0 or 1.

## Security

- The browser only talks to arrhub. arrhub adds the API key when it forwards a request to an instance and removes cookies, `Authorization` and API keys sent by the browser.
- arrhub replaces secrets in the answers of the instances with `(hidden)`:
  - the stored API keys of all instances and key values (`apiKey`, `api_key`, `nzb_key` …) in the host settings and `initialize.json` of Sonarr and Radarr and in every answer of Prowlarr and SABnzbd, also the NZB key on the SABnzbd settings pages;
  - in the answers to connection tests, actions and failed saves of Sonarr, Radarr and Prowlarr, secret URL parameters and user info, because the apps write stored keys into their error messages;
  - in download URLs, which carry the keys of Prowlarr and of your indexers: parameters whose name contains `key`, `pass`, `token`, `secret` or `auth`, the Newznab `r`, a key as path segment after `/api/`, long key-like path segments such as tracker passkeys (16 or more hex digits, or 32 or more letters and digits), the tracker URLs (`tr`) of magnet links and user info, in `history` and `release` (interactive search) of Sonarr and Radarr, `history` and `release` of Prowlarr and `mode=history` and `mode=queue` of SABnzbd, and in the Activity pages of arrhub. The rest of the URL stays. A release grabbed with a hidden `guid` within 30 minutes of the search reaches the app with the original one.
  Images, audio and video pass unchanged. Answers that arrhub changes are read up to 10 MB. SABnzbd answers also hide the notification tokens (Prowl, Pushover, Pushbullet, Apprise), the e-mail password, the SOCKS5 proxy URL and RSS feed URLs that carry a key (JSON, XML and the settings pages); a save that still holds `(hidden)` gets the stored value put back by arrhub (400 when it is not known any more). Not hidden yet for a session (read tokens get none of them): secrets of indexers in the `guid` and `infoUrl` of Prowlarr search results, the `additionalParameters` of Prowlarr indexers (kept so that saving them works) and the first characters of the keys in the full SABnzbd log (`mode=showlog`). Not recognised for anyone: URL-encoded secrets inside another URL (`%3Fapikey%3D`), parameter names with `-` or `.` (`api-key`) and passkeys in the path that are shorter than the limits above.
- arrhub blocks the usual ways to change an API key, because a new key would lock arrhub out: the command `ResetApiKey` of Sonarr, Radarr and Prowlarr and the SABnzbd calls `set_apikey` and `set_nzbkey` and every SABnzbd request with `keyword=api_key` or `keyword=nzb_key` answer 403. Command names may only contain the letters A-Z, digits, spaces, `-` and `_` (otherwise 400), because the apps read look-alike characters such as `Ⓚ` as `K`. Change the key in the app, then enter it in arrhub. SABnzbd settings that could lock arrhub out (host, port, HTTPS, user name, password, API and NZB key, URL base, host whitelist, local ranges, exposure) cannot be set through `set_config`, `set_config_default` or the forms `saveGeneral` and `saveSpecial` (403), and a SABnzbd config backup cannot be restored. SABnzbd requests in another character set than UTF-8 and multipart parts that are not plain form fields answer 400, because SABnzbd reads them differently from arrhub. Not blocked yet: restoring a backup of Sonarr, Radarr or Prowlarr through arrhub, which replaces the key as well, and Seerr.
- Backups of Sonarr, Radarr and Prowlarr can be downloaded through arrhub with a session or a `full` token. The ZIP contains the API key of the app and is passed on unchanged. Read tokens cannot download backups.
- Logs: Sonarr, Radarr and Prowlarr replace keys in their logs themselves (`apikey=(removed)`, checked at the default log level). Read tokens cannot read logs, except the SABnzbd warnings (`mode=warnings`). For SABnzbd arrhub shows only the warnings, its full log contains the first characters of the keys.
- In the host settings of Sonarr, Radarr and Prowlarr (`config/host`) arrhub shows the API key, `password`, `proxyPassword`, `sslCertPassword` and `oidcClientSecret` as `(hidden)`. Saving them through arrhub cannot change port, bind address, SSL, authentication, user name, password, API key, URL base, trusted networks, allowed hosts, update script or OIDC settings: arrhub reads the current settings first and answers 403 when one of these fields differs (secrets only accept `(hidden)` or `********`), because a wrong value could lock arrhub out of the instance. Change them in the app itself. A `proxyPassword` sent as `(hidden)` keeps the stored one.
- arrhub removes `Set-Cookie` and the CORS headers (`Access-Control-*`) from the answers of the instances. Sonarr, Radarr, Prowlarr and SABnzbd allow every origin (`Access-Control-Allow-Origin: *`); without this, any web page opened in a browser that can reach arrhub could read the answers through arrhub in login mode `none`, including the API keys in the settings of the instances.
- `/config/arrhub.json` contains the API keys of the instances added in the web interface, the password hash (PBKDF2-SHA256) and the SHA-256 hashes of the API tokens. It is written with permissions 0600. Protect the config folder and its backups accordingly.
- Requests to the instances (`/api/i/...`) without an API token need the header `X-Arrhub: 1` for every method, also `GET`, and are rejected with 403 when the browser marks them as not coming from arrhub's own pages (`Sec-Fetch-Site` other than `same-origin`, which includes links opened from other apps and the address bar). SABnzbd runs actions by `GET` (`mode=pause`, `mode=queue&name=delete`); without this check, any web page or a link in a message could trigger them with your session, or without one in login mode `none`. The only exception are images of the web interface below `MediaCover/` and `MediaCoverProxy/` (posters of search results, fetched by the app itself) of Sonarr and Radarr: `GET` or `HEAD` with `Sec-Fetch-Site: same-origin` and `Sec-Fetch-Dest: image`. Browsers send these headers only over HTTPS and to `localhost`; over plain HTTP in the LAN arrhub accepts such an image request when its `Referer` is a page of arrhub itself (same host and port). Scripts use an API token, or send `X-Arrhub: 1` in login mode `none`.
- Login modes: `local` (default) with user name and password, or `none` (Settings). With `none`, everyone who can reach arrhub controls all instances. Use it only behind another authentication layer.
- Sessions live in memory for 30 days of inactivity and end with a restart or log out. Failed logins and wrong tokens are limited per address, see [Failed logins and wrong tokens](#failed-logins-and-wrong-tokens).
- Do not expose arrhub to the internet without TLS and login.
- The image is based on distroless `static`, runs as non-root (UID 65532 or `PUID:PGID`) and contains no shell. arrhub makes no requests except to your instances: no telemetry, no external fonts or scripts.

## Versions and updates

Images are built by GitHub Actions from version tags and published as `ghcr.io/majorpain007/arrhub` with the tags `0.x.y`, `0.x` and `latest`, for `linux/amd64`. The version follows [SemVer](https://semver.org); while it starts with `0.`, a new minor version may change settings or the API. The version is shown on the diagnostics page and in the log.

## Building from source

Requirements: Node.js 22.18 or newer, Go 1.27.4 or newer.

```bash
cd web && npm ci && npm run build && cd ..
go build -trimpath -ldflags "-X main.version=0.1.0" -o arrhub .
ARRHUB_CONFIG_DIR=./data ./arrhub
```

The web interface is built first because the Go binary embeds `web/dist/ui`. Without it, Go still builds, but `/` answers 503 and the log shows a warning. Without `-ldflags` the version is `dev`.

Tests:

```bash
cd web && npm run check && cd ..
go test -race ./...
```

`testenv/` contains a compose file with real Sonarr, Radarr, Prowlarr and SABnzbd containers for testing, see `testenv/README.md`.
