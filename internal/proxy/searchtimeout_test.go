package proxy

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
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

func TestSearchTimeoutPathVariants(t *testing.T) {
	const min = time.Minute
	cases := []struct {
		name, typ, method, path string
		delay                   time.Duration
		want                    int
	}{
		{"prowlarr grab 119s", "prowlarr", "POST", "api/v1/search", 119 * time.Second, 200},
		{"prowlarr grab 121s", "prowlarr", "POST", "api/v1/search", 121 * time.Second, 502},
		{"sonarr upper case slash 14m", "sonarr", "GET", "API/V3/Release/", 14 * min, 200},
		{"sonarr upper case slash 16m", "sonarr", "GET", "API/V3/Release/", 16 * min, 502},
		{"prowlarr search subpath 119s", "prowlarr", "GET", "api/v1/search/x", 119 * time.Second, 200},
		{"prowlarr search subpath 121s", "prowlarr", "GET", "api/v1/search/x", 121 * time.Second, 502},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				p := newTypedTestProxy(t, c.typ, "http://upstream.test")
				defer slowUpstream(p, c.delay)()
				var body io.Reader
				if c.method == "POST" {
					body = strings.NewReader(`{"guid":"x","indexerId":1}`)
				}
				rec := httptest.NewRecorder()
				p.ServeHTTP(rec, httptest.NewRequest(c.method, "/api/i/x/"+c.path, body))
				if rec.Code != c.want {
					t.Fatalf("status = %d %q, want %d", rec.Code, rec.Body.String(), c.want)
				}
			})
		})
	}
}

type countingConn struct {
	net.Conn
	closed *atomic.Int32
	once   sync.Once
}

func (c *countingConn) Close() error {
	c.once.Do(func() { c.closed.Add(1) })
	return c.Conn.Close()
}

func countConnections(t *testing.T, path string) (dialed, closed int32) {
	t.Helper()
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "[]")
	}))
	defer up.Close()
	p := newTypedTestProxy(t, "sonarr", up.URL)
	var d, c atomic.Int32
	p.transport.DialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		conn, err := (&net.Dialer{}).DialContext(ctx, network, addr)
		if err != nil {
			return nil, err
		}
		d.Add(1)
		return &countingConn{Conn: conn, closed: &c}, nil
	}
	defer p.transport.CloseIdleConnections()
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/i/x/"+path, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d %q", rec.Code, rec.Body.String())
	}
	deadline := time.Now().Add(500 * time.Millisecond)
	for c.Load() < d.Load() && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	return d.Load(), c.Load()
}

func TestSearchClosesItsClonedTransportConnections(t *testing.T) {
	dialed, closed := countConnections(t, "api/v3/release?seriesId=1")
	if dialed == 0 {
		t.Fatal("search opened no connection")
	}
	if closed != dialed {
		t.Errorf("search closed %d of %d connections", closed, dialed)
	}
}

func TestOrdinaryRequestKeepsItsConnectionOpen(t *testing.T) {
	dialed, closed := countConnections(t, "api/v3/series")
	if dialed == 0 || closed != 0 {
		t.Errorf("dialed %d, closed %d, want the shared transport to keep the connection", dialed, closed)
	}
}

func loggedProxy(t *testing.T, url string) (*Proxy, *bytes.Buffer) {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir(), "ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL=" + url, "ARRHUB_X_APIKEY=key"})
	if err != nil {
		t.Fatal(err)
	}
	logs := &bytes.Buffer{}
	return New(cfg, slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))), logs
}

func levels(logs *bytes.Buffer, msg string) []string {
	var found []string
	for line := range strings.Lines(logs.String()) {
		if strings.Contains(line, `msg="`+msg+`"`) {
			found = append(found, strings.Fields(line[strings.Index(line, "level="):])[0])
		}
	}
	return found
}

func TestBrowserAbortIsLoggedAtDebug(t *testing.T) {
	started := make(chan struct{})
	release := make(chan struct{})
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		close(started)
		<-release
		_, _ = io.WriteString(w, "late")
	}))
	defer up.Close()
	defer close(release)
	p, logs := loggedProxy(t, up.URL)
	ctx, cancel := context.WithCancel(context.Background())
	req := httptest.NewRequest(http.MethodGet, "/api/i/x/api/v3/series", nil).WithContext(ctx)
	done := make(chan struct{})
	go func() {
		p.ServeHTTP(httptest.NewRecorder(), req)
		close(done)
	}()
	<-started
	cancel()
	<-done
	for _, l := range levels(logs, "instance unreachable") {
		if l != "level=DEBUG" {
			t.Errorf("aborted call logged at %s, want DEBUG", l)
		}
	}
	if len(levels(logs, "instance unreachable")) != 1 {
		t.Errorf("logged %v, want one debug entry", levels(logs, "instance unreachable"))
	}
}

func TestAnAbortedReadIsNoWarningInTheLog(t *testing.T) {
	started := make(chan struct{})
	up := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		close(started)
		<-r.Context().Done()
	}))
	defer up.Close()
	p, logs := loggedProxy(t, up.URL)
	ctx, cancel := context.WithCancel(context.Background())
	go func() {
		<-started
		cancel()
	}()
	p.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/api/i/x/api/v3/series", nil).WithContext(ctx))
	if strings.Contains(logs.String(), "level=WARN") {
		t.Errorf("log of an aborted read: %s", logs)
	}
}

func TestRefusedConnectionIsLoggedAtWarn(t *testing.T) {
	up := httptest.NewServer(http.NotFoundHandler())
	url := up.URL
	up.Close()
	p, logs := loggedProxy(t, url)
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/i/x/api/v3/series", nil))
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("status = %d, want 502", rec.Code)
	}
	if got := levels(logs, "instance unreachable"); len(got) != 1 || got[0] != "level=WARN" {
		t.Errorf("logged %v, want one WARN", got)
	}
}
