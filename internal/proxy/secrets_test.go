package proxy_test

import (
	"compress/gzip"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

const leakyAnswer = `[{"propertyName":"Host","errorMessage":"Unable to connect","detailedDescription":"[GET] at [http://sabnzbd:8080/api?mode=version&apikey=` + sabKey + `&output=json]"},` +
	`{"propertyName":"","errorMessage":"failed: http://feed.example/rss?passkey=storedpasskey77&api_key=storedapikey88&token=storedtoken99 and https://bob:storedpassword66@dl.example/x and password=storedpw55 with X-Api-Key ` + radarrKey + `"}]`

var storedSecrets = []string{"storedpasskey77", "storedapikey88", "storedtoken99", "storedpassword66", "storedpw55"}

func leakyUpstream(t *testing.T) *upstream {
	return newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			w.Header().Set("Content-Encoding", "gzip")
			w.WriteHeader(http.StatusBadRequest)
			z := gzip.NewWriter(w)
			_, _ = z.Write([]byte(leakyAnswer))
			_ = z.Close()
			return
		}
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(leakyAnswer))
	})
}

func TestProviderTestAnswersHideStoredSecrets(t *testing.T) {
	for _, p := range []string{"api/v3/downloadclient/test", "api/v3/indexer/testall", "api/v3/notification/action/servers", "api/v1/indexer/test"} {
		t.Run(p, func(t *testing.T) {
			u := leakyUpstream(t)
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey), instance("sab", "sabnzbd", "http://sabnzbd:8080", sabKey), instance("r", "radarr", "http://radarr:7878", radarrKey))
			e.secrets = append(e.secrets, storedSecrets...)
			rec := e.do(http.MethodPost, "/api/i/x/"+p, strings.NewReader("{}"), withHeader("Accept-Encoding", "gzip, deflate"))
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400", rec.Code)
			}
			body := rec.Body.String()
			for _, want := range []string{"apikey=", "passkey=", "api_key=", "token=", "password=", "https://bob:", "Unable to connect", `"propertyName":"Host"`} {
				if !strings.Contains(body, want) {
					t.Errorf("answer lost %q: %s", want, body)
				}
			}
			if got := rec.Header().Get("Content-Length"); got != "" && got != strconv.Itoa(len(body)) {
				t.Errorf("Content-Length = %s, body has %d bytes", got, len(body))
			}
			if got := rec.Header().Get("Content-Encoding"); got != "" {
				t.Errorf("Content-Encoding = %q, the browser gets plain text", got)
			}
		})
	}
}

func TestOtherAnswersAreNotChanged(t *testing.T) {
	for _, c := range []struct{ method, path string }{{http.MethodGet, "api/v3/downloadclient/test"}, {http.MethodPost, "api/v3/command"}, {http.MethodPost, "api/v3/series/test/more"}} {
		t.Run(c.method+" "+c.path, func(t *testing.T) {
			u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
				_, _ = w.Write([]byte(`{"title":"key=value of a show"}`))
			})
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
			rec := e.do(c.method, "/api/i/x/"+c.path, nil)
			if got := rec.Body.String(); got != `{"title":"key=value of a show"}` {
				t.Errorf("body = %q, want it unchanged", got)
			}
		})
	}
}
