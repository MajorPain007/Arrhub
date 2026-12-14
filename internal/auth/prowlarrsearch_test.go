package auth_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestReadTokenCannotSearchGrabOrDownloadThroughProwlarr(t *testing.T) {
	p := newProxyEnv(t, config.ModeNone)
	_, read := p.createToken("viewer", config.ScopeRead)
	_, full := p.createToken("full", config.ScopeFull)
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/api/i/prowlarr/api/v1/search?query=x&type=search"},
		{http.MethodGet, "/api/i/prowlarr/api/v1/search"},
		{http.MethodPost, "/api/i/prowlarr/api/v1/search"},
		{http.MethodPost, "/api/i/prowlarr/api/v1/search/bulk"},
		{http.MethodGet, "/api/i/prowlarr/api/v1/indexer/1/newznab?t=search&q=x"},
		{http.MethodGet, "/api/i/prowlarr/api/v1/indexer/1/download?link=x&file=y"},
		{http.MethodGet, "/api/i/prowlarr/api/v1/indexer/1/api?t=search&q=x"},
		{http.MethodGet, "/api/i/prowlarr/api/v1/Indexer/1/Newznab?t=search&q=x"},
		{http.MethodGet, "/api/i/prowlarr/1/download?link=x&file=y"},
		{http.MethodGet, "/api/i/prowlarr/1/api?t=search&q=x"},
	} {
		code, body, reached := p.withToken(c.method, c.path, read)
		if code != http.StatusForbidden || !strings.Contains(body, "read token") || reached {
			t.Errorf("read token %s %s = %d %s, reached %v, want 403 read token", c.method, c.path, code, body, reached)
		}
	}
	for _, path := range []string{"/api/i/prowlarr/api/v1/indexer", "/api/i/prowlarr/api/v1/indexer/1", "/api/i/prowlarr/api/v1/indexerstats", "/api/i/prowlarr/api/v1/history"} {
		if code, body, reached := p.withToken(http.MethodGet, path, read); code != http.StatusOK || !reached {
			t.Errorf("read token GET %s = %d %s, reached %v, want 200", path, code, body, reached)
		}
	}
	if code, body, reached := p.withToken(http.MethodPost, "/api/i/prowlarr/api/v1/search", full); code != http.StatusOK || !reached {
		t.Errorf("full token POST search = %d %s, reached %v, want 200", code, body, reached)
	}
}
