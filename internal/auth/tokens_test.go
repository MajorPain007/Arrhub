package auth_test

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

func (p *proxyEnv) createToken(name, scope string) (id, secret string) {
	p.t.Helper()
	rec := p.do(http.MethodPost, "/api/tokens", fields{"name": name, "scope": scope}, withCookie(p.cookie))
	p.want(rec, http.StatusCreated)
	var v struct{ ID, Token string }
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil || v.ID == "" || v.Token == "" {
		p.t.Fatalf("creation answer %q: %v", rec.Body.String(), err)
	}
	return v.ID, v.Token
}

func (p *proxyEnv) withToken(method, path, secret string) (int, string, bool) {
	p.t.Helper()
	rec, reached := p.send(method, path, hdr("Authorization", "Bearer "+secret), false)
	return rec.Code, rec.Body.String(), reached
}

func TestTokenCreateValidation(t *testing.T) {
	p := newProxyEnv(t, config.ModeLocal)
	for name, f := range map[string]fields{
		"empty name":    {"name": "", "scope": "read"},
		"name too long": {"name": strings.Repeat("ä", 65), "scope": "read"},
		"unknown scope": {"name": "x", "scope": "admin"},
		"missing scope": {"name": "x"},
		"empty scope":   {"name": "x", "scope": ""},
	} {
		t.Run(name, func(t *testing.T) {
			p.t = t
			p.want(p.do(http.MethodPost, "/api/tokens", f, withCookie(p.cookie)), http.StatusBadRequest)
		})
	}
	p.t = t
	p.createToken(strings.Repeat("ä", 64), config.ScopeFull)
	p.createToken("x", config.ScopeRead)
	if n := len(p.cfg.Tokens()); n != 2 {
		t.Errorf("%d tokens stored, want 2", n)
	}
	p.want(p.do(http.MethodPost, "/api/tokens", fields{"name": "x", "scope": "read"}), http.StatusUnauthorized)
	p.want(p.do(http.MethodPost, "/api/tokens", fields{"name": "x", "scope": "read"}, withCookie(p.cookie), without("X-Arrhub")), http.StatusForbidden)
	p.want(p.do(http.MethodGet, "/api/tokens", nil), http.StatusUnauthorized)
}

func TestTokenListAndRevoke(t *testing.T) {
	p := newProxyEnv(t, config.ModeLocal)
	firstID, first := p.createToken("first", config.ScopeFull)
	tmpID, tmp := p.createToken("tmp", config.ScopeFull)
	if code, _, reached := p.withToken(http.MethodGet, "/api/i/sab/api?mode=pause", tmp); code != http.StatusOK || !reached {
		t.Fatalf("fresh token = %d, want 200", code)
	}
	p.want(p.do(http.MethodDelete, "/api/tokens/nope", nil, withCookie(p.cookie)), http.StatusNotFound)
	p.want(p.do(http.MethodDelete, "/api/tokens/"+tmpID, nil, withCookie(p.cookie)), http.StatusNoContent)
	if code, _, reached := p.withToken(http.MethodGet, "/api/i/sab/api?mode=pause", tmp); code != http.StatusUnauthorized || reached {
		t.Errorf("revoked token = %d, reached %v, want 401", code, reached)
	}
	if code, _, _ := p.withToken(http.MethodGet, "/api/i/sab/api?mode=pause", first); code != http.StatusOK {
		t.Errorf("other token after revoke = %d, want 200", code)
	}
	list := p.do(http.MethodGet, "/api/tokens", nil, withCookie(p.cookie))
	p.want(list, http.StatusOK)
	if b := list.Body.String(); strings.Contains(b, tmpID) || !strings.Contains(b, firstID) || strings.Contains(b, first) || strings.Contains(b, `"token"`) {
		t.Errorf("list after revoke = %s, want only the first token without its secret", b)
	}
}

