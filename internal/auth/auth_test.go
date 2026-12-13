package auth_test

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	host       = "arrhub.local"
	cookieName = "arrhub_session"
	day        = 24 * time.Hour
	password   = "correct horse battery staple"
	wrongPass  = "definitely the wrong one"
	tenChars   = "tenchars!x"
)

type fields map[string]string

type env struct {
	t       *testing.T
	dir     string
	cfg     *config.Config
	h       http.Handler
	logs    *bytes.Buffer
	bodies  []string
	secrets []string
}

func ok200(w http.ResponseWriter, _ *http.Request) {
	w.WriteHeader(http.StatusOK)
}

func newEnv(t *testing.T, kv ...string) *env {
	t.Helper()
	return newEnvIn(t, t.TempDir(), kv...)
}

func newEnvIn(t *testing.T, dir string, kv ...string) *env {
	t.Helper()
	cfg, err := config.Load(append([]string{"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + dir}, kv...))
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	logs := &bytes.Buffer{}
	a := auth.New(cfg, slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	mux := http.NewServeMux()
	mux.Handle("/api/auth/", a.Handler())
	mux.HandleFunc("/api/instances", ok200)
	mux.HandleFunc("/healthz", ok200)
	mux.HandleFunc("/", ok200)
	e := &env{t: t, dir: dir, cfg: cfg, h: a.Middleware(mux), logs: logs}
	t.Cleanup(e.checkNoLeaks)
	return e
}

func (e *env) checkNoLeaks() {
	e.t.Helper()
	e.remember(e.cfg.Auth().PasswordHash)
	log := e.logs.String()
	for _, s := range e.secrets {
		if strings.Contains(log, s) {
			e.t.Errorf("log contains a secret value (%d bytes)", len(s))
		}
		for _, b := range e.bodies {
			if strings.Contains(b, s) {
				e.t.Errorf("response body contains a secret value (%d bytes): %s", len(s), b)
			}
		}
	}
}

func (e *env) remember(s string) {
	if len(s) >= 6 {
		e.secrets = append(e.secrets, s)
	}
}

func withCookie(c *http.Cookie) func(*http.Request) {
	return func(r *http.Request) {
		if c != nil {
			r.AddCookie(c)
		}
	}
}

func withHeader(k, v string) func(*http.Request) {
	return func(r *http.Request) { r.Header.Set(k, v) }
}

func without(k string) func(*http.Request) {
	return func(r *http.Request) { r.Header.Del(k) }
}

func overTLS() func(*http.Request) {
	return func(r *http.Request) { r.TLS = &tls.ConnectionState{} }
}

func (e *env) do(method, path string, body any, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	e.t.Helper()
	var rd *bytes.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			e.t.Fatal(err)
		}
		rd = bytes.NewReader(b)
		if f, ok := body.(fields); ok {
			for k, v := range f {
				if k != "mode" && k != "username" && k != "issuer" && k != "clientId" {
					e.remember(v)
				}
			}
		}
	} else {
		rd = bytes.NewReader(nil)
	}
	r := httptest.NewRequest(method, "http://"+host+path, rd)
	if body != nil {
		r.Header.Set("Content-Type", "application/json")
	}
	if method != http.MethodGet && method != http.MethodHead && method != http.MethodOptions {
		r.Header.Set("X-Arrhub", "1")
	}
	for _, o := range opts {
		o(r)
	}
	if c, err := r.Cookie(cookieName); err == nil {
		e.remember(c.Value)
	}
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, r)
	e.bodies = append(e.bodies, rec.Body.String())
	for _, c := range rec.Result().Cookies() {
		if c.Name == cookieName {
			e.remember(c.Value)
		}
	}
	e.remember(e.cfg.Auth().PasswordHash)
	return rec
}

func (e *env) get(path string, c *http.Cookie, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodGet, path, nil, append([]func(*http.Request){withCookie(c)}, opts...)...)
}

func (e *env) setup(user, pass string, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodPost, "/api/auth/setup", fields{"mode": "local", "username": user, "password": pass}, opts...)
}

func (e *env) login(user, pass string, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodPost, "/api/auth/login", fields{"username": user, "password": pass}, opts...)
}

func (e *env) want(rec *httptest.ResponseRecorder, code int) {
	e.t.Helper()
	if rec.Code != code {
		e.t.Fatalf("status = %d, want %d, body %q", rec.Code, code, rec.Body.String())
	}
}

func sessionCookie(rec *httptest.ResponseRecorder) *http.Cookie {
	for _, c := range rec.Result().Cookies() {
		if c.Name == cookieName {
			return c
		}
	}
	return nil
}

