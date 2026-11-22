# Test environment

Real instances with fixed test API keys, plus arrhub built from this repository. All ports are bound to `127.0.0.1` only.

```bash
docker compose -f testenv/compose.yml up -d --build
docker compose -f testenv/compose.yml down -v
```

| Service | Port | API key |
|---|---|---|
| sonarr | 8989 | `11111111111111111111111111111111` |
| sonarr2 | 8990 | `22222222222222222222222222222222` |
| radarr | 7878 | `33333333333333333333333333333333` |
| prowlarr | 9696 | `44444444444444444444444444444444` |
| sabnzbd | 8080 | `55555555555555555555555555555555` |
| arrhub | 9797 | – |

The Servarr apps take their key from `<APP>__AUTH__APIKEY`. SABnzbd gets a prepared `sabnzbd.ini` with the key before its first start; an existing `sabnzbd.ini` in the volume is kept. Keep the keys quoted in YAML, otherwise they become numbers.

arrhub in this environment knows all instances by their container names and logs at `debug`. On a fresh volume it shows the setup for 30 minutes after its start; the integration test uses that to create the test login.

## Integration test

With the environment running:

```bash
go test -tags integration -count=1 ./testenv/
```

It compares answers through arrhub with direct answers of each instance, checks that query parameters survive and that keys sent by the browser are ignored, reads `/api/diag`, adds a short-lived instance at an unreachable address to see a 502 within 5 seconds, and sends wrong API tokens with changing `X-Forwarded-For` headers to see that they are blocked for this address while a valid token and the session keep working. On a fresh arrhub volume it creates the test login `admin` / `arrhub-testenv` in the setup, otherwise it logs in with it. The setup is only open for 30 minutes after arrhub starts; if the test says the time is over, restart arrhub (`docker compose -f testenv/compose.yml restart arrhub`) and run it again.

If the volume holds another login, or no login after the setup chose "Without login", recreate arrhub and run the test once to restore the test login:

```bash
docker compose -f testenv/compose.yml rm -sf arrhub
docker volume rm arrhubtest_arrhub
docker compose -f testenv/compose.yml up -d arrhub
```

To run arrhub outside Docker against these instances:

```bash
ARRHUB_CONFIG_DIR=$(mktemp -d) \
ARRHUB_SONARR_TYPE=sonarr ARRHUB_SONARR_URL=http://127.0.0.1:8989 ARRHUB_SONARR_APIKEY=11111111111111111111111111111111 \
ARRHUB_SABNZBD_TYPE=sabnzbd ARRHUB_SABNZBD_URL=http://127.0.0.1:8080 ARRHUB_SABNZBD_APIKEY=55555555555555555555555555555555 \
go run .
```

SABnzbd accepts the host names `sabnzbd` and `localhost` and IP addresses. Seerr needs a Plex or Jellyfin login and is not part of this environment.

With Lima, run the compose commands through `limactl shell <vm> docker compose …`. Lima forwards the ports to `127.0.0.1` on the host.
