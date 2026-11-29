package proxy

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

func newTypedTestProxy(t *testing.T, typ, url string) *Proxy {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir(), "ARRHUB_X_TYPE=" + typ, "ARRHUB_X_URL=" + url, "ARRHUB_X_APIKEY=key"})
	if err != nil {
		t.Fatal(err)
	}
	return New(cfg, slog.New(slog.DiscardHandler))
}

type pipeListener struct {
	conns chan net.Conn
	done  chan struct{}
}

func (l *pipeListener) Accept() (net.Conn, error) {
	select {
	case c := <-l.conns:
		return c, nil
	case <-l.done:
		return nil, net.ErrClosed
	}
}

func (l *pipeListener) Close() error {
	select {
	case <-l.done:
	default:
		close(l.done)
	}
	return nil
}

func (l *pipeListener) Addr() net.Addr { return &net.TCPAddr{} }

func slowUpstream(p *Proxy, delay time.Duration) (stop func()) {
	l := &pipeListener{conns: make(chan net.Conn), done: make(chan struct{})}
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		select {
		case <-time.After(delay):
		case <-l.done:
			return
		}
		_, _ = io.WriteString(w, "payload")
	})}
	go func() { _ = srv.Serve(l) }()
	p.transport.DialContext = func(context.Context, string, string) (net.Conn, error) {
		c, s := net.Pipe()
		select {
		case l.conns <- s:
			return c, nil
		case <-l.done:
			return nil, net.ErrClosed
		}
	}
	return func() { _ = l.Close(); _ = srv.Close(); p.transport.CloseIdleConnections() }
}

func TestSearchTimeouts(t *testing.T) {
	const min = time.Minute
	cases := []struct {
		name, typ, method, path, body string
		delay                         time.Duration
		want                          int
	}{
		{"sonarr search 14m", "sonarr", "GET", "api/v3/release?seriesId=1", "", 14 * min, 200},
		{"sonarr search 16m", "sonarr", "GET", "api/v3/release?seriesId=1", "", 16 * min, 502},
		{"radarr search 14m", "radarr", "GET", "api/v3/release?movieId=1", "", 14 * min, 200},
		{"radarr search 16m", "radarr", "GET", "api/v3/release?movieId=1", "", 16 * min, 502},
		{"prowlarr search 14m", "prowlarr", "GET", "api/v1/search?query=x", "", 14 * min, 200},
		{"prowlarr search 16m", "prowlarr", "GET", "api/v1/search?query=x", "", 16 * min, 502},
		{"sonarr series 119s", "sonarr", "GET", "api/v3/series", "", 119 * time.Second, 200},
		{"sonarr series 121s", "sonarr", "GET", "api/v3/series", "", 121 * time.Second, 502},
		{"radarr movie 119s", "radarr", "GET", "api/v3/movie", "", 119 * time.Second, 200},
		{"radarr movie 121s", "radarr", "GET", "api/v3/movie", "", 121 * time.Second, 502},
		{"prowlarr indexer 119s", "prowlarr", "GET", "api/v1/indexer", "", 119 * time.Second, 200},
		{"prowlarr indexer 121s", "prowlarr", "GET", "api/v1/indexer", "", 121 * time.Second, 502},
		{"sab queue 119s", "sabnzbd", "GET", "api?mode=queue", "", 119 * time.Second, 200},
		{"sab queue 121s", "sabnzbd", "GET", "api?mode=queue", "", 121 * time.Second, 502},
		{"sonarr grab 121s", "sonarr", "POST", "api/v3/release", `{"guid":"x","indexerId":1}`, 121 * time.Second, 502},
		{"sonarr release push 121s", "sonarr", "GET", "api/v3/release/push", "", 121 * time.Second, 502},
		{"sonarr releaseprofile 121s", "sonarr", "GET", "api/v3/releaseprofile", "", 121 * time.Second, 502},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				p := newTypedTestProxy(t, c.typ, "http://upstream.test")
				defer slowUpstream(p, c.delay)()
				var body io.Reader
				if c.body != "" {
					body = strings.NewReader(c.body)
				}
				rec := httptest.NewRecorder()
				p.ServeHTTP(rec, httptest.NewRequest(c.method, "/api/i/x/"+c.path, body))
				if rec.Code != c.want {
					t.Fatalf("status = %d %q, want %d", rec.Code, rec.Body.String(), c.want)
				}
				if c.want == 200 && rec.Body.String() != "payload" {
					t.Errorf("body = %q, want payload", rec.Body.String())
				}
				if c.want == 502 && !strings.Contains(rec.Body.String(), "no answer in time") {
					t.Errorf("body = %q, want no answer in time", rec.Body.String())
				}
			})
		})
	}
}

func TestSearchTimeoutLimitIsFifteenMinutes(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := newTypedTestProxy(t, "sonarr", "http://upstream.test")
		defer slowUpstream(p, 15*time.Minute+time.Second)()
		start := time.Now()
		rec := httptest.NewRecorder()
		p.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/i/x/api/v3/release?seriesId=1", nil))
		if elapsed := time.Since(start); elapsed != 15*time.Minute {
			t.Errorf("gave up after %v, want 15m", elapsed)
		}
		if rec.Code != http.StatusBadGateway {
			t.Errorf("status = %d, want 502", rec.Code)
		}
	})
}