func (e *env) mustSession(rec *httptest.ResponseRecorder, code int) *http.Cookie {
	e.t.Helper()
	e.want(rec, code)
	c := sessionCookie(rec)
	if c == nil || c.Value == "" {
		e.t.Fatal("no session cookie in response")
	}
	return c
}

func (e *env) errorMessage(rec *httptest.ResponseRecorder) string {
	e.t.Helper()
	var v struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil || v.Error == "" {
		e.t.Fatalf("body is not a JSON error: %q (%v)", rec.Body.String(), err)
	}
	return v.Error
}

type statusBody struct {
	Mode          string `json:"mode"`
	SetupRequired bool   `json:"setupRequired"`
	Authenticated bool   `json:"authenticated"`
	Username      string `json:"username"`
}

func (e *env) status(c *http.Cookie) (statusBody, map[string]any) {
	e.t.Helper()
	rec := e.get("/api/auth/status", c)
	e.want(rec, http.StatusOK)
	var s statusBody
	var raw map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &s); err != nil {
		e.t.Fatalf("status body: %v", err)
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		e.t.Fatalf("status body: %v", err)
	}
	return s, raw
}

func (e *env) isLoggedIn(c *http.Cookie) bool {
	e.t.Helper()
	switch code := e.get("/api/instances", c).Code; code {
	case http.StatusOK:
		return true
	case http.StatusUnauthorized:
		return false
	default:
		e.t.Fatalf("GET /api/instances = %d", code)
		return false
	}
}

func (e *env) retryAfter(rec *httptest.ResponseRecorder) int {
	e.t.Helper()
	n, err := strconv.Atoi(rec.Header().Get("Retry-After"))
	if err != nil {
		e.t.Fatalf("Retry-After = %q", rec.Header().Get("Retry-After"))
	}
	if msg := e.errorMessage(rec); !strings.Contains(msg, strconv.Itoa(n)) {
		e.t.Errorf("message %q does not contain the wait of %d seconds", msg, n)
	}
	return n
}

func TestNoPasswordYetBlocksAPI(t *testing.T) {
	e := newEnv(t)
	s, _ := e.status(nil)
	if s.Mode != "local" || !s.SetupRequired || s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	e.want(e.get("/api/instances", nil), http.StatusUnauthorized)
	e.want(e.do(http.MethodPost, "/api/instances", fields{}), http.StatusUnauthorized)
	e.want(e.get("/healthz", nil), http.StatusOK)
	e.want(e.get("/", nil), http.StatusOK)
	e.want(e.get("/assets/x.js", nil), http.StatusOK)
	e.want(e.get("/api/auth/status", nil), http.StatusOK)
}

func TestSetupValidation(t *testing.T) {
	e := newEnv(t)
	for name, f := range map[string]fields{
		"empty username": {"mode": "local", "username": "", "password": password},
		"short password": {"mode": "local", "username": "admin", "password": "ninechars"},
		"empty password": {"mode": "local", "username": "admin", "password": ""},
	} {
		t.Run(name, func(t *testing.T) {
			e.t = t
			rec := e.do(http.MethodPost, "/api/auth/setup", f)
			e.want(rec, http.StatusBadRequest)
			e.errorMessage(rec)
			if sessionCookie(rec) != nil {
				t.Error("cookie set on rejected setup")
			}
		})
	}
	e.t = t
	if s, _ := e.status(nil); !s.SetupRequired {
		t.Error("setupRequired false after rejected setups")
	}
	if e.cfg.Auth().PasswordHash != "" {
		t.Error("hash stored after rejected setups")
	}
}

