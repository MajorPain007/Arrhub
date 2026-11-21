package api_test

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/api"
	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

func diagNotices(t *testing.T, rejected func() []string) []string {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	log := slog.New(slog.NewTextHandler(&bytes.Buffer{}, nil))
	h := api.New(cfg, proxy.New(cfg, log), func() []auth.Lock { return nil }, func(*http.Request) string { return "" }, rejected, log, "test")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "http://10.0.0.1/api/diag", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body %q", rec.Code, rec.Body.String())
	}
	var out struct {
		Notices []string `json:"notices"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("body is not JSON: %v", err)
	}
	return out.Notices
}

func TestDiagRejectedHostNotices(t *testing.T) {
	notices := diagNotices(t, func() []string { return []string{"evil.example", "other.example"} })
	for _, host := range []string{"evil.example", "other.example"} {
		n := 0
		for _, s := range notices {
			if strings.Contains(s, host) {
				n++
				if !strings.Contains(s, "ARRHUB_HOSTS") {
					t.Errorf("notice %q does not name ARRHUB_HOSTS", s)
				}
			}
		}
		if n != 1 {
			t.Errorf("notices for %s = %d, want 1: %v", host, n, notices)
		}
	}
}

func TestDiagNoRejectedHostsNoNotice(t *testing.T) {
	for _, f := range []func() []string{func() []string { return nil }, func() []string { return []string{} }} {
		for _, s := range diagNotices(t, f) {
			if strings.Contains(s, "ARRHUB_HOSTS") {
				t.Errorf("unexpected notice %q", s)
			}
		}
	}
}
