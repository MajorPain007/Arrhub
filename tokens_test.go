package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	tokenPassword = "correct horse battery staple"
	modeLocal     = "local"
)

var tokenShape = regexp.MustCompile(`^ah_[A-Za-z0-9_-]{43}$`)

type tokenEnv struct {
	*app
	dir   string
	admin []string
}

func newTokenEnv(t *testing.T, up *upstream, mode string) *tokenEnv {
	t.Helper()
	dir := t.TempDir()
	if mode == config.ModeNone {
		if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(modeNone), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	cfg, err := config.Load([]string{
		"ARRHUB_CONFIG_DIR=" + dir,
		"ARRHUB_SONARR_TYPE=sonarr",
		"ARRHUB_SONARR_URL=" + up.URL,
		"ARRHUB_SONARR_APIKEY=" + sonarrKey,
	})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	logs := &bytes.Buffer{}
	log := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e := &tokenEnv{app: &app{t: t, h: routes(cfg, log, "test"), logs: logs}, dir: dir, admin: []string{"X-Arrhub", "1"}}
	if mode == modeLocal {
		rec := e.do(http.MethodPost, "/api/auth/setup", `{"username":"admin","password":"`+tokenPassword+`"}`, "X-Arrhub", "1")
		if rec.Code != http.StatusNoContent {
			t.Fatalf("setup = %d, want 204 (body %q)", rec.Code, rec.Body.String())
		}
		for _, c := range rec.Result().Cookies() {
			if c.Name == "arrhub_session" {
				e.admin = append(e.admin, "Cookie", c.Name+"="+c.Value)
			}
		}
		if len(e.admin) != 4 {
			t.Fatal("setup did not set the session cookie")
		}
	}
	return e
}

type createdToken struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Scope   string `json:"scope"`
	Created string `json:"created"`
	Token   string `json:"token"`
}

func (e *tokenEnv) create(name, scope string) createdToken {
	e.t.Helper()
	body, _ := json.Marshal(map[string]string{"name": name, "scope": scope})
	rec := e.do(http.MethodPost, "/api/tokens", string(body), e.admin...)
	if rec.Code != http.StatusCreated {
		e.t.Fatalf("POST /api/tokens = %d, want 201 (body %q)", rec.Code, rec.Body.String())
	}
	var c createdToken
	if err := json.Unmarshal(rec.Body.Bytes(), &c); err != nil {
		e.t.Fatalf("creation response is not JSON: %v", err)
	}
	return c
}

func (e *tokenEnv) config() string {
	e.t.Helper()
	b, err := os.ReadFile(filepath.Join(e.dir, config.FileName))
	if err != nil {
		e.t.Fatalf("read config: %v", err)
	}
	return string(b)
}

func (e *tokenEnv) addInstance(id, typ, target string) {
	e.t.Helper()
	body, _ := json.Marshal(map[string]string{"id": id, "type": typ, "name": id, "url": target, "apiKey": newKey})
	if rec := e.do(http.MethodPost, "/api/instances", string(body), e.admin...); rec.Code != http.StatusNoContent {
		e.t.Fatalf("add instance %s = %d, want 204 (body %q)", id, rec.Code, rec.Body.String())
	}
}

func bearer(token string) []string {
	return []string{"Authorization", "Bearer " + token}
}

func hashOf(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func errorMessage(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	var e struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &e); err != nil || e.Error == "" {
		t.Fatalf("body %q is not a JSON error", rec.Body.String())
	}
	return e.Error
}