func TestTokenInvalidBearerIs401AndLimited(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := newProxyEnv(t, config.ModeNone)
		_, good := p.createToken("ci", config.ScopeFull)
		for i, secret := range []string{"ah_" + strings.Repeat("A", 43), "", good + "x", strings.ToUpper(good), "garbage"} {
			code, _, reached := p.withToken(http.MethodGet, "/api/instances", secret)
			if code != http.StatusUnauthorized || reached {
				t.Errorf("wrong token %d = %d, reached %v, want 401", i, code, reached)
			}
		}
		code, body, _ := p.withToken(http.MethodGet, "/api/instances", "ah_wrong")
		if code != http.StatusTooManyRequests || !strings.Contains(body, "wrong API tokens") {
			t.Errorf("sixth wrong token = %d %s, want 429", code, body)
		}
		if code, _, _ := p.withToken(http.MethodGet, "/api/i/sab/api?mode=pause", good); code != http.StatusOK {
			t.Errorf("valid token during the lock = %d, want 200", code)
		}
		time.Sleep(time.Minute)
		if code, _, _ := p.withToken(http.MethodGet, "/api/instances", "ah_wrong"); code != http.StatusUnauthorized {
			t.Errorf("wrong token when the lock ends = %d, want 401", code)
		}
	})
}

func TestTokenFullScopeCannotManageLoginsOrTokens(t *testing.T) {
	p := newProxyEnv(t, config.ModeNone)
	_, full := p.createToken("ci", config.ScopeFull)
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/api/tokens"},
		{http.MethodPost, "/api/tokens"},
		{http.MethodDelete, "/api/tokens/x"},
		{http.MethodGet, "/api/auth/status"},
		{http.MethodPost, "/api/auth/password"},
		{http.MethodPut, "/api/auth/mode"},
	} {
		code, body, _ := p.withToken(c.method, c.path, full)
		if code != http.StatusForbidden || !strings.Contains(body, "cannot manage") {
			t.Errorf("%s %s = %d %s, want 403", c.method, c.path, code, body)
		}
	}
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/api/instances"},
		{http.MethodPost, "/api/instances"},
		{http.MethodDelete, "/api/i/sonarr/api/v3/series/1"},
		{http.MethodGet, "/api/i/sab/api?mode=get_config"},
	} {
		if code, body, _ := p.withToken(c.method, c.path, full); code != http.StatusOK {
			t.Errorf("%s %s = %d %s, want 200", c.method, c.path, code, body)
		}
	}
}

