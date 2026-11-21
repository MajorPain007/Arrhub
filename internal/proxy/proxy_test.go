package proxy_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

const (
	sonarrKey   = "sk-sonarr-0123456789abcdef"
	radarrKey   = "sk-radarr-fedcba9876543210"
	prowlarrKey = "sk-prowlarr-a1b2c3d4e5f6a7b8"
	seerrKey    = "sk-seerr-00ff11ee22dd33cc"
	sabKey      = "sk-sabnzbd-9f8e7d6c5b4a3921"

	browserCookie = "arrhub_session=browsersessionvalue123"
	browserAuth   = "Bearer browsertokenvalue456"
	browserKey    = "browserapikeyvalue789"
	browserQuery  = "browserquerykeyvalue012"

	bodyLimit = 10 << 20
)

type seen struct {
	method   string
	host     string
	path     string
	rawQuery string
	header   http.Header
	body     []byte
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
		u.reqs = append(u.reqs, seen{
			method:   r.Method,
			host:     r.Host,
			path:     r.URL.Path,
			rawQuery: r.URL.RawQuery,
			header:   r.Header.Clone(),
			body:     b,
		})
		u.mu.Unlock()
		if h == nil {
			w.WriteHeader(http.StatusOK)
			return
		}
		h(w, r)
	}))
	t.Cleanup(u.Close)
	return u
}

func (u *upstream) count() int {
	u.mu.Lock()
	defer u.mu.Unlock()
	return len(u.reqs)
}

func (u *upstream) last(t *testing.T) seen {
	t.Helper()
	u.mu.Lock()
	defer u.mu.Unlock()
	if len(u.reqs) == 0 {
		t.Fatal("upstream received no request")
	}
	return u.reqs[len(u.reqs)-1]
}

type env struct {
	t       *testing.T
	p       *proxy.Proxy
	logs    *bytes.Buffer
	bodies  []string
	secrets []string
}

func newEnv(t *testing.T, instances ...config.Instance) *env {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	for _, in := range instances {
		if err := cfg.Add(in); err != nil {
			t.Fatalf("Add %s: %v", in.ID, err)
		}
	}
	return newEnvCfg(t, cfg)
}

func newEnvCfg(t *testing.T, cfg *config.Config) *env {
	t.Helper()
	logs := &bytes.Buffer{}
	e := &env{
		t:    t,
		p:    proxy.New(cfg, slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))),
		logs: logs,
		secrets: []string{
			sonarrKey, radarrKey, prowlarrKey, seerrKey, sabKey,
			browserCookie, browserAuth, browserKey, browserQuery,
			"browsersessionvalue123", "browsertokenvalue456",
		},
	}
	t.Cleanup(e.checkNoLeaks)
	return e
}

func (e *env) checkNoLeaks() {
	e.t.Helper()
	log := e.logs.String()
	for _, s := range e.secrets {
		if strings.Contains(log, s) {
			e.t.Errorf("log contains a secret value (%d bytes)", len(s))
		}
		for _, b := range e.bodies {
			if strings.Contains(b, s) {
				e.t.Errorf("response to the browser contains a secret value (%d bytes): %s", len(s), b)
			}
		}
	}
}

func (e *env) do(method, target string, body io.Reader, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	e.t.Helper()
	r := httptest.NewRequest(method, target, body)
	for _, o := range opts {
		o(r)
	}
	rec := httptest.NewRecorder()
	e.p.ServeHTTP(rec, r)
	e.bodies = append(e.bodies, rec.Body.String(), fmt.Sprint(rec.Header()))
	return rec
}

func withHeader(k, v string) func(*http.Request) {
	return func(r *http.Request) { r.Header.Set(k, v) }
}

func instance(id, typ, url, key string) config.Instance {
	return config.Instance{ID: id, Type: typ, URL: url, APIKey: key}
}