func TestTokenCreateShowsTokenOnceAndStoresOnlyHash(t *testing.T) {
	for _, mode := range []string{modeLocal, config.ModeNone} {
		t.Run(mode, func(t *testing.T) {
			e := newTokenEnv(t, newUpstream(t), mode)
			c := e.create("grafana", "read")
			if !tokenShape.MatchString(c.Token) {
				t.Errorf("token %q does not match ah_ + 43 base64url characters", c.Token)
			}
			if c.ID == "" || c.Name != "grafana" || c.Scope != "read" || c.Created == "" {
				t.Errorf("creation response = %+v, want id, name grafana, scope read, created", c)
			}
			stored := e.config()
			if strings.Contains(stored, c.Token) {
				t.Error("arrhub.json contains the plain token")
			}
			var cf struct {
				Tokens []struct {
					ID, Name, Scope, Hash, Created string
				} `json:"tokens"`
			}
			if err := json.Unmarshal([]byte(stored), &cf); err != nil {
				t.Fatal(err)
			}
			if len(cf.Tokens) != 1 || cf.Tokens[0].Hash != hashOf(c.Token) || cf.Tokens[0].ID != c.ID ||
				cf.Tokens[0].Name != "grafana" || cf.Tokens[0].Scope != "read" || cf.Tokens[0].Created == "" {
				t.Errorf("stored tokens = %+v, want one entry with the SHA-256 hex of the token", cf.Tokens)
			}
			rec := e.do(http.MethodGet, "/api/tokens", "", e.admin...)
			if rec.Code != http.StatusOK {
				t.Fatalf("GET /api/tokens = %d, want 200", rec.Code)
			}
			if strings.Contains(rec.Body.String(), c.Token) || strings.Contains(rec.Body.String(), hashOf(c.Token)) {
				t.Errorf("list leaks token or hash: %s", rec.Body.String())
			}
			var list []map[string]any
			if err := json.Unmarshal(rec.Body.Bytes(), &list); err != nil || len(list) != 1 {
				t.Fatalf("list = %s, want a JSON array with one entry (%v)", rec.Body.String(), err)
			}
			for _, k := range []string{"id", "name", "scope", "created"} {
				if _, ok := list[0][k]; !ok {
					t.Errorf("list entry lacks %q: %v", k, list[0])
				}
			}
			second := e.create("other", "full")
			if second.Token == c.Token || second.ID == c.ID {
				t.Error("two tokens share id or value")
			}
		})
	}
}

func TestTokenCreateValidation(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	cases := []struct {
		name, body string
	}{
		{"empty name", `{"name":"","scope":"read"}`},
		{"name too long", `{"name":"` + strings.Repeat("a", 65) + `","scope":"read"}`},
		{"unknown scope", `{"name":"x","scope":"admin"}`},
		{"missing scope", `{"name":"x"}`},
		{"empty scope", `{"name":"x","scope":""}`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rec := e.do(http.MethodPost, "/api/tokens", c.body, e.admin...)
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400 (body %q)", rec.Code, rec.Body.String())
			}
		})
	}
	if rec := e.do(http.MethodPost, "/api/tokens", `{"name":"`+strings.Repeat("a", 64)+`","scope":"full"}`, e.admin...); rec.Code != http.StatusCreated {
		t.Errorf("64 character name = %d, want 201", rec.Code)
	}
	if rec := e.do(http.MethodPost, "/api/tokens", `{"name":"x","scope":"read"}`, e.admin[2:]...); rec.Code != http.StatusForbidden {
		t.Errorf("create without X-Arrhub = %d, want 403", rec.Code)
	}
	if rec := e.do(http.MethodPost, "/api/tokens", `{"name":"x","scope":"read"}`, "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("create without session = %d, want 401", rec.Code)
	}
	if rec := e.do(http.MethodGet, "/api/tokens", ""); rec.Code != http.StatusUnauthorized {
		t.Errorf("list without session = %d, want 401", rec.Code)
	}
}