func TestSessionLifecycle(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)

		first := e.mustSession(e.setup("admin", tenChars), http.StatusNoContent)
		if !first.HttpOnly || first.Secure || first.SameSite != http.SameSiteStrictMode {
			t.Errorf("cookie flags: HttpOnly=%v Secure=%v SameSite=%v", first.HttpOnly, first.Secure, first.SameSite)
		}
		if first.MaxAge != 30*24*3600 || first.Path != "/" {
			t.Errorf("cookie MaxAge=%d Path=%q", first.MaxAge, first.Path)
		}
		if !e.isLoggedIn(first) {
			t.Fatal("session from setup does not grant access")
		}
		s, _ := e.status(first)
		if !s.Authenticated || s.Username != "admin" || s.SetupRequired || s.Mode != "local" {
			t.Errorf("status with session = %+v", s)
		}
		s, raw := e.status(nil)
		if s.Authenticated || s.SetupRequired {
			t.Errorf("status without session = %+v", s)
		}
		if _, has := raw["username"]; has {
			t.Errorf("username present without session: %v", raw)
		}
		e.want(e.setup("other", password), http.StatusConflict)

		bad := e.login("admin", wrongPass)
		e.want(bad, http.StatusUnauthorized)
		e.errorMessage(bad)
		if sessionCookie(bad) != nil {
			t.Error("cookie set on wrong password")
		}
		bad = e.login("nobody", tenChars)
		e.want(bad, http.StatusUnauthorized)
		if sessionCookie(bad) != nil {
			t.Error("cookie set on wrong username")
		}

		tlsCookie := e.mustSession(e.login("admin", tenChars, overTLS()), http.StatusNoContent)
		if !tlsCookie.Secure || !tlsCookie.HttpOnly || tlsCookie.SameSite != http.SameSiteStrictMode {
			t.Errorf("TLS cookie: %+v", tlsCookie)
		}
		proxied := e.mustSession(e.login("admin", tenChars, withHeader("X-Forwarded-Proto", "https")), http.StatusNoContent)
		if !proxied.Secure {
			t.Error("cookie behind https proxy is not Secure")
		}

		time.Sleep(29 * day)
		if !e.isLoggedIn(tlsCookie) {
			t.Fatal("session expired after 29 days")
		}
		time.Sleep(29 * day)
		if !e.isLoggedIn(tlsCookie) {
			t.Fatal("session expired although it was used 29 days ago")
		}
		time.Sleep(30*day + time.Minute)
		if e.isLoggedIn(tlsCookie) {
			t.Error("session still valid after 30 days without use")
		}
		if e.isLoggedIn(first) {
			t.Error("unused session still valid after more than 30 days")
		}

		fresh := e.mustSession(e.login("admin", tenChars), http.StatusNoContent)
		out := e.do(http.MethodPost, "/api/auth/logout", nil, withCookie(fresh))
		e.want(out, http.StatusNoContent)
		cleared := sessionCookie(out)
		if cleared == nil || cleared.MaxAge >= 0 {
			t.Errorf("logout cookie = %+v, want Max-Age < 0", cleared)
		}
		if e.isLoggedIn(fresh) {
			t.Error("session valid after logout")
		}
		s, _ = e.status(fresh)
		if s.Authenticated {
			t.Error("status authenticated after logout")
		}
	})
}

func TestLoginLockout(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		e.mustSession(e.setup("admin", password), http.StatusNoContent)

		for range 4 {
			e.want(e.login("admin", wrongPass), http.StatusUnauthorized)
		}
		time.Sleep(16 * time.Minute)
		for range 5 {
			rec := e.login("admin", wrongPass)
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("spread-out failures locked: status %d", rec.Code)
			}
		}

		rec := e.login("admin", password)
		e.want(rec, http.StatusTooManyRequests)
		if sessionCookie(rec) != nil {
			t.Error("cookie set while locked")
		}
		wait := e.retryAfter(rec)
		if wait < 1 || wait > 60 {
			t.Errorf("Retry-After = %d", wait)
		}

		time.Sleep(30 * time.Second)
		rec = e.login("admin", password)
		e.want(rec, http.StatusTooManyRequests)
		if later := e.retryAfter(rec); later < 1 || later > 30 {
			t.Errorf("Retry-After after 30 s = %d, want at most 30", later)
		}

		time.Sleep(31 * time.Second)
		e.mustSession(e.login("admin", password), http.StatusNoContent)
	})
}

func TestChangePassword(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		const next = "a brand new passphrase"
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)

		e.want(e.do(http.MethodPost, "/api/auth/password", fields{"current": password, "new": next}), http.StatusUnauthorized)
		e.want(e.do(http.MethodPost, "/api/auth/password", fields{"current": wrongPass, "new": next}, withCookie(c)), http.StatusForbidden)
		rec := e.do(http.MethodPost, "/api/auth/password", fields{"current": password, "new": "short"}, withCookie(c))
		e.want(rec, http.StatusBadRequest)
		e.errorMessage(rec)
		e.want(e.do(http.MethodPost, "/api/auth/password", fields{"current": password, "new": next}, withCookie(c)), http.StatusNoContent)

		e.mustSession(e.login("admin", next), http.StatusNoContent)
		e.want(e.login("admin", password), http.StatusUnauthorized)
	})
}