func jsonError(t *testing.T, rec *httptest.ResponseRecorder, status int) string {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("status = %d, want %d (body %q)", rec.Code, status, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var out struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	if out.Error == "" {
		t.Errorf("error message is empty: %q", rec.Body.String())
	}
	return out.Error
}

func closedURL(t *testing.T) string {
	t.Helper()
	s := httptest.NewServer(http.NotFoundHandler())
	u := s.URL
	s.Close()
	return u
}

func TestForwardsPathQueryAndAPIKey(t *testing.T) {
	cases := []struct {
		id, typ, key, path string
	}{
		{"sonarr", "sonarr", sonarrKey, "/api/v3/series"},
		{"radarr", "radarr", radarrKey, "/api/v3/movie"},
		{"prowlarr", "prowlarr", prowlarrKey, "/api/v1/indexer"},
		{"seerr", "seerr", seerrKey, "/api/v1/status"},
	}
	bases := map[string]string{"plain": "", "subpath": "/base", "subpath with trailing slash": "/base/"}
	for _, c := range cases {
		for name, base := range bases {
			t.Run(c.typ+" "+name, func(t *testing.T) {
				u := newUpstream(t, nil)
				e := newEnv(t, instance(c.id, c.typ, u.URL+base, c.key))
				rec := e.do(http.MethodGet, "/api/i/"+c.id+c.path+"?a=1&a=2&b=x%20y", nil)
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d, want 200", rec.Code)
				}
				got := u.last(t)
				wantPath := strings.TrimSuffix(base, "/") + c.path
				if got.path != wantPath {
					t.Errorf("upstream path = %q, want %q", got.path, wantPath)
				}
				if got.rawQuery != "a=1&a=2&b=x%20y" {
					t.Errorf("upstream query = %q, want %q", got.rawQuery, "a=1&a=2&b=x%20y")
				}
				if got.method != http.MethodGet {
					t.Errorf("upstream method = %q", got.method)
				}
				if v := got.header.Get("X-Api-Key"); v != c.key {
					t.Errorf("upstream X-Api-Key = %q, want the configured key", v)
				}
			})
		}
	}
}

func TestSABnzbdAppendsAPIKeyToQuery(t *testing.T) {
	for name, base := range map[string]string{"plain": "", "subpath": "/sabnzbd"} {
		t.Run(name, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL+base, sabKey))
			rec := e.do(http.MethodGet, "/api/i/sab/api?mode=queue&output=json", nil)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200", rec.Code)
			}
			got := u.last(t)
			if got.path != base+"/api" {
				t.Errorf("upstream path = %q, want %q", got.path, base+"/api")
			}
			q, err := parseQuery(got.rawQuery)
			if err != nil {
				t.Fatal(err)
			}
			if v := q["apikey"]; len(v) != 1 || v[0] != sabKey {
				t.Errorf("upstream apikey = %v, want exactly the configured key", v)
			}
			if v := q["mode"]; len(v) != 1 || v[0] != "queue" {
				t.Errorf("upstream mode = %v", v)
			}
			if v := q["output"]; len(v) != 1 || v[0] != "json" {
				t.Errorf("upstream output = %v", v)
			}
		})
	}
}

func TestSABnzbdWithoutBrowserQuery(t *testing.T) {
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	e.do(http.MethodGet, "/api/i/sab/api", nil)
	q, err := parseQuery(u.last(t).rawQuery)
	if err != nil {
		t.Fatal(err)
	}
	if v := q["apikey"]; len(v) != 1 || v[0] != sabKey {
		t.Errorf("upstream apikey = %v, want exactly the configured key", v)
	}
}

func parseQuery(raw string) (map[string][]string, error) {
	r, err := http.NewRequest(http.MethodGet, "http://x/?"+raw, nil)
	if err != nil {
		return nil, err
	}
	return r.URL.Query(), nil
}

func TestResponsePassedThroughUnchanged(t *testing.T) {
	payload := []byte{0, 1, 2, 3, 0xff, 0xfe, 'a', '\n', 0}
	for _, status := range []int{http.StatusOK, http.StatusCreated, http.StatusTeapot, http.StatusNotFound, http.StatusInternalServerError} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/x-custom; charset=binary")
				w.WriteHeader(status)
				_, _ = w.Write(payload)
			})
			e := newEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
			rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil)
			if rec.Code != status {
				t.Errorf("status = %d, want %d", rec.Code, status)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/x-custom; charset=binary" {
				t.Errorf("Content-Type = %q", ct)
			}
			if !bytes.Equal(rec.Body.Bytes(), payload) {
				t.Errorf("body = %v, want %v", rec.Body.Bytes(), payload)
			}
		})
	}
}