func TestTokenRevokeAndUnknownId(t *testing.T) {
	for _, mode := range []string{modeLocal, config.ModeNone} {
		t.Run(mode, func(t *testing.T) {
			e := newTokenEnv(t, newUpstream(t), mode)
			first := e.create("first", "full")
			c := e.create("tmp", "full")
			last := e.create("last", "read")
			if rec := e.do(http.MethodGet, "/api/diag", "", bearer(c.Token)...); rec.Code != http.StatusOK {
				t.Fatalf("fresh token GET /api/diag = %d, want 200", rec.Code)
			}
			if rec := e.do(http.MethodDelete, "/api/tokens/nope", "", e.admin...); rec.Code != http.StatusNotFound {
				t.Errorf("DELETE unknown id = %d, want 404", rec.Code)
			}
			if rec := e.do(http.MethodDelete, "/api/tokens/"+c.ID, "", e.admin...); rec.Code != http.StatusNoContent {
				t.Fatalf("DELETE = %d, want 204", rec.Code)
			}
			rec := e.do(http.MethodGet, "/api/diag", "", bearer(c.Token)...)
			if rec.Code != http.StatusUnauthorized {
				t.Errorf("revoked token = %d, want 401", rec.Code)
			}
			errorMessage(t, rec)
			if strings.Contains(e.config(), hashOf(c.Token)) {
				t.Error("arrhub.json still contains the revoked hash")
			}
			for _, other := range []createdToken{first, last} {
				if rec := e.do(http.MethodGet, "/api/diag", "", bearer(other.Token)...); rec.Code != http.StatusOK {
					t.Errorf("token %s after revoking another = %d, want 200", other.Name, rec.Code)
				}
			}
			list := e.do(http.MethodGet, "/api/tokens", "", e.admin...)
			if strings.Contains(list.Body.String(), c.ID) || !strings.Contains(list.Body.String(), first.ID) || !strings.Contains(list.Body.String(), last.ID) {
				t.Errorf("list after revoke = %s, want only first and last", list.Body.String())
			}
		})
	}
}

func TestTokenFullBearerWorksEverywhereExceptAuthAndTokens(t *testing.T) {
	for _, mode := range []string{modeLocal, config.ModeNone} {
		t.Run(mode, func(t *testing.T) {
			up := newUpstream(t)
			e := newTokenEnv(t, up, mode)
			c := e.create("ci", "full")
			b := bearer(c.Token)
			inst := `{"id":"radarr","type":"radarr","name":"R","url":"http://r:7878","apiKey":"` + newKey + `"}`
			steps := []struct {
				name, method, target, body string
				want                       int
			}{
				{"list instances", http.MethodGet, "/api/instances", "", http.StatusOK},
				{"diag", http.MethodGet, "/api/diag", "", http.StatusOK},
				{"create instance without X-Arrhub", http.MethodPost, "/api/instances", inst, http.StatusNoContent},
				{"update instance without X-Arrhub", http.MethodPut, "/api/instances/radarr", inst, http.StatusNoContent},
				{"delete instance without X-Arrhub", http.MethodDelete, "/api/instances/radarr", "", http.StatusNoContent},
				{"proxy GET", http.MethodGet, "/api/i/sonarr/api/v3/config/host", "", http.StatusOK},
				{"proxy POST", http.MethodPost, "/api/i/sonarr/api/v3/command", `{"name":"RefreshSeries"}`, http.StatusOK},
				{"auth status", http.MethodGet, "/api/auth/status", "", http.StatusForbidden},
				{"auth password", http.MethodPost, "/api/auth/password", `{"current":"x","new":"y"}`, http.StatusForbidden},
				{"auth mode", http.MethodPut, "/api/auth/mode", `{"mode":"none"}`, http.StatusForbidden},
				{"auth logout", http.MethodPost, "/api/auth/logout", "", http.StatusForbidden},
				{"list tokens", http.MethodGet, "/api/tokens", "", http.StatusForbidden},
				{"create token", http.MethodPost, "/api/tokens", `{"name":"x","scope":"full"}`, http.StatusForbidden},
				{"revoke token", http.MethodDelete, "/api/tokens/" + c.ID, "", http.StatusForbidden},
			}
			before := up.count()
			for _, s := range steps {
				t.Run(s.name, func(t *testing.T) {
					rec := e.do(s.method, s.target, s.body, b...)
					if rec.Code != s.want {
						t.Errorf("status = %d, want %d (body %q)", rec.Code, s.want, rec.Body.String())
					}
				})
			}
			if got := up.count() - before; got != 3 {
				t.Errorf("upstream received %d requests, want 3 (diag probe, proxy GET and POST)", got)
			}
			if rec := e.do(http.MethodGet, "/api/tokens", "", e.admin...); !strings.Contains(rec.Body.String(), c.ID) {
				t.Errorf("token vanished after forbidden revoke attempt: %s", rec.Body.String())
			}
		})
	}
}

