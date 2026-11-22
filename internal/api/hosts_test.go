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
	return diagNoticesFrom(t, "", rejected)
}

func diagNoticesFrom(t *testing.T, remote string, rejected func() []string, kv ...string) []string {
	t.Helper()
	cfg, err := config.Load(append([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()}, kv...))
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	log := slog.New(slog.NewTextHandler(&bytes.Buffer{}, nil))
	h := api.New(cfg, proxy.New(cfg, log), func() []auth.Lock { return nil }, func(*http.Request) string { return "" }, rejected, log, "test")
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "http://10.0.0.1/api/diag", nil)
	if remote != "" {
		req.RemoteAddr = remote
	}
	h.ServeHTTP(rec, req)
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

func proxyHintIn(notices []string) bool {
	for _, s := range notices {
		if strings.Contains(s, "ARRHUB_TRUSTED_PROXIES") {
			return true
		}
	}
	return false
}

func TestDiagNamesADockerNetworkSenderWithoutTrustedProxies(t *testing.T) {
	notices := diagNoticesFrom(t, "172.18.0.5:4000", func() []string { return nil })
	if !proxyHintIn(notices) {
		t.Fatalf("notices = %v, want the hint about ARRHUB_TRUSTED_PROXIES", notices)
	}
	for _, s := range notices {
		if strings.Contains(s, "ARRHUB_TRUSTED_PROXIES") && !strings.Contains(s, "172.18.0.5") {
			t.Errorf("notice %q does not name the sender", s)
		}
	}
}

func TestDiagStaysQuietAboutDockerNetworksWithTrustedProxies(t *testing.T) {
	notices := diagNoticesFrom(t, "172.18.0.5:4000", func() []string { return nil }, "ARRHUB_TRUSTED_PROXIES=172.18.0.0/16")
	if proxyHintIn(notices) {
		t.Errorf("notices = %v, want no hint when trusted proxies are set", notices)
	}
}

func TestDiagStaysQuietForSendersOutsideDockerNetworks(t *testing.T) {
	notices := diagNoticesFrom(t, "192.168.1.20:4000", func() []string { return nil })
	if proxyHintIn(notices) {
		t.Errorf("notices = %v, want no hint for a sender outside the Docker networks", notices)
	}
}