func TestRedirectIsNotFollowed(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/elsewhere", http.StatusFound)
	})
	e := newEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil)
	if rec.Code != http.StatusFound {
		t.Errorf("status = %d, want 302", rec.Code)
	}
	if n := u.count(); n != 1 {
		t.Errorf("upstream received %d requests, want 1", n)
	}
}

func TestInstancesFromEnvironment(t *testing.T) {
	u := newUpstream(t, nil)
	cfg, err := config.Load([]string{
		"ARRHUB_CONFIG_DIR=" + t.TempDir(),
		"ARRHUB_SONARR_TYPE=sonarr",
		"ARRHUB_SONARR_URL=" + u.URL,
		"ARRHUB_SONARR_APIKEY=" + sonarrKey,
	})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	e := newEnvCfg(t, cfg)
	rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if v := u.last(t).header.Get("X-Api-Key"); v != sonarrKey {
		t.Errorf("upstream X-Api-Key = %q, want the configured key", v)
	}
}

func TestBrowserCredentialsAreStripped(t *testing.T) {
	for _, c := range []struct {
		id, typ, key string
	}{
		{"sonarr", "sonarr", sonarrKey},
		{"seerr", "seerr", seerrKey},
		{"sab", "sabnzbd", sabKey},
	} {
		t.Run(c.typ, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance(c.id, c.typ, u.URL, c.key))
			e.do(http.MethodGet, "/api/i/"+c.id+"/api/x?keep=1&apikey="+browserQuery, nil,
				withHeader("Cookie", browserCookie),
				withHeader("Authorization", browserAuth),
				withHeader("X-Api-Key", browserKey),
			)
			got := u.last(t)
			if v := got.header.Get("Cookie"); v != "" {
				t.Errorf("upstream Cookie = %q, want none", v)
			}
			if v := got.header.Get("Authorization"); v != "" {
				t.Errorf("upstream Authorization = %q, want none", v)
			}
			if c.typ == "sabnzbd" {
				if v := got.header.Get("X-Api-Key"); v == browserKey {
					t.Errorf("upstream X-Api-Key is the browser's value")
				}
			} else if v := got.header.Get("X-Api-Key"); v != c.key {
				t.Errorf("upstream X-Api-Key = %q, want the configured key", v)
			}
			q, err := parseQuery(got.rawQuery)
			if err != nil {
				t.Fatal(err)
			}
			if v := q["keep"]; len(v) != 1 || v[0] != "1" {
				t.Errorf("upstream keep = %v, want [1]", v)
			}
			if c.typ == "sabnzbd" {
				if v := q["apikey"]; len(v) != 1 || v[0] != c.key {
					t.Errorf("upstream apikey = %v, want exactly the configured key", v)
				}
			} else if _, has := q["apikey"]; has {
				t.Errorf("upstream query still has apikey: %q", got.rawQuery)
			}
			for k, vs := range got.header {
				for _, v := range vs {
					if strings.Contains(v, "browsersessionvalue123") || strings.Contains(v, "browsertokenvalue456") || strings.Contains(v, browserKey) {
						t.Errorf("upstream header %s carries a browser credential", k)
					}
				}
			}
			if strings.Contains(got.rawQuery, browserQuery) {
				t.Errorf("upstream query carries the browser apikey: %q", got.rawQuery)
			}
		})
	}
}

func TestSetCookieIsRemovedFromResponse(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		http.SetCookie(w, &http.Cookie{Name: "SID", Value: "upstreamsession"})
		w.Header().Add("Set-Cookie", "other=value; Path=/")
		w.Header().Set("Content-Type", "text/plain")
		_, _ = io.WriteString(w, "hello")
	})
	e := newEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil)
	if rec.Code != http.StatusOK || rec.Body.String() != "hello" {
		t.Fatalf("status = %d, body = %q", rec.Code, rec.Body.String())
	}
	if v := rec.Result().Header.Values("Set-Cookie"); len(v) != 0 {
		t.Errorf("Set-Cookie reached the browser: %v", v)
	}
}

