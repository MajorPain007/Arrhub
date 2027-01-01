package proxy_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

const (
	sonarrKey     = "sk-sonarr-0123456789abcdef"
	browserCookie = "arrhub_session=browsersessionvalue123"
)

type seen struct {
	method, host, path, rawQuery string
	header                       http.Header
	body                         []byte
}

type upstream struct {
	*httptest.Server
	mu   sync.Mutex
	reqs []seen
}

func newUpstream(t *testing.T, h http.HandlerFunc) *upstream {
	t.Helper()
	u := &upstream{}
	u.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		u.mu.Lock()
		u.reqs = append(u.reqs, seen{r.Method, r.Host, r.URL.Path, r.URL.RawQuery, r.Header.Clone(), b})
		u.mu.Unlock()
		h(w, r)
	}))
	t.Cleanup(u.Close)
	return u
}

func TestOriginalIgnoresTheProxyFromTheEnvironment(t *testing.T) {
	var proxied atomic.Int32
	env := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { proxied.Add(1) }))
	t.Cleanup(env.Close)
	t.Setenv("HTTP_PROXY", env.URL)
	t.Setenv("NO_PROXY", "")
	p, u := originalOf(t, "sonarr", "", answer("text/plain", "ok"))
	u.Close()
	rec := original(p, http.MethodGet, "/app/tv/api/v3/series", "")
	if rec.Code != http.StatusBadGateway || !strings.Contains(rec.Body.String(), "connection refused, check the port") || proxied.Load() != 0 {
		t.Errorf("answer = %d %s, %d requests over the proxy", rec.Code, rec.Body.String(), proxied.Load())
	}
}

func TestOriginalStaysInsideTheBaseOfTheApp(t *testing.T) {
	p, u := originalOf(t, "sonarr", "/tv", answer("text/plain", "ok"))
	original(p, http.MethodGet, "/app/tv/../../secret", "")
	original(p, http.MethodGet, "/app/tv/a%2f..%2f..%2f..%2fsecret", "")
	for _, r := range u.reqs {
		if !strings.HasPrefix(r.path, "/tv/") || r.host != strings.TrimPrefix(u.URL, "http://") {
			t.Errorf("request reached %s%s", r.host, r.path)
		}
	}
}

func TestOriginalRejectsUnknownAppsAndHugeBodies(t *testing.T) {
	p, u := originalOf(t, "sonarr", "", answer("text/plain", "ok"))
	if rec := original(p, http.MethodGet, "/app/nope/", ""); rec.Code != http.StatusNotFound {
		t.Errorf("unknown app = %d, want 404", rec.Code)
	}
	if rec := original(p, http.MethodPost, "/app/tv/api", strings.Repeat("x", 64<<20+1), "Content-Type", "application/json"); rec.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("huge body = %d, want 413", rec.Code)
	}
	if len(u.reqs) != 0 {
		t.Errorf("the app got %d requests, want none", len(u.reqs))
	}
}