func TestTokenMissingOrInvalidBearerIs401(t *testing.T) {
	for _, mode := range []string{modeLocal, config.ModeNone} {
		t.Run(mode, func(t *testing.T) {
			e := newTokenEnv(t, newUpstream(t), mode)
			c := e.create("ci", "full")
			for name, h := range map[string][]string{
				"garbage":        bearer("ah_" + strings.Repeat("A", 43)),
				"empty":          {"Authorization", "Bearer "},
				"almost correct": bearer(c.Token + "x"),
			} {
				t.Run(name, func(t *testing.T) {
					rec := e.do(http.MethodGet, "/api/instances", "", h...)
					if rec.Code != http.StatusUnauthorized {
						t.Errorf("status = %d, want 401 (body %q)", rec.Code, rec.Body.String())
					}
				})
			}
		})
	}
	t.Run("no credentials in local mode", func(t *testing.T) {
		e := newTokenEnv(t, newUpstream(t), modeLocal)
		if rec := e.do(http.MethodGet, "/api/instances", ""); rec.Code != http.StatusUnauthorized {
			t.Errorf("status = %d, want 401", rec.Code)
		}
		if rec := e.do(http.MethodGet, "/api/instances", "", "Authorization", "Token "+e.create("ci", "full").Token); rec.Code != http.StatusUnauthorized {
			t.Errorf("wrong scheme in local mode = %d, want 401", rec.Code)
		}
	})
}

func TestTokenBasicAuthorizationIsIgnored(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	c := e.create("ci", "full")
	rec := e.do(http.MethodGet, "/api/instances", "", "Authorization", "Basic "+c.Token)
	if rec.Code != http.StatusUnauthorized {
		t.Errorf("Basic scheme without session = %d, want 401", rec.Code)
	}
	rec = e.do(http.MethodGet, "/api/instances", "", append([]string{"Authorization", "Basic dXNlcjpwdw=="}, e.admin...)...)
	if rec.Code != http.StatusOK {
		t.Errorf("Basic scheme with valid session = %d, want 200 (header must be ignored)", rec.Code)
	}
	none := newTokenEnv(t, newUpstream(t), config.ModeNone)
	if rec := none.do(http.MethodGet, "/api/instances", "", "Authorization", "Basic dXNlcjpwdw=="); rec.Code != http.StatusOK {
		t.Errorf("Basic scheme in mode none = %d, want 200", rec.Code)
	}
}

