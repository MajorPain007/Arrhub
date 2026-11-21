package proxy

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"syscall"
	"testing"
	"testing/synctest"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

func newTestProxy(t *testing.T, url string) *Proxy {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir(), "ARRHUB_S_TYPE=sonarr", "ARRHUB_S_URL=" + url, "ARRHUB_S_APIKEY=key"})
	if err != nil {
		t.Fatal(err)
	}
	return New(cfg, slog.New(slog.DiscardHandler))
}

func TestHangingConnectEndsAfterConnectTimeout(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := newTestProxy(t, "http://127.0.0.1:9")
		p.dialer.ControlContext = func(ctx context.Context, _, _ string, _ syscall.RawConn) error {
			<-ctx.Done()
			return ctx.Err()
		}
		start := time.Now()
		rec := httptest.NewRecorder()
		p.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/i/s/api/v3/series", nil))
		if elapsed := time.Since(start); elapsed != 5*time.Second {
			t.Errorf("gave up after %v, want 5s", elapsed)
		}
		if rec.Code != http.StatusBadGateway || !strings.Contains(rec.Body.String(), "no answer in time") {
			t.Errorf("answer = %d %s, want 502 with no answer in time", rec.Code, rec.Body.String())
		}
	})
}

func TestSlowAnswerIsNotCutByConnectTimeout(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		time.Sleep(200 * time.Millisecond)
		_, _ = io.WriteString(w, "slow but fine")
	}))
	t.Cleanup(up.Close)
	p := newTestProxy(t, up.URL)
	p.dialer.Timeout = 50 * time.Millisecond
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/i/s/api/v3/series", nil))
	if rec.Code != http.StatusOK || rec.Body.String() != "slow but fine" {
		t.Errorf("answer = %d %q, want 200 slow but fine", rec.Code, rec.Body.String())
	}
}

func TestTimeouts(t *testing.T) {
	p := New(nil, nil)
	if p.transport.ResponseHeaderTimeout != 120*time.Second {
		t.Errorf("ResponseHeaderTimeout = %v, want 120s", p.transport.ResponseHeaderTimeout)
	}
	if p.transport.TLSHandshakeTimeout != 5*time.Second {
		t.Errorf("TLSHandshakeTimeout = %v, want 5s", p.transport.TLSHandshakeTimeout)
	}
}