func TestCORSHeadersAreRemovedFromResponse(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("Access-Control-Allow-Credentials", "true")
		h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE")
		h.Set("Access-Control-Allow-Headers", "*")
		h.Set("access-control-expose-headers", "X-Api-Key")
		h.Set("Access-Control-Max-Age", "600")
		h.Set("Access-Control-Allow-Private-Network", "true")
		h.Set("Content-Type", "text/plain")
		h.Set("X-Application-Version", "4.0.0")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		_, _ = io.WriteString(w, "hello")
	})
	e := newEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey), instance("sab", "sabnzbd", u.URL, sabKey))
	cases := []struct {
		method, target string
		status         int
	}{
		{http.MethodGet, "/api/i/sonarr/api/v3/config/host", http.StatusOK},
		{http.MethodOptions, "/api/i/sonarr/api/v3/config/host", http.StatusNoContent},
		{http.MethodGet, "/api/i/sab/api?mode=get_config", http.StatusOK},
		{http.MethodOptions, "/api/i/sab/api?mode=get_config", http.StatusNoContent},
	}
	for _, c := range cases {
		t.Run(c.method+" "+c.target, func(t *testing.T) {
			rec := e.do(c.method, c.target, nil, withHeader("Origin", "https://evil.example"), withHeader("Access-Control-Request-Method", "GET"))
			if rec.Code != c.status {
				t.Fatalf("status = %d, want %d", rec.Code, c.status)
			}
			for k, v := range rec.Result().Header {
				if strings.HasPrefix(strings.ToLower(k), "access-control-") {
					t.Errorf("header %s: %v reached the browser", k, v)
				}
			}
			if got := rec.Result().Header.Get("X-Application-Version"); got != "4.0.0" {
				t.Errorf("other headers must pass, X-Application-Version = %q", got)
			}
		})
	}
}

func TestPathEscapingTheBaseIsRejected(t *testing.T) {
	targets := []string{
		"/api/i/sonarr/../x",
		"/api/i/sonarr/a/../../x",
		"/api/i/sonarr/api/v3/../../../x",
		"/api/i/sonarr/%2e%2e/x",
		"/api/i/sonarr/api/%2E%2E/%2E%2E/x",
		"/api/i/sonarr/../../etc/passwd",
	}
	for _, base := range []string{"", "/base"} {
		for _, target := range targets {
			t.Run(base+" "+target, func(t *testing.T) {
				u := newUpstream(t, nil)
				e := newEnv(t, instance("sonarr", "sonarr", u.URL+base, sonarrKey))
				rec := e.do(http.MethodGet, target, nil)
				jsonError(t, rec, http.StatusBadRequest)
				if n := u.count(); n != 0 {
					t.Errorf("upstream received %d requests, want 0", n)
				}
			})
		}
	}
}

func TestDotDotInsideTheBaseIsCleaned(t *testing.T) {
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sonarr", "sonarr", u.URL+"/base", sonarrKey))
	rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/../v3/series", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if got := u.last(t).path; got != "/base/api/v3/series" {
		t.Errorf("upstream path = %q, want %q", got, "/base/api/v3/series")
	}
}

func TestUnknownInstanceIs404(t *testing.T) {
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	for _, target := range []string{"/api/i/nope/api/v3/series", "/api/i/nope/", "/api/i/"} {
		t.Run(target, func(t *testing.T) {
			rec := e.do(http.MethodGet, target, nil)
			jsonError(t, rec, http.StatusNotFound)
		})
	}
	if n := u.count(); n != 0 {
		t.Errorf("upstream received %d requests, want 0", n)
	}
}