func TestTokenReadScopeAllowListAndForbiddenPaths(t *testing.T) {
	up := newUpstream(t)
	e := newTokenEnv(t, up, config.ModeNone)
	e.addInstance("prowlarr", "prowlarr", up.URL)
	e.addInstance("sab", "sabnzbd", up.URL)
	e.addInstance("seerr", "seerr", up.URL)
	c := e.create("viewer", "read")
	b := bearer(c.Token)

	allowed := []struct{ name, method, target string }{
		{"instances", http.MethodGet, "/api/instances"},
		{"diag", http.MethodGet, "/api/diag"},
		{"sonarr queue", http.MethodGet, "/api/i/sonarr/api/v3/queue"},
		{"sonarr queue details", http.MethodGet, "/api/i/sonarr/api/v3/queue/details"},
		{"sonarr series id", http.MethodGet, "/api/i/sonarr/api/v3/series/12"},
		{"sonarr history query", http.MethodGet, "/api/i/sonarr/api/v3/history?page=1&pageSize=20"},
		{"sonarr system status", http.MethodGet, "/api/i/sonarr/api/v3/system/status"},
		{"sonarr calendar", http.MethodGet, "/api/i/sonarr/api/v3/calendar"},
		{"sonarr health", http.MethodGet, "/api/i/sonarr/api/v3/health"},
		{"sonarr diskspace", http.MethodGet, "/api/i/sonarr/api/v3/diskspace"},
		{"sonarr MediaCover", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg"},
		{"sonarr HEAD queue", http.MethodHead, "/api/i/sonarr/api/v3/queue"},
		{"prowlarr indexer", http.MethodGet, "/api/i/prowlarr/api/v1/indexer"},
		{"prowlarr indexerstats", http.MethodGet, "/api/i/prowlarr/api/v1/indexerstats"},
		{"prowlarr system status", http.MethodGet, "/api/i/prowlarr/api/v1/system/status"},
		{"sab queue", http.MethodGet, "/api/i/sab/api?mode=queue"},
		{"sab history", http.MethodGet, "/api/i/sab/api?mode=history"},
		{"sab version", http.MethodGet, "/api/i/sab/api?mode=version"},
		{"sab warnings", http.MethodGet, "/api/i/sab/api?mode=warnings"},
		{"sab server_stats", http.MethodGet, "/api/i/sab/api?mode=server_stats"},
		{"seerr request", http.MethodGet, "/api/i/seerr/api/v1/request"},
		{"seerr status", http.MethodGet, "/api/i/seerr/api/v1/status"},
		{"seerr movie", http.MethodGet, "/api/i/seerr/api/v1/movie/603"},
	}
	for _, c := range allowed {
		t.Run("allowed "+c.name, func(t *testing.T) {
			before := up.count()
			rec := e.do(c.method, c.target, "", b...)
			if rec.Code != http.StatusOK {
				t.Errorf("status = %d, want 200 (body %q)", rec.Code, rec.Body.String())
			}
			if strings.HasPrefix(c.target, "/api/i/") && up.count() != before+1 {
				t.Errorf("upstream received %d requests, want 1", up.count()-before)
			}
		})
	}

	inst := `{"id":"radarr","type":"radarr","name":"R","url":"http://r:7878","apiKey":"` + newKey + `"}`
	forbidden := []struct{ name, method, target, body string }{
		{"sonarr config", http.MethodGet, "/api/i/sonarr/api/v3/config/host", ""},
		{"sonarr unknown v3", http.MethodGet, "/api/i/sonarr/api/v3/downloadclient", ""},
		{"sonarr root", http.MethodGet, "/api/i/sonarr/", ""},
		{"sonarr name only starts like queue", http.MethodGet, "/api/i/sonarr/api/v3/queuedetails", ""},
		{"sonarr backslash path", http.MethodGet, "/api/i/sonarr/api/v3/series/..%5C..%5Cconfig%5Chost", ""},
		{"sonarr space in path", http.MethodGet, "/api/i/sonarr/api/v3/series/1%20x", ""},
		{"prowlarr indexerproxy", http.MethodGet, "/api/i/prowlarr/api/v1/indexerproxy", ""},
		{"sab other path with allowed mode", http.MethodGet, "/api/i/sab/sabnzbd/api?mode=queue", ""},
		{"sab api sub path with allowed mode", http.MethodGet, "/api/i/sab/api/x?mode=queue", ""},
		{"sonarr POST queue", http.MethodPost, "/api/i/sonarr/api/v3/queue", `{}`},
		{"sonarr POST command", http.MethodPost, "/api/i/sonarr/api/v3/command", `{"name":"RefreshSeries"}`},
		{"sonarr PUT series", http.MethodPut, "/api/i/sonarr/api/v3/series/1", `{}`},
		{"sonarr DELETE queue", http.MethodDelete, "/api/i/sonarr/api/v3/queue/1", ""},
		{"sonarr DELETE series", http.MethodDelete, "/api/i/sonarr/api/v3/series/1", ""},
		{"sonarr PATCH series", http.MethodPatch, "/api/i/sonarr/api/v3/series/1", `{}`},
		{"prowlarr config", http.MethodGet, "/api/i/prowlarr/api/v1/config/host", ""},
		{"prowlarr POST indexer", http.MethodPost, "/api/i/prowlarr/api/v1/indexer", `{}`},
		{"sab get_config", http.MethodGet, "/api/i/sab/api?mode=get_config", ""},
		{"sab queue delete", http.MethodGet, "/api/i/sab/api?mode=queue&name=delete", ""},
		{"sab no mode", http.MethodGet, "/api/i/sab/api", ""},
		{"sab pause", http.MethodGet, "/api/i/sab/api?mode=pause", ""},
		{"sab POST queue", http.MethodPost, "/api/i/sab/api?mode=queue", ""},
		{"seerr settings", http.MethodGet, "/api/i/seerr/api/v1/settings/main", ""},
		{"seerr POST request", http.MethodPost, "/api/i/seerr/api/v1/request", `{}`},
		{"POST instances", http.MethodPost, "/api/instances", inst},
		{"PUT instances", http.MethodPut, "/api/instances/sonarr", inst},
		{"DELETE instances", http.MethodDelete, "/api/instances/seerr", ""},
		{"auth status", http.MethodGet, "/api/auth/status", ""},
		{"tokens list", http.MethodGet, "/api/tokens", ""},
	}
	for _, c := range forbidden {
		t.Run("forbidden "+c.name, func(t *testing.T) {
			before := up.count()
			rec := e.do(c.method, c.target, c.body, b...)
			if rec.Code != http.StatusForbidden {
				t.Fatalf("status = %d, want 403 (body %q)", rec.Code, rec.Body.String())
			}
			if msg := errorMessage(t, rec); !strings.Contains(msg, "read token") {
				t.Errorf("error %q does not mention \"read token\"", msg)
			}
			if up.count() != before {
				t.Error("forbidden request reached the upstream")
			}
		})
	}
	if rec := e.do(http.MethodGet, "/api/instances", "", e.admin...); strings.Contains(rec.Body.String(), `"radarr"`) || !strings.Contains(rec.Body.String(), `"seerr"`) {
		t.Errorf("a forbidden write changed the instances: %s", rec.Body.String())
	}
}

func TestTokenReadScopeSabQueryEscapes(t *testing.T) {
	up := newUpstream(t)
	e := newTokenEnv(t, up, config.ModeNone)
	e.addInstance("sab", "sabnzbd", up.URL)
	b := bearer(e.create("viewer", "read").Token)
	for name, q := range map[string]string{
		"extra name":        "mode=queue&name=delete&value=all",
		"encoded mode":      "mode=" + url.QueryEscape("get_config"),
		"second mode":       "mode=queue&mode=get_config",
		"name before mode":  "name=delete&mode=history",
		"mode with suffix":  "mode=queue%00&x=1",
		"upper case config": "mode=GET_CONFIG",
	} {
		t.Run(name, func(t *testing.T) {
			before := up.count()
			rec := e.do(http.MethodGet, "/api/i/sab/api?"+q, "", b...)
			if rec.Code != http.StatusForbidden {
				t.Errorf("status = %d, want 403", rec.Code)
			}
			if up.count() != before {
				t.Error("request reached the upstream")
			}
		})
	}
}

func TestTokenSecretsStayOutOfLogsAndResponses(t *testing.T) {
	up := newUpstream(t)
	e := newTokenEnv(t, up, config.ModeNone)
	full := e.create("full", "full")
	read := e.create("read", "read")
	secrets := []string{full.Token, hashOf(full.Token), read.Token, hashOf(read.Token)}
	targets := []struct {
		method, target, body string
		auth                 []string
	}{
		{http.MethodGet, "/api/tokens", "", e.admin},
		{http.MethodGet, "/api/instances", "", bearer(full.Token)},
		{http.MethodGet, "/api/diag", "", bearer(read.Token)},
		{http.MethodGet, "/api/i/sonarr/api/v3/queue", "", bearer(read.Token)},
		{http.MethodGet, "/api/i/sonarr/api/v3/config/host", "", bearer(read.Token)},
		{http.MethodPost, "/api/instances", `{}`, bearer(read.Token)},
		{http.MethodGet, "/api/tokens", "", bearer(full.Token)},
		{http.MethodGet, "/api/instances", "", bearer(full.Token + "x")},
		{http.MethodGet, "/api/instances", "", bearer("ah_" + strings.Repeat("B", 43))},
		{http.MethodDelete, "/api/tokens/" + read.ID, "", e.admin},
		{http.MethodGet, "/api/instances", "", bearer(read.Token)},
	}
	for _, c := range targets {
		rec := e.do(c.method, c.target, c.body, c.auth...)
		for _, s := range secrets {
			if strings.Contains(rec.Body.String(), s) || strings.Contains(rec.Header().Get("Location"), s) {
				t.Errorf("%s %s leaks a token secret in its response", c.method, c.target)
			}
		}
	}
	for _, s := range append(secrets, "ah_"+strings.Repeat("B", 43)) {
		if strings.Contains(e.logs.String(), s) {
			t.Errorf("log contains a token or token hash: %q", s)
		}
	}
	if !strings.Contains(e.logs.String(), "level=") {
		t.Error("log is empty, the check proves nothing")
	}
}

func TestTokenWrongBearerCountsIntoLoginRateLimit(t *testing.T) {
	up := newUpstream(t)
	e := newTokenEnv(t, up, modeLocal)
	c := e.create("ci", "full")
	for i := range 5 {
		rec := e.do(http.MethodGet, "/api/instances", "", bearer("ah_"+strings.Repeat("C", 43))...)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("wrong token %d = %d, want 401", i+1, rec.Code)
		}
	}
	rec := e.do(http.MethodGet, "/api/instances", "", bearer(c.Token)...)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("valid token while locked = %d, want 429", rec.Code)
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Error("429 for bearer lacks Retry-After")
	}
	errorMessage(t, rec)
	login := e.do(http.MethodPost, "/api/auth/login", `{"username":"admin","password":"`+tokenPassword+`"}`, "X-Arrhub", "1")
	if login.Code != http.StatusTooManyRequests {
		t.Errorf("correct login while locked by token failures = %d, want 429", login.Code)
	}
	if login.Header().Get("Retry-After") == "" {
		t.Error("429 for login lacks Retry-After")
	}
}

