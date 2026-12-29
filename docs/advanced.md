# Advanced topics

## API tokens

Scripts, Home Assistant, n8n and similar tools use the same API as the web interface, with a token instead of a login:

```sh
curl -H "Authorization: Bearer ah_..." https://arrhub.example.com/api/i/sonarr/api/v3/queue
```

- Create and revoke tokens under Settings → API tokens, or with `GET`/`POST /api/tokens` and `DELETE /api/tokens/<id>`. The token is shown once, arrhub stores only its SHA-256 hash.
- `full`: everything a logged-in user may do, except managing logins and tokens.
- `read`: only `GET` and `HEAD` on arrhub's own endpoints and a fixed list of instance endpoints (queue, history, calendar, wanted, library, status, health, disk space, posters). Answers to read tokens have secrets in URLs replaced by `(hidden)`. Read tokens cannot read logs (except SABnzbd warnings) or download backups.
- A wrong token answers 401 on every path, also `/healthz`, so do not add a token to health checks. Wrong tokens are limited per address, a valid token is never blocked.
- The page API in the web interface lists all endpoints with curl examples. The OpenAPI 3.1 description is at `GET /api/openapi.json`.

## Homepage widget

[Homepage](https://gethomepage.dev) shows arrhub with its `customapi` widget. `GET /api/widget` returns one flat JSON object: `downloadsActive`, `downloadsTotal`, `downloadSpeed` (bytes/s), `downloadTimeLeft` (s), `series`, `episodes`, `episodesMissing`, `movies`, `moviesMissing`, `healthWarnings`, `healthErrors`, `instancesOnline`, `instancesTotal`, `nextTitle`, `nextDate`. Use a `read` token and poll once a minute:

```yaml
- Media:
    - arrhub:
        icon: mdi-television-play
        href: https://arrhub.example.com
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
```

The block view shows the first four fields, `display: list` shows all of them.

## Reverse proxy

Any reverse proxy works. arrhub needs:

- `ARRHUB_HOSTS` with the domain, e.g. `arrhub.example.com`. The proxy must pass the `Host` header unchanged. arrhub does not read `X-Forwarded-Host`.
- `ARRHUB_TRUSTED_PROXIES` with the network or address of the proxy. Only from these addresses arrhub reads the client address from `X-Forwarded-For` or `X-Real-IP`, so failed logins are counted per device and the log shows the real client. Without it, all clients share the proxy's address and its failure counter.
- `X-Forwarded-Proto: https` when the proxy terminates TLS, so the session cookie is marked `Secure`.
- The root of its own host name. Sub paths such as `/arrhub/` are not supported.
- A response timeout of at least 15 minutes, because the interactive search can take that long.

arrhub uses no WebSockets. Check the setup on the diagnostics page through the proxy: "Your address" must be your device, "Connected from" the proxy.

Traefik (labels on the arrhub service, sets all headers itself and has no response timeout by default):

```yaml
    labels:
      traefik.enable: "true"
      traefik.http.routers.arrhub.rule: Host(`arrhub.example.com`)
      traefik.http.routers.arrhub.entrypoints: websecure
      traefik.http.routers.arrhub.tls: "true"
      traefik.http.services.arrhub.loadbalancer.server.port: "9797"
```

Caddy (Caddyfile, sets all headers itself and has no response timeout by default):

```
arrhub.example.com {
	reverse_proxy arrhub:9797
}
```

Nginx Proxy Manager: a Proxy Host for `arrhub.example.com` to `http`, `arrhub`, `9797`, with an SSL certificate. It sets the headers itself. "Websockets Support" is not needed. Under Advanced add `proxy_read_timeout 900s;`, otherwise nginx ends the interactive search after 60 seconds.

## Host names

arrhub answers only to IP addresses, `localhost` and the names in `ARRHUB_HOSTS`. Other names get 403 with a hint. This protects against DNS rebinding. Names are compared without port and case. Sub domains and wildcards are not covered. `/healthz` and requests with a token are not checked. Rejected names are listed in the log and on the diagnostics page.

## Failed logins and wrong tokens

- Wrong passwords, codes and passkeys count together.
- Separate counters per client address (IPv6 per /64). 5 failures within 15 minutes block the address for 60 seconds (429), doubling up to 15 minutes.
- 50 failed logins from all addresses within 15 minutes block all logins for 5 minutes. Tokens and sessions keep working.
- Blocks are logged, listed on the diagnostics page and end with a restart.

## Password reset

1. Set `ARRHUB_RESET_PASSWORD` to a random string (`openssl rand -hex 8`) and restart. This also removes the authenticator app and all passkeys. The log confirms the reset.
2. Open arrhub within 30 minutes and set it up again.
3. Remove the variable.

The same value resets only once, so a forgotten variable does no harm. The log warns until it is removed. API tokens stay valid.

## Diagnostics

The diagnostics page (`GET /api/diag`) asks every instance for its version and explains failures in plain words (name not resolved, connection refused, timeout, TLS, wrong API key, wrong URL base or type), with the technical cause under "Details". It also shows your client address, the peer, trusted proxies and blocked addresses. A `read` token gets only the version checks.

Below that, "Browser errors" lists what went wrong in the web interface on your devices: a part of a page that failed, uncaught errors, requests without answer or with a server error, and tabs that probably crashed (noticed at the next start, only if the tab was visible and not closed or reloaded). Identical errors are merged with a count. arrhub keeps the newest 200 in `/config/clientlog.json`, written only when an error arrives, and logs each one as a warning. Keys, tokens, passwords and secrets in URLs are hidden before storing. "Copy report" puts a plain text report for a GitHub issue on the clipboard, with addresses hidden as well. Reading and clearing need a login or a `full` token (`/api/diagnostics/clientlog`).

## Health check

`GET /healthz` answers 200 without login. The image runs `/arrhub healthcheck` as Docker health check.

## Security details

- The browser talks only to arrhub, with one exception: posters of movies in Radarr's collections and discover load from `https://image.tmdb.org`, as in Radarr, so TMDb sees the address of the browser. arrhub adds the API key when it forwards a request and removes cookies, `Authorization` and keys sent by the browser.
- arrhub replaces secrets in instance answers with `(hidden)`: the API keys of all instances, key fields in the host settings, secrets in download URLs (parameters named like `key`, `pass`, `token`, `secret`, `auth`, the Newznab `r`, keys and passkeys in the path, tracker URLs of magnet links, user info) in history, release and queue answers, and SABnzbd notification tokens, passwords and feed URLs. Images pass unchanged.
- Not hidden yet: indexer secrets in Prowlarr search results and indexer `additionalParameters` (for a session), the first characters of keys in the full SABnzbd log, URL-encoded secrets inside another URL and parameter names with `-` or `.`.
- The host, port, login, certificates and URL base of an app can lock arrhub out, so arrhub changes them only after a warning (API: header `X-Arrhub-Confirm: risky`, otherwise 403). API keys are renewed with `POST /api/instances/{id}/resetkey`, never through the proxy. Restoring a SABnzbd config backup is blocked, restoring Sonarr, Radarr or Prowlarr backups is not.
- Backup ZIPs of Sonarr, Radarr and Prowlarr contain their API key and are passed on unchanged (session or `full` token only).
- Requests to instances without a token need the header `X-Arrhub: 1` and must come from arrhub's own pages, so other web pages and links cannot trigger actions. CORS headers and `Set-Cookie` of the instances are removed.
- `/config/arrhub.json` (mode 0600) holds the API keys of instances added in the web interface, the password hash (PBKDF2-SHA256), the key of the authenticator app, the public keys of passkeys and token hashes. Protect it and its backups.
- Sessions live in memory for 30 days of inactivity. No telemetry, no external fonts or scripts.

## Building from source

Requirements: Node.js 22.18 or newer, Go 1.27.4 or newer.

```bash
cd web && npm ci && npm run build && cd ..
go build -trimpath -ldflags "-X main.version=0.1.0" -o arrhub .
ARRHUB_CONFIG_DIR=./data ./arrhub
```

The Go binary embeds `web/dist/ui`, so build the web interface first. Tests: `cd web && npm run check`, then `go test -race ./...`. `testenv/` has a compose file with real instances for integration tests, see `testenv/README.md`.
