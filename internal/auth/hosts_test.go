package auth_test

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
)

type hostEnv struct {
	h    http.Handler
	logs *bytes.Buffer
	hits *atomic.Int32
}

func newHostEnv(t *testing.T, kv ...string) *hostEnv {
	t.Helper()
	cfg, err := config.Load(append([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()}, kv...))
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	logs := &bytes.Buffer{}
	a := auth.New(cfg, slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	hits := &atomic.Int32{}
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusOK)
	})
	return &hostEnv{h: a.Middleware(next), logs: logs, hits: hits}
}

func (e *hostEnv) send(method, path, host string, hdr map[string]string) (*httptest.ResponseRecorder, bool) {
	e.hits.Store(0)
	r := httptest.NewRequest(method, "http://placeholder.invalid"+path, nil)
	r.Host = host
	if method != http.MethodGet {
		r.Header.Set("X-Arrhub", "1")
	}
	for k, v := range hdr {
		r.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, r)
	return rec, e.hits.Load() > 0
}

func (e *hostEnv) rejected() int { return strings.Count(e.logs.String(), "ARRHUB_HOSTS") }

func TestHostAllowed(t *testing.T) {
	e := newHostEnv(t, "ARRHUB_HOSTS=arrhub.example.com, NAS.local.")
	hosts := []string{
		"192.168.1.5:9797", "192.168.1.5", "[::1]:9797", "[::1]", "[fd00::5]", "10.0.0.1", "127.0.0.1:80",
		"localhost", "localhost:9797", "LOCALHOST:9797", "LocalHost",
		"arrhub.example.com", "arrhub.example.com:443", "ARRHUB.example.com.:443", "nas.local", "NAS.LOCAL:8080", "nas.local.",
	}
	for _, h := range hosts {
		t.Run(h, func(t *testing.T) {
			rec, reached := e.send(http.MethodGet, "/", h, nil)
			if rec.Code != http.StatusOK || !reached {
				t.Errorf("Host %q: status %d reached=%v, want 200 and reached", h, rec.Code, reached)
			}
		})
	}
	if n := e.rejected(); n != 0 {
		t.Errorf("%d rejected hosts in the log, want none", n)
	}
}