func TestTokenFailedLoginsLockBearerRequests(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	c := e.create("ci", "full")
	for i := range 5 {
		rec := e.do(http.MethodPost, "/api/auth/login", `{"username":"admin","password":"definitely the wrong one"}`, "X-Arrhub", "1")
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("wrong login %d = %d, want 401", i+1, rec.Code)
		}
	}
	rec := e.do(http.MethodGet, "/api/instances", "", bearer(c.Token)...)
	if rec.Code != http.StatusTooManyRequests {
		t.Errorf("valid token while locked by login failures = %d, want 429", rec.Code)
	}
}

func TestTokenLastUsedStaysInRAMUntilNextConfigChange(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), config.ModeNone)
	c := e.create("ci", "full")
	list := func() map[string]any {
		t.Helper()
		var l []map[string]any
		rec := e.do(http.MethodGet, "/api/tokens", "", e.admin...)
		if err := json.Unmarshal(rec.Body.Bytes(), &l); err != nil || len(l) != 1 {
			t.Fatalf("list = %s (%v)", rec.Body.String(), err)
		}
		return l[0]
	}
	if v, _ := list()["lastUsed"].(string); v != "" {
		t.Errorf("lastUsed = %q before first use, want empty or absent", v)
	}
	before := e.config()
	if rec := e.do(http.MethodGet, "/api/instances", "", bearer(c.Token)...); rec.Code != http.StatusOK {
		t.Fatalf("token use = %d, want 200", rec.Code)
	}
	if v, _ := list()["lastUsed"].(string); v == "" {
		t.Error("lastUsed is empty after use, want a timestamp in the list")
	}
	if after := e.config(); after != before {
		t.Errorf("arrhub.json changed by token use:\nbefore %s\nafter  %s", before, after)
	}
	if strings.Contains(e.config(), "lastUsed") {
		t.Error("arrhub.json contains lastUsed before any other config change")
	}
	e.addInstance("radarr", "radarr", "http://r:7878")
	if !strings.Contains(e.config(), `"lastUsed"`) {
		t.Errorf("arrhub.json lacks lastUsed after the next config change: %s", e.config())
	}
}
