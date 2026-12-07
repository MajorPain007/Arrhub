# Configuration

All settings are environment variables. Instances can also be added in the web interface (Settings). arrhub refuses to start if a variable is invalid and names the variable and the allowed values.

## arrhub

| Variable | Default | Meaning |
|---|---|---|
| `ARRHUB_PORT` | `9797` | HTTP port inside the container |
| `ARRHUB_CONFIG_DIR` | `/config` | Folder for `arrhub.json` |
| `ARRHUB_LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `TZ` | `UTC` | Time zone of the times in the log, e.g. `Europe/Berlin` |
| `ARRHUB_AUTH_MODE` | – | `local` (login) or `none` (no login). Wins over the choice in the web interface; without it, the first-run setup asks |
| `ARRHUB_RESET_PASSWORD` | – | A new value deletes the login on the next start, see [Password reset](advanced.md#password-reset) |
| `ARRHUB_HOSTS` | – | Comma-separated host names under which arrhub is opened, without scheme and port, e.g. `arrhub.example.com,nas.local`. IP addresses and `localhost` always work, see [Host names](advanced.md#host-names) |
| `ARRHUB_TRUSTED_PROXIES` | – | Comma-separated IP addresses or CIDR networks of reverse proxies whose `X-Forwarded-For` and `X-Real-IP` arrhub trusts, e.g. `172.18.0.0/16`, see [Reverse proxy](advanced.md#reverse-proxy) |

## Instances

| Variable | Default | Meaning |
|---|---|---|
| `ARRHUB_<ID>_TYPE` | – | `sonarr`, `radarr`, `sabnzbd`, `prowlarr` or `seerr` |
| `ARRHUB_<ID>_URL` | – | Base URL, e.g. `http://sonarr:8989` or `http://host:8989/sonarr` |
| `ARRHUB_<ID>_APIKEY` | – | API key of the instance |
| `ARRHUB_<ID>_NAME` | ID | Display name |
| `ARRHUB_<ID>_SHORT` | from the name | Short label in the app bar, up to 3 letters or digits |
| `ARRHUB_<ID>_CALENDAR` | `true` | `false` hides the instance in the mixed calendar and in Coming up |
| `ARRHUB_<ID>_DASHBOARD` | `true` | `false` hides the instance on the dashboard; its own pages stay |

`<ID>` becomes the instance ID in lower case: `ARRHUB_SONARR_4K_TYPE` defines `sonarr_4k`. IDs may contain `a-z`, `0-9`, `_` and `-`, up to 32 characters.

Instances defined by variables are locked in the web interface. Instances added in the web interface are stored in `/config/arrhub.json`. If both define the same ID, the variables win and the diagnostics page shows a notice.

## Compose file

These are used by [`compose.example.yml`](../compose.example.yml) and set in `.env`:

| Variable | Default | Meaning |
|---|---|---|
| `PUID`, `PGID` | `1000` | User and group that run arrhub. The config folder must belong to them. Unraid: `99` and `100` |
| `TZ` | `Etc/UTC` | Time zone, e.g. `Europe/Berlin` |
| `ARRHUB_CONFIG` | `./config` | Host folder for `/config`. Unraid: `/mnt/user/appdata/arrhub` |
| `ARRHUB_DOMAIN` | – | Optional, Traefik: host name in the Traefik rule and in `ARRHUB_HOSTS` |
| `PROXY_SUBNET` | – | Optional, Traefik: subnet of the proxy network, used as `ARRHUB_TRUSTED_PROXIES`. Show it with `docker network inspect proxy --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}'` |
| `SONARR_APIKEY`, `RADARR_APIKEY`, `SABNZBD_APIKEY`, `PROWLARR_APIKEY` | – | API keys of the example instances |

The example publishes port 9797 and joins an external Docker network `proxy` in which the instances are reachable by container name; adjust the network to your setup. The Traefik part (labels, `ARRHUB_HOSTS`, `ARRHUB_TRUSTED_PROXIES`) is commented out. To use it, remove the `#` there and in `.env`, check the entrypoint `websecure`, and drop `ports` if arrhub should only be reachable through Traefik.

The container needs no capabilities and runs with a read-only root filesystem. It writes only to `/config`: `arrhub.json` when settings change, and a short check file on start.