func TestHostRejected(t *testing.T) {
	e := newHostEnv(t, "ARRHUB_HOSTS=arrhub.example.com")
	hosts := []string{"evil.example", "evil.example:9797", "localhost.evil.example", "x.arrhub.example.com", "arrhub.example.com.evil.example", "arrhub.local", ""}
	for _, h := range hosts {
		t.Run(h, func(t *testing.T) {
			rec, reached := e.send(http.MethodGet, "/", h, nil)
			if rec.Code != http.StatusForbidden || reached {
				t.Fatalf("Host %q: status %d reached=%v, want 403 and not reached", h, rec.Code, reached)
			}
			var body struct {
				Error string `json:"error"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
				t.Fatalf("body is not JSON: %q", rec.Body.String())
			}
			if !strings.Contains(body.Error, "ARRHUB_HOSTS") {
				t.Errorf("error %q does not name ARRHUB_HOSTS", body.Error)
			}
			if name := strings.ToLower(strings.TrimSuffix(strings.Split(h, ":")[0], ".")); name != "" && !strings.Contains(strings.ToLower(body.Error), name) {
				t.Errorf("error %q does not contain host %q", body.Error, name)
			}
		})
	}
}

func TestHostRejectedWithoutConfig(t *testing.T) {
	e := newHostEnv(t)
	rec, reached := e.send(http.MethodGet, "/", "arrhub.example.com", nil)
	if rec.Code != http.StatusForbidden || reached {
		t.Errorf("status %d reached=%v, want 403 and not reached", rec.Code, reached)
	}
	rec, reached = e.send(http.MethodGet, "/", "192.168.1.5:9797", nil)
	if rec.Code != http.StatusOK || !reached {
		t.Errorf("IP host: status %d reached=%v, want 200", rec.Code, reached)
	}
}

func TestHostRejectedAllPathsAndMethods(t *testing.T) {
	e := newHostEnv(t)
	for _, m := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete} {
		for _, p := range []string{"/", "/api/auth/status", "/api/auth/login", "/api/instances", "/app/sonarr/api/v3/system/status", "/assets/app.js"} {
			rec, reached := e.send(m, p, "evil.example", nil)
			if rec.Code != http.StatusForbidden || reached {
				t.Errorf("%s %s: status %d reached=%v, want 403 and not reached", m, p, rec.Code, reached)
			}
		}
	}
}

func TestHostHealthzExempt(t *testing.T) {
	e := newHostEnv(t)
	rec, reached := e.send(http.MethodGet, "/healthz", "evil.example", nil)
	if rec.Code != http.StatusOK || !reached {
		t.Errorf("status %d reached=%v, want 200 and reached", rec.Code, reached)
	}
	if n := e.rejected(); n != 0 {
		t.Errorf("%d rejected hosts in the log, want none", n)
	}
}

func TestHostRejectedWithSession(t *testing.T) {
	for _, mode := range proxyModes {
		t.Run(mode, func(t *testing.T) {
			p := newProxyEnv(t, mode)
			for host, want := range map[string]int{"evil.example": http.StatusForbidden, "10.0.0.1:9797": http.StatusOK} {
				p.hits.Store(0)
				rec := p.do(http.MethodGet, "/app/sonarr/api/v3/system/status", nil, withCookie(p.cookie), withHeader("Sec-Fetch-Site", "same-origin"), func(r *http.Request) { r.Host = host })
				p.want(rec, want)
				if reached := p.hits.Load() > 0; reached != (want == http.StatusOK) {
					t.Errorf("Host %s: instance reached = %v", host, reached)
				}
				p.want(p.do(http.MethodGet, "/api/instances", nil, withCookie(p.cookie), func(r *http.Request) { r.Host = host }), want)
			}
		})
	}
}

func TestRejectedHostsListAndLog(t *testing.T) {
	e := newHostEnv(t)
	e.send(http.MethodGet, "/", "Evil.Example.:9797", nil)
	e.send(http.MethodGet, "/api/instances", "evil.example", nil)
	e.send(http.MethodPost, "/api/auth/login", "evil.example:1", nil)
	e.send(http.MethodGet, "/", "another.example", nil)
	logs := e.logs.String()
	if n := strings.Count(logs, "ARRHUB_HOSTS"); n != 2 {
		t.Errorf("log mentions ARRHUB_HOSTS %d times, want 2 (one per host):\n%s", n, logs)
	}
	for _, line := range strings.Split(logs, "\n") {
		if strings.Contains(line, "ARRHUB_HOSTS") {
			if !strings.Contains(line, "level=WARN") {
				t.Errorf("line is not WARN: %s", line)
			}
			if !strings.Contains(line, "evil.example") && !strings.Contains(line, "another.example") {
				t.Errorf("line does not contain the host: %s", line)
			}
		}
	}
}

func TestRejectedHostsLimit(t *testing.T) {
	e := newHostEnv(t)
	for i := range 30 {
		e.send(http.MethodGet, "/", "h"+strconv.Itoa(100+i)+".example", nil)
	}
	if n := e.rejected(); n != 20 {
		t.Errorf("%d rejected hosts in the log, want 20", n)
	}
}

func TestRejectedHostNameIsShortened(t *testing.T) {
	e := newHostEnv(t)
	long := strings.Repeat("a", 5000) + ".example"
	rec, _ := e.send(http.MethodGet, "/", long, nil)
	if rec.Code != http.StatusForbidden || rec.Body.Len() > 1000 {
		t.Errorf("status %d, body %d bytes, want 403 with a short body", rec.Code, rec.Body.Len())
	}
	if n := strings.Count(e.logs.String(), "a"); n < 253 || e.logs.Len() > 1000 {
		t.Errorf("log has %d bytes, want the name shortened", e.logs.Len())
	}
}
