# Configuration

All settings are environment variables. Instances can also be added in the web interface (Settings). arrhub refuses to start if a variable is invalid and names the variable and the allowed values.

## arrhub

| Variable | Default | Meaning |
|---|---|---|
| `ARRHUB_PORT` | `9797` | HTTP port inside the container |
| `ARRHUB_CONFIG_DIR` | `/config` | Folder for `arrhub.json` |
| `ARRHUB_LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `TZ` | `UTC` | Time zone of the times in the log, e.g. `Europe/Berlin` |
| `ARRHUB_AUTH_MODE` | – | `local` (login), `oidc` (sign-in with an OIDC provider, see [OIDC](#oidc)) or `none` (no login). Wins over the choice in the web interface. Without it, the first-run setup asks |
| `ARRHUB_PUBLIC_URL` | – | Address you open arrhub with, e.g. `https://arrhub.example.com`, without path. arrhub builds the OIDC redirect URL from it, [passkeys](#two-factor-login) need it with `https`, and its host name counts as in `ARRHUB_HOSTS` |
| `ARRHUB_OIDC_ISSUER`, `ARRHUB_OIDC_CLIENT_ID`, `ARRHUB_OIDC_CLIENT_SECRET` | – | OIDC provider, set all three or none. They lock the fields in Settings, see [OIDC](#oidc) |
| `ARRHUB_RESET_PASSWORD` | – | A new value deletes the login on the next start, see [Password reset](advanced.md#password-reset) |
| `ARRHUB_HOSTS` | – | Comma-separated host names under which arrhub is opened, without scheme and port, e.g. `arrhub.example.com,nas.local`. IP addresses and `localhost` always work, see [Host names](advanced.md#host-names) |
| `ARRHUB_TRUSTED_PROXIES` | – | Comma-separated IP addresses or CIDR networks of reverse proxies whose `X-Forwarded-For` and `X-Real-IP` arrhub trusts, e.g. `172.18.0.0/16`, see [Reverse proxy](advanced.md#reverse-proxy) |

## Two-factor login

Settings → Login → Two-factor login adds a second step after the password. It is optional and protects the local login, also as emergency access with OIDC. Sign-ins through an OIDC provider and API tokens do not use it.

- **Authenticator app**: scan the QR code with any app for time-based codes (TOTP) and confirm with a code. Each code works once.
- **Passkeys**: fingerprint, face or a security key. They need `ARRHUB_PUBLIC_URL` with an `https` address and work only when you open arrhub at that address. If the address changes, add the passkeys again.

Set up two ways. There are no recovery codes. Without any factor left, only a [password reset](advanced.md#password-reset) on the server helps.

Changing the factors needs a login within the last 10 minutes and ends all other sessions.

## OIDC

arrhub can hand the sign-in to an OIDC provider such as Pocket ID, Authentik or Keycloak. Opening arrhub then leads straight to the provider. arrhub only signs you in. Everyone the provider lets through for the arrhub client has full access, so limit access at the provider.

The local login stays as emergency access. Open `/#/login/local` and sign in with user name and password when the provider is down. arrhub needs this password before it switches to OIDC.

Setup with Pocket ID:

1. Open Settings → Login in arrhub and copy the redirect URL. It looks like `https://arrhub.example.com/api/auth/oidc/callback`. Set `ARRHUB_PUBLIC_URL` if arrhub runs behind a reverse proxy, so the URL uses the public address.
2. In Pocket ID open the clients in the administration and add a client. Enter a name like `arrhub` and the redirect URL as callback URL. Save the client and note its client ID and client secret.
3. Under "Allowed groups" of the client (older versions: "Allowed user groups"), choose a group with only the people who should use arrhub. Without a group every Pocket ID user can sign in.
4. In arrhub enter the issuer (the address of Pocket ID, e.g. `https://id.example.com`), the client ID and the client secret. Click "Test configuration", then "Save OIDC settings".
5. Choose OIDC under "Sign in with". arrhub tests the provider again before it switches.

The same with environment variables:

```yaml
environment:
  ARRHUB_AUTH_MODE: oidc
  ARRHUB_PUBLIC_URL: https://arrhub.example.com
  ARRHUB_OIDC_ISSUER: https://id.example.com
  ARRHUB_OIDC_CLIENT_ID: ${OIDC_CLIENT_ID}
  ARRHUB_OIDC_CLIENT_SECRET: ${OIDC_CLIENT_SECRET}
```

Notes:

- The issuer must use HTTPS. Plain HTTP works only for `localhost` and IP addresses.
- The first-run setup offers "Sign in with OIDC" too. It shows the redirect URL of the address you opened arrhub with. Open arrhub under its public address for the setup.
- "Log out" ends the session in arrhub only. The session at the provider stays open.
- Switching away from OIDC ends all OIDC sessions.
- Changes through arrhub are logged with `user`: the OIDC user name, `local` for the local login, `token:<name>` for API tokens and `anonymous` without login.
- If the sign-in fails, arrhub shows why and offers "Try again" and the emergency login. The log line `OIDC login failed` names the reason.
- `ARRHUB_PUBLIC_URL` is not an instance variable, so the instance ID `public` cannot be set by environment variables.

## Instances

| Variable | Default | Meaning |
|---|---|---|
| `ARRHUB_<ID>_TYPE` | – | `sonarr`, `radarr`, `sabnzbd` or `prowlarr` |
| `ARRHUB_<ID>_URL` | – | Base URL, e.g. `http://sonarr:8989` or `http://host:8989/sonarr` |
| `ARRHUB_<ID>_APIKEY` | – | API key of the instance |
| `ARRHUB_<ID>_NAME` | ID | Display name |
| `ARRHUB_<ID>_SHORT` | from the name | Short label in the app bar, up to 3 letters or digits |
| `ARRHUB_<ID>_CALENDAR` | `true` | `false` hides the instance in the mixed calendar and in the calendar of the overview |
| `ARRHUB_<ID>_DASHBOARD` | `true` | `false` hides the instance on the overview, its own pages stay |

`<ID>` becomes the instance ID in lower case: `ARRHUB_SONARR_4K_TYPE` defines `sonarr_4k`. IDs may contain `a-z`, `0-9`, `_` and `-`, up to 32 characters.

Instances defined by variables are locked in the web interface. Instances added in the web interface are stored in `/config/arrhub.json`. If both define the same ID, the variables win and the diagnostics page shows a notice.

## Compose file

These are used by [`compose.example.yml`](../compose.example.yml) and set in `.env`:

| Variable | Default | Meaning |
|---|---|---|
| `PUID`, `PGID` | `1000` | User and group that run arrhub. The config folder must belong to them. Unraid: `99` and `100` |
| `TZ` | `Etc/UTC` | Time zone, e.g. `Europe/Berlin` |
| `ARRHUB_CONFIG` | `./config` | Host folder for `/config`. Unraid: `/mnt/user/appdata/arrhub` |
| `ARRHUB_DOMAIN` | – | Optional, behind a reverse proxy: host name for `ARRHUB_HOSTS` |
| `PROXY_SUBNET` | – | Optional, behind a reverse proxy: subnet of the proxy network, used as `ARRHUB_TRUSTED_PROXIES`. Show it with `docker network inspect proxy --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}'` |
| `SONARR_APIKEY`, `RADARR_APIKEY`, `SABNZBD_APIKEY`, `PROWLARR_APIKEY` | – | API keys of the example instances |

The example publishes port 9797 and joins an external Docker network `proxy` in which the instances are reachable by container name. Adjust the network to your setup. `ARRHUB_HOSTS` and `ARRHUB_TRUSTED_PROXIES` are commented out. Behind a reverse proxy remove the `#` there and in `.env`, see [Reverse proxy](advanced.md#reverse-proxy).

The container needs no capabilities and runs with a read-only root filesystem. It writes only to `/config`: `arrhub.json` when settings change, `texts.json` with the interface texts of the apps when these change, and a short check file on start.
