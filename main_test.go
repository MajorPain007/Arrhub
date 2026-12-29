package main

import (
	"bytes"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	sonarrKey = "sk-sonarr-0123456789abcdef"
	newKey    = "sk-new-instance-55aa66bb77cc"
)

type upstream struct {
	*httptest.Server
	mu   sync.Mutex
	reqs []http.Header
	n    int
}

func newUpstream(t *testing.T) *upstream {
	t.Helper()
	u := &upstream{}
	u.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u.mu.Lock()
		u.n++
		u.reqs = append(u.reqs, r.Header.Clone())
		u.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/.well-known/openid-configuration":
			_, _ = io.WriteString(w, `{"issuer":"`+u.URL+`","authorization_endpoint":"`+u.URL+`/authorize","token_endpoint":"`+u.URL+`/token","jwks_uri":"`+u.URL+`/jwks"}`)
			return
		case "/jwks":
			_, _ = io.WriteString(w, `{"keys":[{"kty":"EC","crv":"P-256","kid":"g","x":"axfR8uEsQkf4vOblY6RA8ncDfYEt6zOg9KE5RdiYwpY","y":"T-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU"}]}`)
			return
		}
		if strings.HasSuffix(r.URL.Path, "/api/v3/queue") {
			_, _ = io.WriteString(w, `{"records":[{"id":1,"seriesId":2,"series":{"title":"Show"},"episode":{"seasonNumber":1,"episodeNumber":2},"title":"Show.S01E02","quality":{"quality":{"name":"HDTV-720p"}},"size":10,"sizeleft":5,"timeleft":"00:00:05","status":"downloading","trackedDownloadState":"downloading","statusMessages":[{"messages":["slow"]}],"downloadId":"SABnzbd_nzo_x"}]}`)
			return
		}
		_, _ = io.WriteString(w, `{"version":"x.y.z"}`)
	}))
	t.Cleanup(u.Close)
	return u
}

func (u *upstream) count() int {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.n
}

func (u *upstream) lastHeader(t *testing.T) http.Header {
	t.Helper()
	u.mu.Lock()
	defer u.mu.Unlock()
	if len(u.reqs) == 0 {
		t.Fatal("upstream received no request")
	}
	return u.reqs[len(u.reqs)-1]
}

type app struct {
	t    *testing.T
	h    http.Handler
	logs *bytes.Buffer
}

func newApp(t *testing.T, up *upstream, authFile string) *app {
	t.Helper()
	dir := t.TempDir()
	if authFile != "" {
		if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(authFile), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	cfg, err := config.Load([]string{
		"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + dir,
		"ARRHUB_SONARR_TYPE=sonarr",
		"ARRHUB_SONARR_URL=" + up.URL,
		"ARRHUB_SONARR_APIKEY=" + sonarrKey,
	})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	logs := &bytes.Buffer{}
	log := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	a := &app{t: t, h: routes(cfg, log, "test"), logs: logs}
	t.Cleanup(func() {
		if strings.Contains(a.logs.String(), sonarrKey) || strings.Contains(a.logs.String(), newKey) {
			t.Error("log contains an API key")
		}
	})
	return a
}

func (a *app) do(method, target, body string, headers ...string) *httptest.ResponseRecorder {
	a.t.Helper()
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	r := httptest.NewRequest(method, target, rd)
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	for i := 0; i+1 < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	a.h.ServeHTTP(rec, r)
	for _, k := range []string{sonarrKey, newKey} {
		if strings.Contains(rec.Body.String(), k) || strings.Contains(rec.Header().Get("Location"), k) {
			a.t.Errorf("response to %s %s contains an API key", method, target)
		}
	}
	return rec
}

func TestHealthcheck(t *testing.T) {
	for name, c := range map[string]struct {
		status int
		want   int
	}{
		"200": {http.StatusOK, 0},
		"503": {http.StatusServiceUnavailable, 1},
		"500": {http.StatusInternalServerError, 1},
		"404": {http.StatusNotFound, 1},
	} {
		t.Run(name, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(c.status)
			}))
			defer s.Close()
			if got := healthcheck(s.URL + "/healthz"); got != c.want {
				t.Errorf("healthcheck = %d, want %d", got, c.want)
			}
		})
	}
}

