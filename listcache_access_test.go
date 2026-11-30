package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	lcURLSecret = "0123456789abcdef0123"
	lcPlain     = `[{"id":1,"title":"A","x":"http://h/?apikey=` + lcURLSecret + `"}]`
	lcList      = `[{"id":1,"title":"A","x":"http://h/?apikey=` + lcURLSecret + `","k":"` + sonarrKey + `"}]`
)

func lcTokenEnv(t *testing.T, list string) *tokenEnv {
	t.Helper()
	up := &upstream{}
	up.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		up.mu.Lock()
		up.n++
		up.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, list)
	}))
	t.Cleanup(up.Close)
	return newTokenEnv(t, up, config.ModeNone)
}

func lcWantHidden(t *testing.T, what string, rec *httptest.ResponseRecorder) {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("%s: status = %d, want 200 (body %q)", what, rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	for _, s := range []string{lcURLSecret, sonarrKey} {
		if strings.Contains(body, s) {
			t.Errorf("%s: response to the read token contains a secret (%d bytes): %s", what, len(s), body)
		}
	}
	if !strings.Contains(body, "(hidden)") {
		t.Errorf("%s: response to the read token has no (hidden) marker: %s", what, body)
	}
}

func TestReadTokenSeesTheListHiddenOnTheFirstAndOnTheSecondRequest(t *testing.T) {
	e := lcTokenEnv(t, lcList)
	read := bearer(e.create("grafana", "read").Token)
	lcWantHidden(t, "first", e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", "", read...))
	lcWantHidden(t, "second", e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", "", read...))
}

func TestReadTokenSeesTheListHiddenAlthoughASessionLoadedItBefore(t *testing.T) {
	e := lcTokenEnv(t, lcPlain)
	read := bearer(e.create("grafana", "read").Token)
	for range 2 {
		if rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", "", e.admin...); rec.Code != http.StatusOK {
			t.Fatalf("session request = %d, want 200", rec.Code)
		}
	}
	lcWantHidden(t, "first", e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", "", read...))
	lcWantHidden(t, "second", e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", "", read...))
}

func TestReadTokenAllowListStaysTheSameWithTheListCache(t *testing.T) {
	e := lcTokenEnv(t, lcList)
	read := bearer(e.create("grafana", "read").Token)
	for range 2 {
		if rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", "", read...); rec.Code != http.StatusOK {
			t.Errorf("GET series = %d, want 200", rec.Code)
		}
	}
	for _, c := range []struct{ method, target string }{
		{http.MethodPost, "/api/i/sonarr/api/v3/series"},
		{http.MethodPut, "/api/i/sonarr/api/v3/series/editor"},
		{http.MethodDelete, "/api/i/sonarr/api/v3/series/5"},
		{http.MethodGet, "/api/i/sonarr/api/v3/config/host"},
	} {
		if rec := e.do(c.method, c.target, `{}`, read...); rec.Code != http.StatusForbidden {
			t.Errorf("%s %s = %d, want 403", c.method, c.target, rec.Code)
		}
	}
}
