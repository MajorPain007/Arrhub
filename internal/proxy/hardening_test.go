package proxy_test

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

func TestTrailingSlashIsKept(t *testing.T) {
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sonarr", "sonarr", u.URL+"/base", sonarrKey))
	for target, want := range map[string]string{
		"/api/i/sonarr/api/v3/series/": "/base/api/v3/series/",
		"/api/i/sonarr/api//v3/":       "/base/api/v3/",
		"/api/i/sonarr/a/..":           "/base/",
		"/api/i/sonarr/a/../":          "/base/",
		"/api/i/sonarr/":               "/base/",
	} {
		if rec := e.do(http.MethodGet, target, nil); rec.Code != http.StatusOK {
			t.Fatalf("%s: status = %d, want 200", target, rec.Code)
		}
		if got := u.last(t).path; got != want {
			t.Errorf("%s: upstream path = %q, want %q", target, got, want)
		}
	}
}

func TestOnlyFailuresAreLoggedAtInfo(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/denied") {
			w.WriteHeader(http.StatusUnauthorized)
		}
	})
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	for _, in := range []config.Instance{instance("sonarr", "sonarr", u.URL, sonarrKey), instance("down", "radarr", closedURL(t), radarrKey)} {
		if err := cfg.Add(in); err != nil {
			t.Fatalf("Add: %v", err)
		}
	}
	logs := &bytes.Buffer{}
	p := proxy.New(cfg, slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelInfo})))
	for target, logged := range map[string]bool{
		"/api/i/sonarr/api/v3/series": false,
		"/api/i/sonarr/api/denied":    true,
		"/api/i/down/api/v3/movie":    true,
		"/api/i/nope/x":               true,
		"/api/i/sonarr/../x":          true,
	} {
		logs.Reset()
		p.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, target, nil))
		if got := logs.Len() > 0; got != logged {
			t.Errorf("%s: logged at info = %v, want %v (%s)", target, got, logged, logs.String())
		}
	}
}