func TestHealthcheckUnreachableServer(t *testing.T) {
	s := httptest.NewServer(http.NotFoundHandler())
	url := s.URL
	s.Close()
	if got := healthcheck(url + "/healthz"); got != 1 {
		t.Errorf("healthcheck = %d, want 1", got)
	}
}

func TestWithoutLoginOnlyHealthAndAuthAreOpen(t *testing.T) {
	up := newUpstream(t)
	a := newApp(t, up, "")
	for target, want := range map[string]int{
		"/healthz":                    http.StatusOK,
		"/api/auth/status":            http.StatusOK,
		"/api/instances":              http.StatusUnauthorized,
		"/api/diag":                   http.StatusUnauthorized,
		"/api/i/sonarr/api/v3/series": http.StatusUnauthorized,
	} {
		t.Run(target, func(t *testing.T) {
			rec := a.do(http.MethodGet, target, "")
			if rec.Code != want {
				t.Errorf("status = %d, want %d (body %q)", rec.Code, want, rec.Body.String())
			}
		})
	}
	if n := up.count(); n != 0 {
		t.Errorf("upstream received %d requests without login, want 0", n)
	}
}

func TestPathTricksWithoutLoginAreRejected(t *testing.T) {
	up := newUpstream(t)
	a := newApp(t, up, "")
	cases := []struct {
		name, method, target, body string
	}{
		{"proxy dot-dot to auth", http.MethodGet, "/api/i/sonarr/%2e%2e/%2e%2e/auth/status", ""},
		{"proxy plain dot-dot to auth", http.MethodGet, "/api/i/sonarr/../../auth/status", ""},
		{"instances encoded slash to auth", http.MethodPut, "/api/instances/x%2f..%2f..%2fauth%2fstatus", `{"type":"sonarr","name":"x","url":"http://x:1","apiKey":"k"}`},
		{"instances dot-dot to auth", http.MethodPut, "/api/instances/x/../../auth/status", `{"type":"sonarr","name":"x","url":"http://x:1","apiKey":"k"}`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rec := a.do(c.method, c.target, c.body, "X-Arrhub", "1")
			if rec.Code != http.StatusBadRequest && rec.Code != http.StatusUnauthorized {
				t.Errorf("status = %d, want 400 or 401 (body %q)", rec.Code, rec.Body.String())
			}
		})
	}
	if n := up.count(); n != 0 {
		t.Errorf("upstream received %d requests, want 0", n)
	}
}

const modeNone = `{"auth":{"mode":"none"}}`