func TestTokenReadScopeAllowList(t *testing.T) {
	p := newProxyEnv(t, config.ModeNone)
	_, read := p.createToken("viewer", config.ScopeRead)
	allowed := []struct{ method, path string }{
		{http.MethodGet, "/api/instances"},
		{http.MethodGet, "/api/diag"},
		{http.MethodGet, "/api/i/sonarr/api/v3/queue"},
		{http.MethodGet, "/api/i/sonarr/api/v3/queue/details"},
		{http.MethodGet, "/api/i/sonarr/api/v3/series/12"},
		{http.MethodGet, "/api/i/sonarr/api/v3/history?page=1&pageSize=20"},
		{http.MethodGet, "/api/i/sonarr/api/v3/system/status"},
		{http.MethodGet, "/api/i/radarr/api/v3/movie"},
		{http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg"},
		{http.MethodHead, "/api/i/sonarr/api/v3/queue"},
		{http.MethodGet, "/api/i/prowlarr/api/v1/indexerstats"},
		{http.MethodGet, "/api/i/sab/api?mode=queue"},
		{http.MethodGet, "/api/i/sab/api?mode=server_stats&output=json"},
		{http.MethodGet, "/api/i/seerr/api/v1/movie/603"},
	}
	for _, rest := range []string{
		"api/v3/queue", "api/v3/history", "api/v3/calendar", "api/v3/wanted/missing", "api/v3/series", "api/v3/movie",
		"api/v3/episode", "api/v3/episodefile/3", "api/v3/moviefile", "api/v3/system/status", "api/v3/health",
		"api/v3/diskspace", "api/v3/command/7", "MediaCover/2/fanart.jpg",
	} {
		for _, id := range []string{"sonarr", "radarr"} {
			allowed = append(allowed, struct{ method, path string }{http.MethodGet, "/api/i/" + id + "/" + rest})
		}
	}
	for _, rest := range []string{"indexer", "indexerstats", "history", "health", "system/status"} {
		allowed = append(allowed, struct{ method, path string }{http.MethodGet, "/api/i/prowlarr/api/v1/" + rest})
	}
	for _, rest := range []string{"request", "issue/4", "status", "movie", "tv/1399"} {
		allowed = append(allowed, struct{ method, path string }{http.MethodGet, "/api/i/seerr/api/v1/" + rest})
	}
	for _, mode := range []string{"queue", "history", "version", "warnings", "server_stats"} {
		allowed = append(allowed, struct{ method, path string }{http.MethodGet, "/api/i/sab/api?output=json&mode=" + mode})
	}
	for _, c := range allowed {
		code, body, reached := p.withToken(c.method, c.path, read)
		if code != http.StatusOK || reached != strings.HasPrefix(c.path, "/api/i/") {
			t.Errorf("%s %s = %d %s, reached %v, want 200", c.method, c.path, code, body, reached)
		}
	}
	forbidden := []struct{ method, path string }{
		{http.MethodGet, "/api/i/sonarr/api/v3/config/host"},
		{http.MethodGet, "/api/i/sonarr/api/v3/downloadclient"},
		{http.MethodGet, "/api/i/sonarr/"},
		{http.MethodGet, "/api/i/sonarr/api/v3/queuedetails"},
		{http.MethodGet, "/api/i/sonarr/api/v3/series/1%20x"},
		{http.MethodGet, "/api/i/sonarr/api/v3/series/..%5Cconfig"},
		{http.MethodGet, "/api/i/unknown/api/v3/queue"},
		{http.MethodGet, "/api/i/prowlarr/api/v1/indexerproxy"},
		{http.MethodGet, "/api/i/prowlarr/api/v3/queue"},
		{http.MethodGet, "/api/i/seerr/api/v1/settings/main"},
		{http.MethodGet, "/api/i/sab/sabnzbd/api?mode=queue"},
		{http.MethodGet, "/api/i/sab/api/x?mode=queue"},
		{http.MethodPost, "/api/i/sonarr/api/v3/queue"},
		{http.MethodPut, "/api/i/sonarr/api/v3/series/1"},
		{http.MethodDelete, "/api/i/sonarr/api/v3/queue/1"},
		{http.MethodPatch, "/api/i/sonarr/api/v3/series/1"},
		{http.MethodOptions, "/api/i/sonarr/api/v3/queue"},
		{http.MethodPost, "/api/instances"},
		{http.MethodGet, "/api/tokens"},
		{http.MethodGet, "/api/auth/status"},
	}
	for _, q := range []string{
		"", "mode=get_config", "mode=pause", "mode=queue&name=delete&value=all", "mode=" + url.QueryEscape("get_config"),
		"mode=queue&mode=get_config", "name=delete&mode=history", "mode=queue%00&x=1", "mode=GET_CONFIG", "mode=queue;name=delete", "mode=%zz",
	} {
		forbidden = append(forbidden, struct{ method, path string }{http.MethodGet, "/api/i/sab/api?" + q})
	}
	for _, c := range forbidden {
		code, body, reached := p.withToken(c.method, c.path, read)
		if code != http.StatusForbidden || !strings.Contains(body, "read token") || reached {
			t.Errorf("%s %s = %d %s, reached %v, want 403 read token", c.method, c.path, code, body, reached)
		}
	}
}

func TestReadOnlyOnlyForReadTokens(t *testing.T) {
	p := newProxyEnv(t, config.ModeLocal)
	_, read := p.createToken("read", config.ScopeRead)
	_, full := p.createToken("full", config.ScopeFull)
	none := newProxyEnv(t, config.ModeNone)
	for name, c := range map[string]struct {
		env     *proxyEnv
		headers map[string]string
		session bool
		want    string
	}{
		"read token":          {p, hdr("Authorization", "Bearer "+read), false, "1"},
		"full token":          {p, hdr("Authorization", "Bearer "+full), false, ""},
		"session":             {p, nil, true, ""},
		"mode none, no token": {none, nil, false, ""},
	} {
		rec, _ := c.env.send(http.MethodGet, "/api/diag", c.headers, c.session)
		if rec.Code != http.StatusOK || rec.Header().Get("X-Read-Only") != c.want {
			t.Errorf("%s: GET /api/diag = %d, read only %q, want 200 and %q", name, rec.Code, rec.Header().Get("X-Read-Only"), c.want)
		}
	}
}