func TestOtherMethodsAreForwardedWithBody(t *testing.T) {
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodPatch} {
		t.Run(method, func(t *testing.T) {
			u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusAccepted)
				_, _ = io.WriteString(w, "done")
			})
			e := newEnv(t, instance("radarr", "radarr", u.URL, radarrKey))
			payload := `{"title":"Example","monitored":true}`
			rec := e.do(method, "/api/i/radarr/api/v3/movie/7?x=1", strings.NewReader(payload),
				withHeader("Content-Type", "application/json"))
			if rec.Code != http.StatusAccepted || rec.Body.String() != "done" {
				t.Errorf("status = %d, body = %q", rec.Code, rec.Body.String())
			}
			got := u.last(t)
			if got.method != method {
				t.Errorf("upstream method = %q, want %q", got.method, method)
			}
			if got.path != "/api/v3/movie/7" || got.rawQuery != "x=1" {
				t.Errorf("upstream target = %q ? %q", got.path, got.rawQuery)
			}
			if string(got.body) != payload {
				t.Errorf("upstream body = %q, want %q", got.body, payload)
			}
			if ct := got.header.Get("Content-Type"); ct != "application/json" {
				t.Errorf("upstream Content-Type = %q", ct)
			}
			if v := got.header.Get("X-Api-Key"); v != radarrKey {
				t.Errorf("upstream X-Api-Key = %q, want the configured key", v)
			}
		})
	}
}

func TestSABnzbdPostKeepsBodyAndAddsKey(t *testing.T) {
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	e.do(http.MethodPost, "/api/i/sab/api?mode=addurl", strings.NewReader("name=https://example.org/x.nzb"),
		withHeader("Content-Type", "application/x-www-form-urlencoded"))
	got := u.last(t)
	if string(got.body) != "name=https://example.org/x.nzb" {
		t.Errorf("upstream body = %q", got.body)
	}
	q, err := parseQuery(got.rawQuery)
	if err != nil {
		t.Fatal(err)
	}
	if v := q["apikey"]; len(v) != 1 || v[0] != sabKey {
		t.Errorf("upstream apikey = %v, want exactly the configured key", v)
	}
}

type unknownLength struct{ io.Reader }

func TestRequestBodyLimit(t *testing.T) {
	big := func(n int) []byte { return bytes.Repeat([]byte{'a'}, n) }
	cases := []struct {
		name   string
		body   func() io.Reader
		status int
	}{
		{"exactly 10 MB, known length", func() io.Reader { return bytes.NewReader(big(bodyLimit)) }, http.StatusOK},
		{"exactly 10 MB, unknown length", func() io.Reader { return unknownLength{bytes.NewReader(big(bodyLimit))} }, http.StatusOK},
		{"10 MB plus one byte, known length", func() io.Reader { return bytes.NewReader(big(bodyLimit + 1)) }, http.StatusRequestEntityTooLarge},
		{"10 MB plus one byte, unknown length", func() io.Reader { return unknownLength{bytes.NewReader(big(bodyLimit + 1))} }, http.StatusRequestEntityTooLarge},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
			rec := e.do(http.MethodPost, "/api/i/sonarr/api/v3/command", c.body(), withHeader("Content-Type", "application/octet-stream"))
			if c.status == http.StatusOK {
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d, want 200 (body %q)", rec.Code, rec.Body.String())
				}
				if n := len(u.last(t).body); n != bodyLimit {
					t.Errorf("upstream received %d bytes, want %d", n, bodyLimit)
				}
				return
			}
			jsonError(t, rec, c.status)
		})
	}
}

func TestUnreachableInstanceIs502(t *testing.T) {
	e := newEnv(t, instance("sonarr", "sonarr", closedURL(t), sonarrKey))
	rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil)
	msg := jsonError(t, rec, http.StatusBadGateway)
	if rest, ok := strings.CutPrefix(msg, "sonarr unreachable: "); !ok || strings.TrimSpace(rest) == "" {
		t.Errorf("error = %q, want \"sonarr unreachable: <reason>\"", msg)
	}
	if !strings.Contains(e.logs.String(), "502") {
		t.Errorf("log has no status 502: %s", e.logs.String())
	}
}