func TestModeNoneOpensAPI(t *testing.T) {
	up := newUpstream(t)
	a := newApp(t, up, modeNone)
	if rec := a.do(http.MethodGet, "/api/instances", ""); rec.Code != http.StatusOK {
		t.Errorf("GET /api/instances = %d, want 200", rec.Code)
	}
	if rec := a.do(http.MethodGet, "/api/diag", ""); rec.Code != http.StatusOK {
		t.Errorf("GET /api/diag = %d, want 200", rec.Code)
	}
	body := `{"id":"radarr","type":"radarr","name":"R","url":"http://r:7878","apiKey":"` + newKey + `"}`
	if rec := a.do(http.MethodPost, "/api/instances", body); rec.Code != http.StatusForbidden {
		t.Errorf("POST without X-Arrhub = %d, want 403", rec.Code)
	}
	if rec := a.do(http.MethodPost, "/api/instances", body, "X-Arrhub", "1"); rec.Code != http.StatusNoContent {
		t.Errorf("POST with X-Arrhub = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
	rec := a.do(http.MethodGet, "/api/instances", "")
	if !strings.Contains(rec.Body.String(), `"radarr"`) {
		t.Errorf("created instance missing: %s", rec.Body.String())
	}
}

func TestModeNoneProxyReachesUpstreamWithKey(t *testing.T) {
	up := newUpstream(t)
	a := newApp(t, up, modeNone)
	rec := a.do(http.MethodGet, "/api/i/sonarr/api/v3/series", "", "X-Arrhub", "1")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	if v := up.lastHeader(t).Get("X-Api-Key"); v != sonarrKey {
		t.Errorf("upstream X-Api-Key = %q, want the configured key", v)
	}
}

func TestModeNoneProxyRejectsRequestsFromOtherSites(t *testing.T) {
	up := newUpstream(t)
	a := newApp(t, up, modeNone)
	for _, site := range []string{"cross-site", "same-site", "none"} {
		if rec := a.do(http.MethodGet, "/api/i/sonarr/api/v3/series", "", "Sec-Fetch-Site", site, "Sec-Fetch-Dest", "image"); rec.Code != http.StatusForbidden {
			t.Errorf("Sec-Fetch-Site %s = %d, want 403", site, rec.Code)
		}
	}
	if rec := a.do(http.MethodGet, "/api/i/sonarr/api/v3/series", ""); rec.Code != http.StatusForbidden {
		t.Errorf("without X-Arrhub = %d, want 403", rec.Code)
	}
	if n := up.count(); n != 0 {
		t.Errorf("upstream received %d rejected requests", n)
	}
	if rec := a.do(http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", "", "Sec-Fetch-Site", "same-origin", "Sec-Fetch-Dest", "image"); rec.Code != http.StatusOK || up.count() != 1 {
		t.Errorf("image of the web interface = %d, upstream requests %d, want 200 and 1", rec.Code, up.count())
	}
}

func TestInterfaceIsServedWithoutLogin(t *testing.T) {
	up := newUpstream(t)
	a := newApp(t, up, "")
	rec := a.do(http.MethodGet, "/", "")
	switch rec.Code {
	case http.StatusOK:
		if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
			t.Errorf("Content-Type = %q, want text/html", ct)
		}
	case http.StatusServiceUnavailable:
		if !strings.Contains(rec.Body.String(), "npm run build") {
			t.Errorf("body = %q, want a hint how to build the interface", rec.Body.String())
		}
	default:
		t.Fatalf("GET / = %d, want 200 or 503 (body %q)", rec.Code, rec.Body.String())
	}
	if rec := a.do(http.MethodGet, "/api/nope", ""); rec.Code != http.StatusUnauthorized {
		t.Errorf("GET /api/nope = %d, want 401", rec.Code)
	}
}

func TestSecurityHeaders(t *testing.T) {
	up := newUpstream(t)
	a := newApp(t, up, modeNone)
	want := map[string]string{
		"Content-Security-Policy": "default-src 'self'; img-src 'self' data: https://image.tmdb.org",
		"X-Content-Type-Options":  "nosniff",
		"Referrer-Policy":         "same-origin",
		"X-Frame-Options":         "DENY",
	}
	for _, target := range []string{"/", "/healthz", "/api/instances", "/api/auth/status", "/api/nope"} {
		t.Run(target, func(t *testing.T) {
			rec := a.do(http.MethodGet, target, "")
			for k, v := range want {
				if got := rec.Header().Get(k); got != v {
					t.Errorf("%s = %q, want %q", k, got, v)
				}
			}
		})
	}
}

func TestSecurityHeadersOnRejectedRequests(t *testing.T) {
	up := newUpstream(t)
	a := newApp(t, up, "")
	rec := a.do(http.MethodGet, "/api/instances", "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
	if got := rec.Header().Get("X-Frame-Options"); got != "DENY" {
		t.Errorf("X-Frame-Options = %q on 401, want DENY", got)
	}
	if got := rec.Header().Get("Content-Security-Policy"); got != "default-src 'self'; img-src 'self' data: https://image.tmdb.org" {
		t.Errorf("Content-Security-Policy = %q on 401", got)
	}
}

func TestHealthzURLFollowsPort(t *testing.T) {
	t.Setenv("ARRHUB_PORT", "8080")
	if got := healthzURL(); got != "http://127.0.0.1:8080/healthz" {
		t.Errorf("healthzURL() = %q with ARRHUB_PORT=8080", got)
	}
	t.Setenv("ARRHUB_PORT", "")
	if got := healthzURL(); got != "http://127.0.0.1:9797/healthz" {
		t.Errorf("healthzURL() = %q without ARRHUB_PORT", got)
	}
}
