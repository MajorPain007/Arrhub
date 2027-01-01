package auth_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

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
	mux.Handle("/api/tokens", a.Handler())
	mux.Handle("/api/tokens/", a.Handler())
	mux.HandleFunc("/api/instances", ok200)
	mux.HandleFunc("/api/i/", func(w http.ResponseWriter, _ *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc(auth.OriginalPrefix, func(w http.ResponseWriter, _ *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("/api/diag", func(w http.ResponseWriter, r *http.Request) {
		if auth.ReadOnly(r) {
			w.Header().Set("X-Read-Only", "1")
		}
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

func TestProxyRejectsNonSameOriginFetchSite(t *testing.T) {
	var cases []guardCase
	paths := map[string]string{"sab": "/api/i/sab/api?mode=pause", "sonarr": "/api/i/sonarr/api/v3/series"}
	for _, site := range []string{"cross-site", "same-site", "none"} {
		for pn, path := range paths {
			for _, m := range []string{http.MethodGet, http.MethodHead, http.MethodOptions} {
				cases = append(cases,
					guardCase{site + "/" + pn + "/" + m, m, path, hdr("Sec-Fetch-Site", site), http.StatusForbidden},
					guardCase{site + "/" + pn + "/" + m + "/with-header", m, path, hdr("Sec-Fetch-Site", site, "X-Arrhub", "1"), http.StatusForbidden},
				)
			}
			cases = append(cases,
				guardCase{site + "/" + pn + "/POST/with-header", http.MethodPost, path, hdr("Sec-Fetch-Site", site, "X-Arrhub", "1"), http.StatusForbidden},
				guardCase{site + "/" + pn + "/websocket", http.MethodGet, path, hdr(
					"Sec-Fetch-Site", site, "Connection", "Upgrade", "Upgrade", "websocket",
					"Sec-Fetch-Mode", "websocket", "Sec-Fetch-Dest", "websocket"), http.StatusForbidden},
				guardCase{site + "/" + pn + "/websocket/with-header", http.MethodGet, path, hdr(
					"Sec-Fetch-Site", site, "X-Arrhub", "1", "Connection", "Upgrade", "Upgrade", "websocket",
					"Sec-Fetch-Mode", "websocket", "Sec-Fetch-Dest", "websocket"), http.StatusForbidden},
			)
		}
		cases = append(cases, guardCase{site + "/image-of-cover", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Sec-Fetch-Site", site, "Sec-Fetch-Dest", "image"), http.StatusForbidden})
	}
	runGuardCases(t, cases)
}

func TestProxyNeedsHeaderWhenSameOriginOrUnknownSite(t *testing.T) {
	var cases []guardCase
	targets := map[string]string{"sab": "/api/i/sab/api?mode=pause", "sonarr": "/api/i/sonarr/api/v3/series"}
	sites := map[string]map[string]string{
		"same-origin":       hdr("Sec-Fetch-Site", "same-origin"),
		"no-fetch-metadata": {},
	}
	for sn, base := range sites {
		for tn, path := range targets {
			for _, m := range []string{http.MethodGet, http.MethodHead, http.MethodOptions, http.MethodPost} {
				with := hdr("X-Arrhub", "1")
				for k, v := range base {
					with[k] = v
				}
				without := hdr()
				for k, v := range base {
					without[k] = v
				}
				cases = append(cases,
					guardCase{sn + "/" + tn + "/" + m + "/with-header", m, path, with, http.StatusOK},
					guardCase{sn + "/" + tn + "/" + m + "/without-header", m, path, without, http.StatusForbidden},
				)
			}
		}
	}
	runGuardCases(t, cases)
}

func TestProxyImageExemptionIsNarrow(t *testing.T) {
	img := hdr("Sec-Fetch-Site", "same-origin", "Sec-Fetch-Dest", "image")
	with := func(k, v string) map[string]string {
		m := hdr()
		for kk, vv := range img {
			m[kk] = vv
		}
		m[k] = v
		return m
	}
	cases := []guardCase{
		{"sonarr cover with query", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg?lastWrite=638000000000000000", img, http.StatusOK},
		{"radarr cover", http.MethodGet, "/api/i/radarr/MediaCover/5/fanart.jpg", img, http.StatusOK},
		{"sonarr cover HEAD", http.MethodHead, "/api/i/sonarr/MediaCover/1/poster.jpg", img, http.StatusOK},
		{"radarr cover HEAD", http.MethodHead, "/api/i/radarr/MediaCover/5/fanart.jpg", img, http.StatusOK},
		{"sab pause as image", http.MethodGet, "/api/i/sab/api?mode=pause", img, http.StatusForbidden},
		{"sonarr series as image", http.MethodGet, "/api/i/sonarr/api/v3/series", img, http.StatusForbidden},
		{"radarr movie as image", http.MethodGet, "/api/i/radarr/api/v3/movie", img, http.StatusForbidden},
		{"MediaCoverX", http.MethodGet, "/api/i/sonarr/MediaCoverX/1.jpg", img, http.StatusForbidden},
		{"MediaCover without subpath", http.MethodGet, "/api/i/sonarr/MediaCover", img, http.StatusForbidden},
		{"MediaCover with slash only", http.MethodGet, "/api/i/sonarr/MediaCover/", img, http.StatusForbidden},
		{"backslash in path", http.MethodGet, "/api/i/sonarr/MediaCover/1/a%5Cb.jpg", img, http.StatusForbidden},
		{"space in path", http.MethodGet, "/api/i/sonarr/MediaCover/1/a%20b.jpg", img, http.StatusForbidden},
		{"MediaCover on sab", http.MethodGet, "/api/i/sab/MediaCover/1/poster.jpg", img, http.StatusForbidden},
		{"MediaCover on prowlarr", http.MethodGet, "/api/i/prowlarr/MediaCover/1/poster.jpg", img, http.StatusForbidden},
		{"same-site image", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", with("Sec-Fetch-Site", "same-site"), http.StatusForbidden},
		{"cross-site image", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", with("Sec-Fetch-Site", "cross-site"), http.StatusForbidden},
		{"document dest", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", with("Sec-Fetch-Dest", "document"), http.StatusForbidden},
		{"empty dest", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", with("Sec-Fetch-Dest", "empty"), http.StatusForbidden},
		{"no dest", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Sec-Fetch-Site", "same-origin"), http.StatusForbidden},
		{"no fetch metadata", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr(), http.StatusForbidden},
		{"POST cover as image", http.MethodPost, "/api/i/sonarr/MediaCover/1/poster.jpg", img, http.StatusForbidden},
		{"PUT cover as image", http.MethodPut, "/api/i/radarr/MediaCover/5/fanart.jpg", img, http.StatusForbidden},
		{"DELETE cover as image", http.MethodDelete, "/api/i/radarr/MediaCover/5/fanart.jpg", img, http.StatusForbidden},
	}
	runGuardCases(t, cases)
}

func TestProxyBearerTokensAreExempt(t *testing.T) {
	for _, mode := range proxyModes {
		t.Run(mode, func(t *testing.T) {
			p := newProxyEnv(t, mode)
			for _, tok := range []struct{ id, scope, secret string }{
				{"t-full", config.ScopeFull, "full-secret-0123456789"},
				{"t-read", config.ScopeRead, "read-secret-0123456789"},
			} {
				sum := sha256.Sum256([]byte(tok.secret))
				if err := p.cfg.AddToken(config.Token{ID: tok.id, Name: tok.id, Scope: tok.scope, Hash: hex.EncodeToString(sum[:]), Created: time.Now().UTC()}); err != nil {
					t.Fatal(err)
				}
			}
			cases := []struct {
				name, secret, path string
			}{
				{"full token pause", "full-secret-0123456789", "/api/i/sab/api?mode=pause"},
				{"read token queue", "read-secret-0123456789", "/api/i/sonarr/api/v3/queue"},
			}
			for _, c := range cases {
				t.Run(c.name, func(t *testing.T) {
					p.t = t
					rec, reached := p.send(http.MethodGet, c.path, hdr("Authorization", "Bearer "+c.secret), false)
					if rec.Code != http.StatusOK || !reached {
						t.Errorf("status = %d, reached = %v, want 200 and reached, body %q", rec.Code, reached, rec.Body.String())
					}
				})
			}
		})
	}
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

func TestProxyRejectionIsJSONNamingTheHeader(t *testing.T) {
	for _, mode := range proxyModes {
		t.Run(mode, func(t *testing.T) {
			p := newProxyEnv(t, mode)
			for name, h := range map[string]map[string]string{
				"cross-site":       hdr("Sec-Fetch-Site", "cross-site"),
				"missing header":   hdr(),
				"same-origin only": hdr("Sec-Fetch-Site", "same-origin"),
			} {
				t.Run(name, func(t *testing.T) {
					p.t = t
					rec, reached := p.send(http.MethodGet, "/api/i/sab/api?mode=pause", h, true)
					if rec.Code != http.StatusForbidden || reached {
						t.Fatalf("status = %d, reached = %v, want 403 and not reached", rec.Code, reached)
					}
					if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
						t.Errorf("Content-Type = %q, want application/json", ct)
					}
					if msg := p.errorMessage(rec); !strings.Contains(msg, "X-Arrhub") {
						t.Errorf("message %q does not name the header X-Arrhub", msg)
					}
				})
			}
		})
	}
}

func TestProxyGuardEdgeCases(t *testing.T) {
	img := hdr("Sec-Fetch-Site", "same-origin", "Sec-Fetch-Dest", "image")
	runGuardCases(t, []guardCase{
		{"MediaCover not at the start", http.MethodGet, "/api/i/sonarr/api/v3/x/MediaCover/1.jpg", img, http.StatusForbidden},
		{"OPTIONS cover as image", http.MethodOptions, "/api/i/sonarr/MediaCover/1/poster.jpg", img, http.StatusForbidden},
		{"image dest without site", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Sec-Fetch-Dest", "image"), http.StatusForbidden},
		{"X-Arrhub 0", http.MethodGet, "/api/i/sab/api?mode=pause", hdr("Sec-Fetch-Site", "same-origin", "X-Arrhub", "0"), http.StatusForbidden},
		{"double slash before api", http.MethodGet, "//api/i/sab/api?mode=pause", hdr("Sec-Fetch-Site", "same-site"), http.StatusForbidden},
		{"double slash inside", http.MethodGet, "/api//i/sab/api?mode=pause", hdr("Sec-Fetch-Site", "cross-site"), http.StatusForbidden},
		{"dot segment", http.MethodGet, "/api/./i/sab/api?mode=pause", hdr(), http.StatusForbidden},
		{"dot dot out of cover", http.MethodGet, "/api/i/sonarr/MediaCover/../api/v3/series", img, http.StatusForbidden},
	})
}

func TestProxyImageWithoutFetchMetadataNeedsOwnReferer(t *testing.T) {
	own := "http://" + host + "/#/library/sonarr"
	runGuardCases(t, []guardCase{
		{"cover with own referer", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg?lastWrite=1", hdr("Referer", own), http.StatusOK},
		{"cover HEAD with own referer", http.MethodHead, "/api/i/radarr/MediaCover/5/fanart.jpg", hdr("Referer", own), http.StatusOK},
		{"sab pause with own referer", http.MethodGet, "/api/i/sab/api?mode=pause", hdr("Referer", own), http.StatusForbidden},
		{"series with own referer", http.MethodGet, "/api/i/sonarr/api/v3/series", hdr("Referer", own), http.StatusForbidden},
		{"cover on sab with own referer", http.MethodGet, "/api/i/sab/MediaCover/1/poster.jpg", hdr("Referer", own), http.StatusForbidden},
		{"POST cover with own referer", http.MethodPost, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", own), http.StatusForbidden},
		{"OPTIONS cover with own referer", http.MethodOptions, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", own), http.StatusForbidden},
		{"cover with foreign referer", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", "http://evil.example/"), http.StatusForbidden},
		{"cover with look-alike referer", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", "http://"+host+".evil.example/"), http.StatusForbidden},
		{"cover with other port referer", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", "http://"+host+":8989/"), http.StatusForbidden},
		{"cover with user info referer", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", "http://"+host+"@evil.example/"), http.StatusForbidden},
		{"cover with broken referer", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", "http://%zz/"), http.StatusForbidden},
		{"cover without referer", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr(), http.StatusForbidden},
		{"cover with own referer but cross-site", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", own, "Sec-Fetch-Site", "cross-site", "Sec-Fetch-Dest", "image"), http.StatusForbidden},
		{"cover with own referer but same-origin fetch", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", hdr("Referer", own, "Sec-Fetch-Site", "same-origin", "Sec-Fetch-Dest", "empty"), http.StatusForbidden},
	})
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
