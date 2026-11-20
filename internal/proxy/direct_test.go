package proxy

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestIgnoresProxyFromEnvironment(t *testing.T) {
	var proxied atomic.Int32
	envProxy := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { proxied.Add(1) }))
	t.Cleanup(envProxy.Close)
	for _, k := range []string{"HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy"} {
		t.Setenv(k, envProxy.URL)
	}
	t.Setenv("NO_PROXY", "")
	t.Setenv("no_proxy", "")
	cfg, err := config.Load([]string{
		"ARRHUB_CONFIG_DIR=" + t.TempDir(),
		"ARRHUB_UP_TYPE=sonarr",
		"ARRHUB_UP_URL=http://upstream.invalid",
		"ARRHUB_UP_APIKEY=sk-up-0123456789abcdef",
	})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	rec := httptest.NewRecorder()
	New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil))).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/i/up/api/v3/series", nil))
	if n := proxied.Load(); n != 0 {
		t.Errorf("environment proxy received %d request(s), want a direct connection", n)
	}
	if rec.Code != http.StatusBadGateway {
		t.Errorf("status = %d, want 502 for the unresolvable host", rec.Code)
	}
}
