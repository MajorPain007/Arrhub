package proxy_test

import (
	"bytes"
	"net/http"
	"strings"
	"testing"
)

func TestFailedDeleteAndPatchAnswersHideStoredSecrets(t *testing.T) {
	for _, method := range []string{http.MethodDelete, http.MethodPatch} {
		t.Run(method, func(t *testing.T) {
			u := leakyUpstream(t)
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey), instance("sab", "sabnzbd", "http://sabnzbd:8080", sabKey), instance("r", "radarr", "http://radarr:7878", radarrKey))
			e.secrets = append(e.secrets, storedSecrets...)
			rec := e.do(method, "/api/i/x/api/v3/downloadclient/7", strings.NewReader("{}"), withHeader("Accept-Encoding", "gzip"))
			if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "Unable to connect") {
				t.Fatalf("status = %d, body %q, want 400 with the readable message", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestSuccessfulProviderTestHidesStoredSecrets(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"message":"ok at http://dl.example/?apikey=storedapikey88"}`))
	})
	e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
	e.secrets = append(e.secrets, "storedapikey88")
	rec := e.do(http.MethodPost, "/api/i/x/api/v3/downloadclient/test", strings.NewReader("{}"))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "apikey=(hidden)") {
		t.Errorf("status = %d, body %q, want 200 with apikey=(hidden)", rec.Code, rec.Body.String())
	}
}

func TestLocationOfHiddenAnswersIsHidden(t *testing.T) {
	for _, c := range []struct {
		typ, key, method, path, location string
		code                             int
	}{
		{"sonarr", sonarrKey, http.MethodPost, "api/v3/downloadclient/test", "http://dl.example/x?apikey=storedapikey88", http.StatusTemporaryRedirect},
		{"sonarr", sonarrKey, http.MethodDelete, "api/v3/indexer/3", "http://dl.example/x?passkey=storedpasskey77", http.StatusBadRequest},
		{"prowlarr", prowlarrKey, http.MethodGet, "api/v1/indexer", "http://prowlarr:9696/1/download?apikey=" + prowlarrKey, http.StatusTemporaryRedirect},
	} {
		t.Run(c.typ+" "+c.method, func(t *testing.T) {
			u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Location", c.location)
				w.WriteHeader(c.code)
			})
			e := newEnv(t, instance("x", c.typ, u.URL, c.key))
			e.secrets = append(e.secrets, "storedapikey88", "storedpasskey77")
			rec := e.do(c.method, "/api/i/x/"+c.path, strings.NewReader("{}"))
			if got := rec.Header().Get("Location"); !strings.Contains(got, "(hidden)") || !strings.HasPrefix(got, "http://") {
				t.Errorf("Location = %q, want the URL with (hidden)", got)
			}
		})
	}
}

func TestHiddenAnswerOverItsLimitIs502(t *testing.T) {
	for _, c := range []struct {
		name, typ, key, method, path string
		size, status                 int
		limit                        string
	}{
		{"prowlarr exactly 10 MB", "prowlarr", prowlarrKey, http.MethodGet, "api/v1/indexer", bodyLimit, http.StatusOK, ""},
		{"prowlarr over 10 MB", "prowlarr", prowlarrKey, http.MethodGet, "api/v1/indexer", bodyLimit + 1, http.StatusBadGateway, "10 MB"},
		{"sabnzbd over 10 MB", "sabnzbd", sabKey, http.MethodGet, "api?mode=queue", bodyLimit + 1, http.StatusBadGateway, "10 MB"},
		{"failed test over 10 MB", "sonarr", sonarrKey, http.MethodPost, "api/v3/downloadclient/test", bodyLimit + 1, http.StatusBadGateway, "10 MB"},
		{"sonarr season search over 10 MB", "sonarr", sonarrKey, http.MethodGet, "api/v3/release?seriesId=1&seasonNumber=1", bodyLimit + 1, http.StatusOK, ""},
		{"radarr release search over 10 MB", "radarr", radarrKey, http.MethodGet, "api/v3/release?movieId=1", bodyLimit + 1, http.StatusOK, ""},
		{"prowlarr search over 10 MB", "prowlarr", prowlarrKey, http.MethodGet, "api/v1/search?query=x", bodyLimit + 1, http.StatusOK, ""},
		{"sonarr season search over 64 MB", "sonarr", sonarrKey, http.MethodGet, "api/v3/release?seriesId=1&seasonNumber=1", 64<<20 + 1, http.StatusBadGateway, "64 MB"},
	} {
		t.Run(c.name, func(t *testing.T) {
			u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write(bytes.Repeat([]byte{'a'}, c.size))
			})
			e := newEnv(t, instance("x", c.typ, u.URL, c.key))
			rec := e.do(c.method, "/api/i/x/"+c.path, strings.NewReader("{}"))
			if c.status == http.StatusOK {
				if rec.Code != http.StatusOK || rec.Body.Len() != c.size {
					t.Errorf("status = %d, %d bytes, want 200 with %d bytes", rec.Code, rec.Body.Len(), c.size)
				}
				return
			}
			if rec.Code != c.status {
				t.Fatalf("status = %d with %d bytes, want %d", rec.Code, rec.Body.Len(), c.status)
			}
			if msg := jsonError(t, rec, c.status); !strings.Contains(msg, c.limit) || !strings.Contains(msg, "secrets") {
				t.Errorf("error = %q, want a hint at the %s limit", msg, c.limit)
			}
		})
	}
}

func TestHeadOnHiddenPathKeepsContentLength(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Content-Length", "1234")
	})
	e := newEnv(t, instance("x", "prowlarr", u.URL, prowlarrKey))
	rec := e.do(http.MethodHead, "/api/i/x/api/v1/indexer", nil)
	if got := rec.Header().Get("Content-Length"); rec.Code != http.StatusOK || got != "1234" {
		t.Errorf("status = %d, Content-Length = %q, want 200 and 1234", rec.Code, got)
	}
}
