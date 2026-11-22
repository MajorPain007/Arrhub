package auth_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestTokenReadScopeCannotReadLogs(t *testing.T) {
	p := newProxyEnv(t, config.ModeNone)
	_, read := p.createToken("viewer", config.ScopeRead)
	forbidden := []string{
		"/api/i/sonarr/api/v3/log",
		"/api/i/sonarr/api/v3/log?page=1&pageSize=50",
		"/api/i/sonarr/api/v3/log/file/sonarr.txt",
		"/api/i/radarr/api/v3/log",
		"/api/i/radarr/api/v3/log/file/radarr.txt",
		"/api/i/prowlarr/api/v1/log",
		"/api/i/prowlarr/api/v1/log/file/prowlarr.txt",
		"/api/i/sab/api?mode=showlog",
		"/api/i/sab/api?mode=showlog&output=json",
	}
	for _, path := range forbidden {
		code, body, reached := p.withToken(http.MethodGet, path, read)
		if code != http.StatusForbidden || !strings.Contains(body, "read token") || reached {
			t.Errorf("GET %s = %d %s, reached %v, want 403 read token", path, code, body, reached)
		}
	}
}

func TestTokenReadScopeMayReadSabWarningsLog(t *testing.T) {
	p := newProxyEnv(t, config.ModeNone)
	_, read := p.createToken("viewer", config.ScopeRead)
	code, body, reached := p.withToken(http.MethodGet, "/api/i/sab/api?mode=warnings&output=json", read)
	if code != http.StatusOK || !reached {
		t.Errorf("GET sab warnings = %d %s, reached %v, want 200", code, body, reached)
	}
}
