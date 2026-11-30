package api_test

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/api"
	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

type lcState struct {
	mu    sync.Mutex
	lib   string
	delay time.Duration
	stop  chan struct{}
}

func (s *lcState) set(f func(*lcState)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	f(s)
}

func lcApp(t *testing.T, typ string, st *lcState) *upstream {
	t.Helper()
	libPath, version := "/api/v3/series", "4.0.1"
	if typ == "radarr" {
		libPath, version = "/api/v3/movie", "5.1.0"
	}
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		st.mu.Lock()
		lib, delay := st.lib, st.delay
		st.mu.Unlock()
		body := ""
		switch r.URL.Path {
		case "/api/v3/system/status":
			body = `{"version":"` + version + `"}`
		case "/api/v3/health":
			body = `[]`
		case "/api/v3/queue/status":
			body = `{"totalCount":1}`
		case "/api/v3/rootfolder":
			body = `[{"path":"/data","freeSpace":7}]`
		case "/api/v3/wanted/missing":
			body = `{"totalRecords":0}`
		case libPath:
			if delay > 0 {
				select {
				case <-time.After(delay):
				case <-st.stop:
				}
			}
			body = lib
		default:
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, body)
	})
	t.Cleanup(func() { close(st.stop) })
	return u
}

func TestLibraryListAfterTheOverviewComesFromMemoryAtTheFirstProxyRequest(t *testing.T) {
	cases := []struct{ typ, key, path, list string }{
		{"sonarr", sonarrKey, "api/v3/series", ovList(ovSeries(5, 1, "Old Show", "2026-01-01T00:00:00Z"))},
		{"radarr", radarrKey, "api/v3/movie", ovList(ovMovie(1, "Old Movie", "2026-01-01T00:00:00Z"))},
	}
	for _, c := range cases {
		t.Run(c.typ, func(t *testing.T) {
			st := &lcState{lib: c.list, stop: make(chan struct{})}
			u := lcApp(t, c.typ, st)
			cfg, err := config.Load([]string{
				"ARRHUB_CONFIG_DIR=" + t.TempDir(),
				"ARRHUB_APP_TYPE=" + c.typ, "ARRHUB_APP_URL=" + u.URL, "ARRHUB_APP_APIKEY=" + c.key,
			})
			if err != nil {
				t.Fatalf("Load: %v", err)
			}
			logs := &syncBuffer{}
			log := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
			p := proxy.New(cfg, log)
			h := api.New(cfg, p, func() []auth.Lock { return []auth.Lock{} }, func(*http.Request) string { return "" }, func() []string { return nil }, log, version)
			t.Cleanup(func() {
				if strings.Contains(logs.String(), c.key) {
					t.Error("log contains the API key")
				}
			})

			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/overview", nil))
			if rec.Code != http.StatusOK {
				t.Fatalf("overview status = %d, want 200 (body %q)", rec.Code, rec.Body.String())
			}

			st.set(func(s *lcState) {
				s.lib = ovList(ovSeries(1, 9, "Newer", "2026-02-01T00:00:00Z"))
				s.delay = 2 * time.Second
			})
			r := httptest.NewRequest(http.MethodGet, "/api/i/app/"+c.path, nil)
			r.Header.Set("X-Arrhub", "1")
			rec = httptest.NewRecorder()
			start := time.Now()
			p.ServeHTTP(rec, r)
			took := time.Since(start)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200 (body %q)", rec.Code, rec.Body.String())
			}
			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
				t.Errorf("Content-Type = %q, want application/json", ct)
			}
			var got, want any
			if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
				t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
			}
			_ = json.Unmarshal([]byte(c.list), &want)
			gb, _ := json.Marshal(got)
			wb, _ := json.Marshal(want)
			if string(gb) != string(wb) {
				t.Errorf("body = %s, want the state the overview saw: %s", gb, wb)
			}
			if took > 300*time.Millisecond {
				t.Errorf("first proxy request after the overview took %v, want it answered from memory in under 300ms", took)
			}
		})
	}
}
