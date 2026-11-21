package auth_test

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"testing/synctest"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
)

func TestMiddlewareGuardsAPIPathsItself(t *testing.T) {
	cfg, err := config.Load([]string{"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	h := auth.New(cfg, slog.New(slog.DiscardHandler)).Middleware(http.HandlerFunc(ok200))
	for _, p := range []string{"/api/auth/../instances", "/api/auth/%2e%2e/instances", "/api/./instances", "/api/authx", "/api/i/sonarr/api/v3/series"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "http://"+host+p, nil))
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("GET %s = %d without login, want 401", p, rec.Code)
		}
	}
}

func TestParallelFailuresStayLimited(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		e.mustSession(e.setup("admin", password), http.StatusNoContent)
		codes := make([]int, 8)
		var wg sync.WaitGroup
		for i := range codes {
			wg.Go(func() {
				r := httptest.NewRequest(http.MethodPost, "http://"+host+"/api/auth/login", strings.NewReader(`{"username":"admin","password":"`+wrongPass+`"}`))
				r.Header.Set("X-Arrhub", "1")
				rec := httptest.NewRecorder()
				e.h.ServeHTTP(rec, r)
				codes[i] = rec.Code
			})
		}
		wg.Wait()
		failed := 0
		for _, c := range codes {
			if c == http.StatusUnauthorized {
				failed++
			}
		}
		if failed != 5 {
			t.Errorf("%d attempts were checked, want 5: %v", failed, codes)
		}
	})
}

func TestPasswordChangeEndsOtherSessions(t *testing.T) {
	e := newEnv(t)
	mine := e.mustSession(e.setup("admin", password), http.StatusNoContent)
	other := e.mustSession(e.login("admin", password), http.StatusNoContent)
	e.want(e.do(http.MethodPost, "/api/auth/password", fields{"current": password, "new": "another passphrase"}, withCookie(mine)), http.StatusNoContent)
	if !e.isLoggedIn(mine) {
		t.Error("own session ended by password change")
	}
	if e.isLoggedIn(other) {
		t.Error("other session still valid after password change")
	}
}

func TestUseRefreshesCookie(t *testing.T) {
	e := newEnv(t)
	c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
	rec := e.get("/api/instances", c)
	e.want(rec, http.StatusOK)
	got := sessionCookie(rec)
	if got == nil || got.Value != c.Value || got.MaxAge != 30*24*3600 || !got.HttpOnly || got.SameSite != http.SameSiteStrictMode {
		t.Errorf("refreshed cookie = %+v", got)
	}
}

func TestMalformedStoredHashRejectsLogin(t *testing.T) {
	for _, h := range []string{
		"pbkdf2-sha256$600000$c2FsdA$aGFzaA",
		"pbkdf2-sha256$600000$salt$!!!",
		"pbkdf2-sha256$1$salt$aGFzaA",
		"md5$600000$salt$aGFzaA",
		"pbkdf2-sha256$600000$salt",
	} {
		dir := t.TempDir()
		content := `{"auth":{"mode":"local","username":"admin","passwordHash":"` + h + `"}}`
		if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		e := newEnvIn(t, dir)
		e.want(e.login("admin", "aGFzaA"), http.StatusUnauthorized)
	}
}

func TestBadJSONBody(t *testing.T) {
	e := newEnv(t)
	r := httptest.NewRequest(http.MethodPost, "http://"+host+"/api/auth/login", nil)
	r.Header.Set("X-Arrhub", "1")
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, r)
	e.want(rec, http.StatusBadRequest)
	e.errorMessage(rec)
}

func TestUsernameLength(t *testing.T) {
	e := newEnv(t)
	e.want(e.setup(strings.Repeat("u", 65), password), http.StatusBadRequest)
	e.mustSession(e.setup(strings.Repeat("u", 64), password), http.StatusNoContent)
	e = newEnv(t)
	e.mustSession(e.setup("u", password), http.StatusNoContent)
}

func TestModeChangeIsLogged(t *testing.T) {
	e := newEnv(t)
	c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
	e.want(e.do(http.MethodPut, "/api/auth/mode", fields{"mode": "none"}, withCookie(c)), http.StatusNoContent)
	if !strings.Contains(e.logs.String(), "level=WARN msg=\"login disabled") {
		t.Errorf("no warning about disabled login in log: %s", e.logs.String())
	}
	e.want(e.do(http.MethodPut, "/api/auth/mode", fields{"mode": "local"}, withCookie(c)), http.StatusNoContent)
	if !strings.Contains(e.logs.String(), "level=INFO msg=\"login enabled\"") {
		t.Errorf("no info about enabled login in log: %s", e.logs.String())
	}
}

func TestMiddlewareRejectsDotSegmentsAfterCleaning(t *testing.T) {
	cfg, err := config.Load([]string{"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	h := auth.New(cfg, slog.New(slog.DiscardHandler)).Middleware(http.HandlerFunc(ok200))
	for _, p := range []string{
		"/api/i/sonarr/%2e%2e/%2e%2e/auth/status",
		"/api/i/sonarr/..%2f..%2fauth%2fstatus",
		"/api/instances/x%2f..%2f..%2fauth%2fstatus",
		"/api/auth/./status",
		"/api/auth/x/%2e%2e/status",
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "http://"+host+p, nil))
		if rec.Code != http.StatusBadRequest {
			t.Errorf("GET %s = %d without login, want 400", p, rec.Code)
		}
	}
	for _, p := range []string{"/api/auth/status", "/healthz", "/"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "http://"+host+p, nil))
		if rec.Code != http.StatusOK {
			t.Errorf("GET %s = %d without login, want 200", p, rec.Code)
		}
	}
}