func TestModeNone(t *testing.T) {
	e := newEnv(t)
	c := e.mustSession(e.setup("admin", password), http.StatusNoContent)

	put := func(mode string, opts ...func(*http.Request)) *httptest.ResponseRecorder {
		return e.do(http.MethodPut, "/api/auth/mode", fields{"mode": mode}, opts...)
	}
	e.want(put("none"), http.StatusUnauthorized)
	e.want(put("bogus", withCookie(c)), http.StatusBadRequest)
	if e.cfg.Auth().Mode != "local" {
		t.Fatalf("mode changed by rejected requests: %q", e.cfg.Auth().Mode)
	}

	e.want(put("none", withCookie(c)), http.StatusNoContent)
	if got := e.cfg.Auth().Mode; got != "none" {
		t.Errorf("cfg mode = %q", got)
	}
	reloaded, err := config.Load([]string{"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + e.dir})
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Auth().Mode != "none" || reloaded.Auth().PasswordHash != e.cfg.Auth().PasswordHash {
		t.Errorf("reloaded auth = %+v", reloaded.Auth())
	}

	e.want(e.get("/api/instances", nil), http.StatusOK)
	s, _ := e.status(nil)
	if s.Mode != "none" || !s.Authenticated {
		t.Errorf("status in mode none = %+v", s)
	}
	e.want(e.do(http.MethodPost, "/api/instances", fields{}, without("X-Arrhub")), http.StatusForbidden)
	e.want(e.do(http.MethodPost, "/api/instances", fields{}, withHeader("Origin", "https://evil.example")), http.StatusForbidden)
	e.want(e.do(http.MethodPost, "/api/instances", fields{}), http.StatusOK)

	e.want(put("local", withCookie(c)), http.StatusNoContent)
	if got := e.cfg.Auth().Mode; got != "local" {
		t.Errorf("cfg mode = %q", got)
	}
	e.want(e.get("/api/instances", nil), http.StatusUnauthorized)
	if s, _ := e.status(nil); s.Mode != "local" || s.SetupRequired || s.Authenticated {
		t.Errorf("status after switching back = %+v", s)
	}
}

func TestCSRFProtection(t *testing.T) {
	e := newEnv(t)
	paths := []string{"/api/instances", "/api/auth/login", "/api/auth/setup", "/healthz", "/"}
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		for _, p := range paths {
			t.Run(method+" "+p+" without header", func(t *testing.T) {
				e.t = t
				e.want(e.do(method, p, fields{}, without("X-Arrhub")), http.StatusForbidden)
			})
			t.Run(method+" "+p+" foreign origin", func(t *testing.T) {
				e.t = t
				e.want(e.do(method, p, fields{}, withHeader("Origin", "https://evil.example")), http.StatusForbidden)
			})
			t.Run(method+" "+p+" cross-site", func(t *testing.T) {
				e.t = t
				e.want(e.do(method, p, fields{}, withHeader("Sec-Fetch-Site", "cross-site")), http.StatusForbidden)
			})
		}
	}
	e.t = t

	t.Run("same origin passes CSRF", func(t *testing.T) {
		e.t = t
		for _, o := range []func(*http.Request){
			withHeader("Origin", "http://"+host),
			withHeader("Sec-Fetch-Site", "same-origin"),
		} {
			e.want(e.do(http.MethodPost, "/api/instances", fields{}, o), http.StatusUnauthorized)
		}
	})
	t.Run("GET is not checked", func(t *testing.T) {
		e.t = t
		e.want(e.get("/api/instances", nil), http.StatusUnauthorized)
		e.want(e.get("/api/auth/status", nil), http.StatusOK)
		e.want(e.get("/", nil), http.StatusOK)
		e.want(e.get("/api/instances", nil, withHeader("Origin", "https://evil.example")), http.StatusUnauthorized)
	})
	e.t = t
}

func TestResetPasswordRequiresNewSetup(t *testing.T) {
	const stored = `{"instances":[{"id":"sonarr","type":"sonarr","name":"Sonarr","url":"http://x:8989","apiKey":"k"}],` +
		`"auth":{"mode":"local","username":"alice","passwordHash":"pbkdf2-sha256$600000$c2FsdA$aGFzaA"}}`

	t.Run("without variable the password stays", func(t *testing.T) {
		dir := t.TempDir()
		if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(stored), 0o600); err != nil {
			t.Fatal(err)
		}
		e := newEnvIn(t, dir)
		if s, _ := e.status(nil); s.SetupRequired {
			t.Error("setupRequired true although a password is stored")
		}
	})

	t.Run("with variable setup is required", func(t *testing.T) {
		dir := t.TempDir()
		if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(stored), 0o600); err != nil {
			t.Fatal(err)
		}
		e := newEnvIn(t, dir, "ARRHUB_RESET_PASSWORD=1")
		s, _ := e.status(nil)
		if !s.SetupRequired || s.Mode != "local" || s.Authenticated {
			t.Errorf("status = %+v", s)
		}
		e.want(e.get("/api/instances", nil), http.StatusUnauthorized)
		if len(e.cfg.Instances()) != 1 {
			t.Errorf("instances = %v", e.cfg.Instances())
		}
	})
}
