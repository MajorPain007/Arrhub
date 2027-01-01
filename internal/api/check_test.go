package api_test

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func answers(byPath map[string]string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, ok := byPath[r.Method+" "+r.URL.Path]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, body)
	}
}

func TestCheckReportsVersionAndHealth(t *testing.T) {
	const health = `[{"type":"error"},{"type":"warning"},{"type":"warning"},{"type":"notice"},{"type":"ok"}]`
	for _, c := range []struct {
		typ, key, base, paths string
		want                  checkAnswer
	}{
		{"sonarr", sonarrKey, "/tv", "/tv/api/v3/", checkAnswer{Version: "1.2.3", Errors: 1, Warnings: 2}},
		{"radarr", radarrKey, "", "/api/v3/", checkAnswer{Version: "1.2.3", Errors: 1, Warnings: 2}},
		{"prowlarr", prowlarrKey, "", "/api/v1/", checkAnswer{Version: "1.2.3", Errors: 1, Warnings: 2}},
	} {
		t.Run(c.typ, func(t *testing.T) {
			u := newUpstream(t, answers(map[string]string{"GET " + c.paths + "system/status": `{"version":"1.2.3"}`, "GET " + c.paths + "health": health}))
			e := newEnv(t, envInstance("one", c.typ, u.URL+c.base, c.key)...)
			if got := e.check("one"); got != c.want {
				t.Errorf("check = %+v, want %+v", got, c.want)
			}
			for _, r := range u.reqs {
				if r.key != c.key {
					t.Errorf("%s came without the key", r.path)
				}
			}
		})
	}
}

func TestCheckOfSABnzbdUsesACallThatNeedsTheKey(t *testing.T) {
	u := newUpstream(t, answers(map[string]string{"GET /sabnzbd/api": `{"queue":{"version":"4.5.1"}}`}))
	e := newEnv(t, envInstance("one", "sabnzbd", u.URL+"/sabnzbd", sabKey)...)
	if got := e.check("one"); got != (checkAnswer{Version: "4.5.1"}) {
		t.Errorf("check = %+v", got)
	}
	if q := u.reqs[0].query; q.Get("mode") != "queue" || q.Get("output") != "json" || q.Get("apikey") != sabKey {
		t.Errorf("mode %q, output %q, key sent %v", q.Get("mode"), q.Get("output"), q.Get("apikey") == sabKey)
	}
}

func TestCheckNamesTheProblem(t *testing.T) {
	status := func(code int) func(*testing.T) string {
		return func(t *testing.T) string {
			return newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(code) }).URL
		}
	}
	body := func(s string) func(*testing.T) string {
		return func(t *testing.T) string {
			return newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, s) }).URL
		}
	}
	for _, c := range []struct {
		name string
		url  func(*testing.T) string
		want string
	}{
		{"401", status(http.StatusUnauthorized), "check the API key"},
		{"403", status(http.StatusForbidden), "check the API key"},
		{"404", status(http.StatusNotFound), "check the URL base"},
		{"500", status(http.StatusInternalServerError), "500"},
		{"html", body("<html>login</html>"), "check the type and the URL"},
		{"no version", body(`{"name":"x"}`), "check the type and the URL"},
		{"dns", func(*testing.T) string { return "http://arrhub-test-nohost.invalid:8989" }, "arrhub-test-nohost.invalid cannot be resolved"},
		{"refused", closedURL, "connection refused"},
		{"timeout", hangingURL, "no answer in time"},
		{"tls on plain http", func(t *testing.T) string { return strings.Replace(body("")(t), "http://", "https://", 1) }, "TLS"},
		{"untrusted certificate", func(t *testing.T) string {
			s := httptest.NewTLSServer(http.NotFoundHandler())
			t.Cleanup(s.Close)
			return s.URL
		}, "TLS"},
	} {
		t.Run(c.name, func(t *testing.T) {
			e := newEnv(t, envInstance("one", "sonarr", c.url(t), sonarrKey)...)
			if c.name == "timeout" {
				ctx, cancel := context.WithTimeout(t.Context(), 200*time.Millisecond)
				defer cancel()
				e.ctx = ctx
			}
			got := e.check("one")
			if !strings.Contains(got.Error, c.want) || !strings.Contains(got.Error, "check") || got.Version != "" {
				t.Errorf("check = %+v, want the error to contain %q", got, c.want)
			}
			if c.name != "timeout" && !strings.Contains(e.logs.String(), "instance check failed") {
				t.Errorf("log has no failed check: %s", e.logs.String())
			}
		})
	}
}

func TestCheckOfAnUnknownInstanceIs404(t *testing.T) {
	e := newEnv(t)
	e.wantError(e.do(http.MethodGet, "/api/instances/nope/check", ""), http.StatusNotFound)
}
