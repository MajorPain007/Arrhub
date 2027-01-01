package auth_test

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
)

type proxyEnv struct {
	*env
	hits   *atomic.Int32
	cookie *http.Cookie
}

func newProxyEnv(t *testing.T, mode string) *proxyEnv {
	t.Helper()
	dir := t.TempDir()
	cfg, err := config.Load([]string{
		"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + dir,
		"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=http://sonarr:8989", "ARRHUB_SONARR_APIKEY=sonarrkey",
		"ARRHUB_RADARR_TYPE=radarr", "ARRHUB_RADARR_URL=http://radarr:7878", "ARRHUB_RADARR_APIKEY=radarrkey",
		"ARRHUB_SAB_TYPE=sabnzbd", "ARRHUB_SAB_URL=http://sab:8080", "ARRHUB_SAB_APIKEY=sabkey",
		"ARRHUB_PROWLARR_TYPE=prowlarr", "ARRHUB_PROWLARR_URL=http://prowlarr:9696", "ARRHUB_PROWLARR_APIKEY=prowlarrkey",
	})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	hits := &atomic.Int32{}
	logs := &bytes.Buffer{}
	a := auth.New(cfg, slog.New(slog.NewTextHandler(logs, nil)))
	mux := http.NewServeMux()
	mux.Handle("/api/auth/", a.Handler())
	mux.HandleFunc("/api/instances", ok200)
	mux.HandleFunc(auth.OriginalPrefix, func(w http.ResponseWriter, _ *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("/", ok200)
	e := &env{t: t, dir: dir, cfg: cfg, h: a.Middleware(mux), logs: logs}
	p := &proxyEnv{env: e, hits: hits}
	switch mode {
	case config.ModeNone:
		if err := cfg.SetAuth(config.Auth{Mode: config.ModeNone}); err != nil {
			t.Fatal(err)
		}
	default:
		p.cookie = e.mustSession(e.setup("admin", password), http.StatusNoContent)
	}
	return p
}

func (p *proxyEnv) send(method, path string, headers map[string]string, withSession bool) (*httptest.ResponseRecorder, bool) {
	p.t.Helper()
	p.hits.Store(0)
	opts := []func(*http.Request){without("X-Arrhub")}
	if withSession {
		opts = append(opts, withCookie(p.cookie))
	}
	for k, v := range headers {
		opts = append(opts, withHeader(k, v))
	}
	rec := p.do(method, path, nil, opts...)
	return rec, p.hits.Load() > 0
}

var proxyModes = []string{config.ModeLocal, config.ModeNone}

type guardCase struct {
	name    string
	method  string
	path    string
	headers map[string]string
	want    int
}

func runGuardCases(t *testing.T, cases []guardCase) {
	t.Helper()
	for _, mode := range proxyModes {
		t.Run(mode, func(t *testing.T) {
			p := newProxyEnv(t, mode)
			for _, c := range cases {
				t.Run(c.name, func(t *testing.T) {
					p.t = t
					rec, reached := p.send(c.method, c.path, c.headers, true)
					if rec.Code != c.want {
						t.Errorf("status = %d, want %d, body %q", rec.Code, c.want, rec.Body.String())
					}
					wantReached := c.want == http.StatusOK
					if reached != wantReached {
						t.Errorf("instance reached = %v, want %v", reached, wantReached)
					}
				})
			}
		})
	}
}

func hdr(kv ...string) map[string]string {
	m := map[string]string{}
	for i := 0; i < len(kv); i += 2 {
		m[kv[i]] = kv[i+1]
	}
	return m
}

func TestOwnEndpointsStayReachableByGet(t *testing.T) {
	for _, mode := range proxyModes {
		t.Run(mode, func(t *testing.T) {
			p := newProxyEnv(t, mode)
			rec, reached := p.send(http.MethodGet, "/api/instances", nil, true)
			if rec.Code != http.StatusOK {
				t.Errorf("status = %d, want 200, body %q", rec.Code, rec.Body.String())
			}
			if reached {
				t.Error("instance handler reached by /api/instances")
			}
		})
	}
}

func TestOriginalOnlyFromTheInterface(t *testing.T) {
	runGuardCases(t, []guardCase{
		{"own frame", http.MethodGet, "/app/sonarr/", hdr("Sec-Fetch-Site", "same-origin", "Sec-Fetch-Dest", "iframe"), http.StatusOK},
		{"own write without X-Arrhub", http.MethodPut, "/app/sonarr/api/v3/series/1", hdr("Sec-Fetch-Site", "same-origin"), http.StatusOK},
		{"own socket by origin", http.MethodGet, "/app/sonarr/signalr/messages", hdr("Origin", "http://"+host), http.StatusOK},
		{"foreign site", http.MethodGet, "/app/sonarr/", hdr("Sec-Fetch-Site", "cross-site"), http.StatusForbidden},
		{"sister site", http.MethodGet, "/app/sonarr/", hdr("Sec-Fetch-Site", "same-site"), http.StatusForbidden},
		{"foreign write", http.MethodPost, "/app/sonarr/api/v3/command", hdr("Sec-Fetch-Site", "cross-site"), http.StatusForbidden},
		{"foreign socket", http.MethodGet, "/app/sonarr/signalr/messages", hdr("Origin", "http://evil.example"), http.StatusForbidden},
		{"no origin at all", http.MethodGet, "/app/sonarr/", nil, http.StatusForbidden},
		{"climbing path", http.MethodGet, "/app/sonarr/../radarr/", hdr("Sec-Fetch-Site", "same-origin"), http.StatusBadRequest},
	})
}

func TestOriginalNeedsALogin(t *testing.T) {
	p := newProxyEnv(t, config.ModeLocal)
	for _, headers := range []map[string]string{
		hdr("Sec-Fetch-Site", "same-origin"),
		hdr("Sec-Fetch-Site", "same-origin", "Authorization", "Bearer ah_something"),
	} {
		if rec, reached := p.send(http.MethodGet, "/app/sonarr/", headers, false); rec.Code != http.StatusUnauthorized || reached {
			t.Errorf("%v: status = %d, reached = %v, want 401 and not reached", headers, rec.Code, reached)
		}
	}
}