func TestUnreachableSABnzbdDoesNotLeakKey(t *testing.T) {
	e := newEnv(t, instance("sab", "sabnzbd", closedURL(t), sabKey))
	rec := e.do(http.MethodGet, "/api/i/sab/api?mode=queue&apikey="+browserQuery, nil)
	msg := jsonError(t, rec, http.StatusBadGateway)
	if rest, ok := strings.CutPrefix(msg, "sab unreachable: "); !ok || strings.TrimSpace(rest) == "" {
		t.Errorf("error = %q, want \"sab unreachable: <reason>\"", msg)
	}
	if strings.Contains(rec.Body.String(), sabKey) || strings.Contains(rec.Body.String(), browserQuery) {
		t.Errorf("502 body contains an API key: %s", rec.Body.String())
	}
}

func TestUnroutableHostGives502Within5Seconds(t *testing.T) {
	t.Parallel()
	e := newEnv(t, instance("sonarr", "sonarr", "http://10.255.255.1:8989", sonarrKey))
	start := time.Now()
	rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil)
	elapsed := time.Since(start)
	msg := jsonError(t, rec, http.StatusBadGateway)
	if !strings.HasPrefix(msg, "sonarr unreachable: ") {
		t.Errorf("error = %q, want prefix \"sonarr unreachable: \"", msg)
	}
	if elapsed > 6500*time.Millisecond {
		t.Errorf("answer took %v, want at most about 5s", elapsed)
	}
}

func TestSlowUpstreamIsNotAborted(t *testing.T) {
	t.Parallel()
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		time.Sleep(6 * time.Second)
		w.Header().Set("Content-Type", "text/plain")
		_, _ = io.WriteString(w, "slow but fine")
	})
	e := newEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil)
	if rec.Code != http.StatusOK || rec.Body.String() != "slow but fine" {
		t.Errorf("status = %d, body = %q", rec.Code, rec.Body.String())
	}
}

var durationPattern = regexp.MustCompile(`(?i)duration|elapsed|\d(ns|µs|us|ms|s)\b`)

func TestLogLineShowsRequestWithoutQueryOrKeys(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNonAuthoritativeInfo)
	})
	e := newEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	e.do(http.MethodGet, "/api/i/sonarr/api/v3/series/lookup?term=needleterm&apikey="+browserQuery, nil,
		withHeader("Cookie", browserCookie),
		withHeader("Authorization", browserAuth),
		withHeader("X-Api-Key", browserKey),
	)
	log := e.logs.String()
	for _, want := range []string{"GET", "sonarr", "/api/v3/series/lookup", "203"} {
		if !strings.Contains(log, want) {
			t.Errorf("log lacks %q: %s", want, log)
		}
	}
	if !durationPattern.MatchString(log) {
		t.Errorf("log shows no duration: %s", log)
	}
	for _, bad := range []string{"needleterm", "term=", "apikey"} {
		if strings.Contains(log, bad) {
			t.Errorf("log contains query data %q: %s", bad, log)
		}
	}
}

func TestSABnzbdLogDoesNotContainQueryOrKey(t *testing.T) {
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	e.do(http.MethodGet, "/api/i/sab/api?mode=queue&output=json", nil)
	log := e.logs.String()
	for _, want := range []string{"GET", "sab", "200"} {
		if !strings.Contains(log, want) {
			t.Errorf("log lacks %q: %s", want, log)
		}
	}
	for _, bad := range []string{"mode=queue", "output=json", "apikey", sabKey} {
		if strings.Contains(log, bad) {
			t.Errorf("log contains %q: %s", bad, log)
		}
	}
}

func TestNoKeyInResponseToBrowser(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"ok":true}`)
	})
	e := newEnv(t,
		instance("sonarr", "sonarr", u.URL, sonarrKey),
		instance("sab", "sabnzbd", u.URL, sabKey),
	)
	for _, target := range []string{"/api/i/sonarr/api/v3/series", "/api/i/sab/api?mode=queue", "/api/i/nope/x", "/api/i/sonarr/../x"} {
		rec := e.do(http.MethodGet, target, nil)
		for _, s := range []string{sonarrKey, sabKey} {
			if strings.Contains(rec.Body.String(), s) || strings.Contains(fmt.Sprint(rec.Header()), s) {
				t.Errorf("%s: response contains an API key", target)
			}
		}
	}
}
