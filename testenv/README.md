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
| sabspare | – | `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` |
| newznab | – (`http://newznab:8000` inside the network) | `99999999999999999999999999999999` |
| arrhub | 9797 | – |
| pocketid | 1411 | `88888888888888888888888888888888` (static API key) |
| arrhub-oidc | 9798 | – |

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

## Newznab mock

`newznab` is a small indexer in `testenv/newznab` (Go, standard library) with fixed answers and no internet access. It answers `/api` with `t=caps`, `t=search`, `t=tvsearch`, `t=movie` (four fixed releases, two shows and two movies, filtered by the words of `q`) and `t=get&id=…` (an NZB). A wrong `apikey` gets the Newznab error 100.

```bash
go test -tags integration -count=1 -run MockIndexer ./testenv/
```

The test adds it to Prowlarr as the indexer `arrhub-test-newznab` (Generic Newznab), tests it, searches, follows the download link and grabs a release. Prowlarr sends Usenet releases only as links, so a blackhole client cannot take them. Without an enabled Usenet client the test adds the client `arrhub-test-sabnzbd` for `sabnzbd` with priority Paused and waits until SABnzbd has fetched the NZB from the mock. Afterwards it removes the indexer, the client and the SABnzbd jobs of the mock, and does the same first with leftovers of an aborted run. Other tests get the indexer from `mockIndexer(t)` and the client from `prowlarrClient(t)`.

`go test -tags integration -count=1 -run TestProwlarr ./testenv/` checks the Prowlarr history, an app connection to `sonarr` with sync level Disabled and the sync command, and the system pages. It creates a backup, restores it and restarts Prowlarr.

## OIDC with Pocket ID

`pocketid` is Pocket ID, pinned by digest. `arrhub-oidc` is a second arrhub for the OIDC sign-in. It runs in the host network of the VM, so it reaches Pocket ID under the same address as the test: `http://localhost:1411`.

```bash
docker compose -f testenv/compose.yml up -d --build pocketid arrhub-oidc
go test -tags integration -count=1 -run OIDC ./testenv/
```

The test creates the Pocket ID user `arrhub-oidc-test` and recreates the client `arrhub-oidc-test` with the static API key. It signs the user in with a one-time access token instead of a passkey. On a fresh `arrhub-oidc` volume it finishes the setup with OIDC and the emergency login `admin` / `arrhub-testenv`, otherwise it logs in locally and stores the new client. Then it walks through the redirect to Pocket ID, the consent, the callback, the session and the logout. A second test stops `pocketid` with `limactl shell arrhubtest docker stop`, expects the error page and the emergency login, and starts it again. A third test restricts the client to a new group `arrhub-oidc-test` without the user, expects the error page of Pocket ID with `oidc_access_denied` and no session in arrhub, then removes the group and the restriction. This needs the VM `arrhubtest` and the compose project name `arrhubtest`, because the test stops the container `arrhubtest-pocketid-1`.

`sabspare` is a second SABnzbd that keeps nothing. The tests register it in arrhub for a moment to clear warnings and to restart it, so the other one is left alone.

SABnzbd accepts the host names `sabnzbd` and `localhost` and IP addresses. Seerr needs a Plex or Jellyfin login and is not part of this environment.

With Lima, run the compose commands through `limactl shell <vm> docker compose …`. Lima forwards the ports to `127.0.0.1` on the host.
