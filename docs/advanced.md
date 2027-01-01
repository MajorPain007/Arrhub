# Advanced topics

## Reverse proxy

Any reverse proxy works. arrhub needs:

- `ARRHUB_HOSTS` with the domain, e.g. `arrhub.example.com`. The proxy must pass the `Host` header unchanged. arrhub does not read `X-Forwarded-Host`.
- `ARRHUB_TRUSTED_PROXIES` with the network or address of the proxy. Only from these addresses arrhub reads the client address from `X-Forwarded-For` or `X-Real-IP`, so failed logins are counted per device and the log shows the real client. Without it, all clients share the proxy's address and its failure counter.
- `X-Forwarded-Proto: https` when the proxy terminates TLS, so the session cookie is marked `Secure`.
- The root of its own host name. Sub paths such as `/arrhub/` are not supported.
- A response timeout of at least 15 minutes, because the interactive search of the apps can take that long.
- WebSocket support, so the apps update their pages live.

If the proxy sets its own `Content-Security-Policy` or `X-Frame-Options` header, it must allow arrhub to show its own pages in frames (`frame-ancestors 'self'` or `SAMEORIGIN`).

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

Nginx Proxy Manager: a Proxy Host for `arrhub.example.com` to `http`, `arrhub`, `9797`, with an SSL certificate. It sets the headers itself. Switch on "Websockets Support". Under Advanced add `proxy_read_timeout 900s;`, otherwise nginx ends the interactive search after 60 seconds.

## Host names

arrhub answers only to IP addresses, `localhost` and the names in `ARRHUB_HOSTS`. Other names get 403 with a hint. This protects against DNS rebinding. Names are compared without port and case. Sub domains and wildcards are not covered. `/healthz` is not checked. Rejected names are listed in the log.

## Failed logins

- Wrong passwords, codes and passkeys count together.
- Separate counters per client address (IPv6 per /64). 5 failures within 15 minutes block the address for 60 seconds (429), doubling up to 15 minutes.
- 50 failed logins from all addresses within 15 minutes block all logins for 5 minutes. Sessions keep working.
- Blocks are logged and end with a restart.

## Password reset

1. Set `ARRHUB_RESET_PASSWORD` to a random string (`openssl rand -hex 8`) and restart. This also removes the authenticator app and all passkeys. The log confirms the reset.
2. Open arrhub within 30 minutes and set it up again.
3. Remove the variable.

The same value resets only once, so a forgotten variable does no harm. The log warns until it is removed.

## Troubleshooting

- The dot of an app in the bar is red or orange: its tooltip names the reason, for example a wrong API key, a refused connection or the number of health warnings. "Save and test" in Settings shows the same.
- The log names every failed check as `instance check failed` and every change made in an app as `app request` with user and instance. `ARRHUB_LOG_LEVEL=debug` logs all requests.
- Behind a proxy, `user` and the address in the log must be your own. If all logins come from the address of the proxy, set `ARRHUB_TRUSTED_PROXIES`.

## Health check

`GET /healthz` answers 200 without login. The image runs `/arrhub healthcheck` as Docker health check.

## Security details

- The browser talks only to arrhub. Pictures are the exception: posters in searches and lists come from the internet, as in the original interfaces. Other connections of the apps to the internet are blocked in the browser.
- arrhub adds the API key when it forwards a request and removes cookies, `Authorization` and keys sent by the browser. If an app has its own login page, sign in there once with "Remember Me".
- arrhub protects access to the apps, it does not limit what a signed-in user may do. The settings of the apps show their API keys and passwords as usual, and backups contain them.
- The apps are only shown inside arrhub: requests must come from arrhub's own pages, so other web pages and links cannot trigger actions.
- All apps run under the address of arrhub and share its origin in the browser. Connect only apps you trust.
- Links for calendar programs (iCal) and the APIs of the apps are not offered through arrhub. Use the address of the app for those.
- `/config/arrhub.json` (mode 0600) holds the API keys of instances added in the web interface, the password hash (PBKDF2-SHA256), the key of the authenticator app and the public keys of passkeys. Protect it and its backups.
- Sessions live in memory for 30 days of inactivity. No telemetry, no external fonts or scripts.

## Building from source

Requirements: Node.js 22.18 or newer, Go 1.27.4 or newer.

```bash
cd web && npm ci && npm run build && cd ..
go build -trimpath -ldflags "-X main.version=0.1.0" -o arrhub .
ARRHUB_CONFIG_DIR=./data ./arrhub
```

The Go binary embeds `web/dist/ui`, so build the web interface first. Tests: `cd web && npm run check`, then `go test -race ./...`. `testenv/` has a compose file with real instances for integration tests, see `testenv/README.md`.
