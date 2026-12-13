package auth_test

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	windowOpenFor = 30 * time.Minute
	restartHint   = "Restart the container to set up arrhub"
)

func fromAddr(a string) func(*http.Request) {
	return func(r *http.Request) { r.RemoteAddr = a }
}

func (e *env) setupMode(mode string, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodPost, "/api/auth/setup", fields{"mode": mode}, opts...)
}

func (e *env) flag(raw map[string]any, key string) bool {
	e.t.Helper()
	v, ok := raw[key].(bool)
	if !ok {
		e.t.Fatalf("status field %q is missing or not a bool: %v", key, raw)
	}
	return v
}

func (e *env) modes(raw map[string]any) []string {
	e.t.Helper()
	list, ok := raw["setupModes"].([]any)
	if !ok {
		e.t.Fatalf("status field setupModes is missing or not an array: %v", raw)
	}
	out := []string{}
	for _, v := range list {
		out = append(out, v.(string))
	}
	return out
}

func (e *env) wantModes(raw map[string]any, want ...string) {
	e.t.Helper()
	if got := e.modes(raw); !reflect.DeepEqual(got, want) {
		e.t.Errorf("setupModes = %v, want %v", got, want)
	}
}

func (e *env) wantNothingStored() {
	e.t.Helper()
	a := e.cfg.Auth()
	if a.PasswordHash != "" || a.Username != "" || a.Mode != config.ModeLocal {
		e.t.Errorf("auth stored although setup was rejected: %+v", a)
	}
}

func writeAuthFile(t *testing.T, dir, authJSON string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(`{"instances":[],"auth":`+authJSON+`}`), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestStatusOffersOnboardingWithBothModes(t *testing.T) {
	e := newEnv(t)
	s, raw := e.status(nil)
	if s.Mode != "local" || !s.SetupRequired || s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	if !e.flag(raw, "setupOpen") {
		t.Error("setupOpen false right after start")
	}
	if e.flag(raw, "modeLocked") {
		t.Error("modeLocked true without ARRHUB_AUTH_MODE")
	}
	e.wantModes(raw, "local", "none", "oidc")
}

func TestStatusAfterSetupIsClosed(t *testing.T) {
	e := newEnv(t)
	e.mustSession(e.setup("admin", password), http.StatusNoContent)
	s, raw := e.status(nil)
	if s.SetupRequired {
		t.Error("setupRequired true after setup")
	}
	if e.flag(raw, "setupOpen") {
		t.Error("setupOpen true although a password is set")
	}
}

func TestSetupLocalNeedsNoCode(t *testing.T) {
	e := newEnv(t)
	c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
	if !e.isLoggedIn(c) {
		t.Error("session from setup does not grant access")
	}
	if a := e.cfg.Auth(); a.Mode != "local" || a.Username != "admin" || a.PasswordHash == "" {
		t.Errorf("stored auth = %+v", a)
	}
}

func TestSetupIgnoresCodeField(t *testing.T) {
	e := newEnv(t)
	e.mustSession(e.do(http.MethodPost, "/api/auth/setup", fields{"mode": "local", "username": "admin", "password": password, "code": "bogus"}), http.StatusNoContent)
}

func TestSetupLocalValidation(t *testing.T) {
	e := newEnv(t)
	for name, f := range map[string]fields{
		"username 65 chars": {"mode": "local", "username": strings.Repeat("u", 65), "password": password},
		"password 9 chars":  {"mode": "local", "username": "admin", "password": "ninechars"},
		"no username":       {"mode": "local", "password": password},
	} {
		t.Run(name, func(t *testing.T) {
			e.t = t
			rec := e.do(http.MethodPost, "/api/auth/setup", f)
			e.want(rec, http.StatusBadRequest)
			if sessionCookie(rec) != nil {
				t.Error("cookie set on rejected setup")
			}
			e.wantNothingStored()
		})
	}
	e.t = t
	e.mustSession(e.setup(strings.Repeat("u", 64), tenChars), http.StatusNoContent)
}

func TestSetupNoneNeedsNoCredentials(t *testing.T) {
	e := newEnv(t)
	rec := e.setupMode("none")
	e.want(rec, http.StatusNoContent)
	if sessionCookie(rec) != nil {
		t.Error("cookie set for mode none")
	}
	s, _ := e.status(nil)
	if s.Mode != "none" || !s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	e.want(e.get("/api/instances", nil), http.StatusOK)
	if a := e.cfg.Auth(); a.Mode != "none" || a.PasswordHash != "" {
		t.Errorf("stored auth = %+v", a)
	}
	reloaded, err := config.Load([]string{"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + e.dir})
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Auth().Mode != "none" {
		t.Errorf("mode none not persisted: %+v", reloaded.Auth())
	}
}

func TestSetupAfterPasswordIsConflictAndNotCounted(t *testing.T) {
	e := newEnv(t)
	e.mustSession(e.setup("admin", password), http.StatusNoContent)
	for range 6 {
		e.want(e.setup("other", password), http.StatusConflict)
		e.want(e.setupMode("none"), http.StatusConflict)
	}
	if e.cfg.Auth().Mode != "local" || e.cfg.Auth().Username != "admin" {
		t.Errorf("auth changed by rejected setups: %+v", e.cfg.Auth())
	}
	e.mustSession(e.login("admin", password), http.StatusNoContent)
}

func TestSetupRejectsUnknownMode(t *testing.T) {
	e := newEnv(t)
	for _, m := range []string{"bogus", "LOCAL", "OIDC"} {
		rec := e.do(http.MethodPost, "/api/auth/setup", fields{"mode": m, "username": "admin", "password": password})
		e.want(rec, http.StatusBadRequest)
		if sessionCookie(rec) != nil {
			t.Errorf("cookie set for mode %q", m)
		}
	}
	e.wantNothingStored()
	if s, _ := e.status(nil); !s.SetupRequired {
		t.Error("setupRequired false after rejected setups")
	}
}

func TestSetupWindowClosesAfter30Minutes(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		time.Sleep(windowOpenFor - time.Second)
		if _, raw := e.status(nil); !e.flag(raw, "setupOpen") {
			t.Fatal("setupOpen false shortly before 30 minutes")
		}
		time.Sleep(2 * time.Second)
		s, raw := e.status(nil)
		if e.flag(raw, "setupOpen") {
			t.Error("setupOpen true after 30 minutes")
		}
		if !s.SetupRequired {
			t.Error("setupRequired must stay true while no password is set")
		}
	})
}

func TestSetupStillWorksJustBeforeWindowEnds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		time.Sleep(windowOpenFor - time.Second)
		e.mustSession(e.setup("admin", password), http.StatusNoContent)
	})
}

func TestSetupAfterWindowIsForbidden(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		time.Sleep(windowOpenFor + time.Second)
		for name, rec := range map[string]*httptest.ResponseRecorder{
			"local": e.setup("admin", password),
			"none":  e.setupMode("none"),
		} {
			e.want(rec, http.StatusForbidden)
			if msg := e.errorMessage(rec); !strings.Contains(msg, restartHint) {
				t.Errorf("%s: message %q lacks %q", name, msg, restartHint)
			}
			if sessionCookie(rec) != nil {
				t.Errorf("%s: cookie set after window", name)
			}
		}
		e.wantNothingStored()
		e.want(e.get("/api/instances", nil), http.StatusUnauthorized)
	})
}

func TestRestartOpensNewWindow(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		time.Sleep(windowOpenFor + time.Minute)
		e.want(e.setup("admin", password), http.StatusForbidden)

		again := newEnvIn(t, e.dir)
		s, raw := again.status(nil)
		if !s.SetupRequired || !again.flag(raw, "setupOpen") {
			t.Fatalf("restart did not reopen onboarding: %+v %v", s, raw)
		}
		again.mustSession(again.setup("admin", password), http.StatusNoContent)
	})
}

func TestRejectedSetupsAfterWindowFeedLoginLockout(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		time.Sleep(windowOpenFor + time.Second)
		const bad = "192.0.2.77:1234"
		const other = "192.0.2.88:1234"
		for i := range 5 {
			rec := e.setup("admin", password, fromAddr(bad))
			if rec.Code != http.StatusForbidden {
				t.Fatalf("rejection %d: status %d, want 403", i+1, rec.Code)
			}
		}
		rec := e.login("admin", password, fromAddr(bad))
		e.want(rec, http.StatusTooManyRequests)
		if wait := e.retryAfter(rec); wait < 1 {
			t.Errorf("Retry-After = %d", wait)
		}
		rec = e.setup("admin", password, fromAddr(bad))
		e.want(rec, http.StatusTooManyRequests)

		if rec := e.login("admin", password, fromAddr(other)); rec.Code == http.StatusTooManyRequests {
			t.Error("other address is locked")
		}
		e.want(e.setup("admin", password, fromAddr(other)), http.StatusForbidden)
	})
}

func TestStoredNoneAllowsLocalSetupAfterWindow(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		writeAuthFile(t, dir, `{"mode":"none"}`)
		e := newEnvIn(t, dir)
		time.Sleep(windowOpenFor + time.Hour)
		if s, _ := e.status(nil); s.Mode != "none" || !s.Authenticated {
			t.Fatalf("status = %+v", s)
		}
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
		if !e.isLoggedIn(c) {
			t.Error("session from setup does not grant access")
		}
		if a := e.cfg.Auth(); a.PasswordHash == "" || a.Username != "admin" {
			t.Errorf("stored auth = %+v", a)
		}
	})
}

func TestEnvNoneSkipsOnboarding(t *testing.T) {
	e := newEnv(t, "ARRHUB_AUTH_MODE=none")
	s, raw := e.status(nil)
	if s.Mode != "none" || !s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	if !e.flag(raw, "modeLocked") {
		t.Error("modeLocked false")
	}
	if e.flag(raw, "setupOpen") {
		t.Error("setupOpen true although the mode is fixed to none")
	}
	e.want(e.get("/api/instances", nil), http.StatusOK)
}

func TestEnvNoneBeatsStoredLocalPassword(t *testing.T) {
	dir := t.TempDir()
	writeAuthFile(t, dir, `{"mode":"local","username":"alice","passwordHash":"pbkdf2-sha256$600000$c2FsdA$aGFzaA"}`)
	e := newEnvIn(t, dir, "ARRHUB_AUTH_MODE=none")
	s, _ := e.status(nil)
	if s.Mode != "none" || !s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	e.want(e.get("/api/instances", nil), http.StatusOK)
}

func TestEnvLocalWithoutPasswordOffersOnlyLocal(t *testing.T) {
	e := newEnv(t, "ARRHUB_AUTH_MODE=local")
	s, raw := e.status(nil)
	if s.Mode != "local" || !s.SetupRequired || s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	if !e.flag(raw, "modeLocked") || !e.flag(raw, "setupOpen") {
		t.Errorf("modeLocked/setupOpen = %v/%v, want true/true", raw["modeLocked"], raw["setupOpen"])
	}
	e.wantModes(raw, "local")
	e.want(e.get("/api/instances", nil), http.StatusUnauthorized)
}

func TestStatusNamesOIDCFromEnv(t *testing.T) {
	_, raw := newEnv(t).status(nil)
	if newEnv(t).flag(raw, "oidcLocked") {
		t.Error("oidcLocked true without ARRHUB_OIDC_*")
	}
	e := newEnv(t, "ARRHUB_OIDC_ISSUER=https://id.example.com", "ARRHUB_OIDC_CLIENT_ID=arrhub", "ARRHUB_OIDC_CLIENT_SECRET=s3cret")
	if _, raw := e.status(nil); !e.flag(raw, "oidcLocked") {
		t.Error("oidcLocked false with ARRHUB_OIDC_*")
	}
}

func TestEnvLocalRejectsSetupNone(t *testing.T) {
	e := newEnv(t, "ARRHUB_AUTH_MODE=local")
	rec := e.setupMode("none")
	e.want(rec, http.StatusBadRequest)
	if sessionCookie(rec) != nil {
		t.Error("cookie set")
	}
	e.wantNothingStored()
	e.want(e.get("/api/instances", nil), http.StatusUnauthorized)
	e.mustSession(e.setup("admin", password), http.StatusNoContent)
}

func TestEnvLocalWithPasswordIsNormalLogin(t *testing.T) {
	dir := t.TempDir()
	writeAuthFile(t, dir, `{"mode":"none","username":"alice","passwordHash":"pbkdf2-sha256$600000$c2FsdA$aGFzaA"}`)
	e := newEnvIn(t, dir, "ARRHUB_AUTH_MODE=local")
	s, raw := e.status(nil)
	if s.Mode != "local" || s.SetupRequired || s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	if !e.flag(raw, "modeLocked") {
		t.Error("modeLocked false")
	}
	e.want(e.get("/api/instances", nil), http.StatusUnauthorized)
}

func TestInvalidEnvModeIsRejectedByLoad(t *testing.T) {
	_, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir(), "ARRHUB_AUTH_MODE=bogus"})
	if err == nil || !strings.Contains(err.Error(), "ARRHUB_AUTH_MODE") {
		t.Errorf("Load error = %v", err)
	}
}

func TestPutModeIsRefusedWhenModeIsLockedByEnv(t *testing.T) {
	e := newEnv(t, "ARRHUB_AUTH_MODE=none")
	e.want(e.do(http.MethodPut, "/api/auth/mode", fields{"mode": "local"}), http.StatusConflict)
	if s, _ := e.status(nil); s.Mode != "none" {
		t.Errorf("mode = %q after refused change", s.Mode)
	}

	l := newEnv(t, "ARRHUB_AUTH_MODE=local")
	c := l.mustSession(l.setup("admin", password), http.StatusNoContent)
	l.want(l.do(http.MethodPut, "/api/auth/mode", fields{"mode": "none"}, withCookie(c)), http.StatusConflict)
	if l.cfg.Auth().Mode != "local" {
		t.Errorf("mode = %q after refused change", l.cfg.Auth().Mode)
	}
	l.want(l.get("/api/instances", nil), http.StatusUnauthorized)
}

func TestPutModeLocalNeedsExistingPassword(t *testing.T) {
	e := newEnv(t)
	e.want(e.setupMode("none"), http.StatusNoContent)
	e.want(e.do(http.MethodPut, "/api/auth/mode", fields{"mode": "local"}), http.StatusConflict)
	if s, _ := e.status(nil); s.Mode != "none" || !s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	e.want(e.get("/api/instances", nil), http.StatusOK)
}

func TestResetReopensOnboardingEvenAfterStoredNone(t *testing.T) {
	dir := t.TempDir()
	writeAuthFile(t, dir, `{"mode":"none","username":"alice","passwordHash":"pbkdf2-sha256$600000$c2FsdA$aGFzaA"}`)
	e := newEnvIn(t, dir, "ARRHUB_RESET_PASSWORD=new-value-1")
	s, raw := e.status(nil)
	if s.Mode != "local" || !s.SetupRequired || s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	if !e.flag(raw, "setupOpen") {
		t.Error("setupOpen false after reset")
	}
	e.wantModes(raw, "local", "none", "oidc")
	e.want(e.get("/api/instances", nil), http.StatusUnauthorized)

	same := newEnvIn(t, dir, "ARRHUB_RESET_PASSWORD=new-value-1")
	e.want(same.setupMode("none"), http.StatusNoContent)
	again := newEnvIn(t, dir, "ARRHUB_RESET_PASSWORD=new-value-1")
	if s, _ := again.status(nil); s.Mode != "none" {
		t.Errorf("same reset value reset again: %+v", s)
	}
}

func TestNoSetupCodeInLog(t *testing.T) {
	e := newEnv(t)
	e.setup("admin", "short")
	if strings.Contains(e.logs.String(), "code=") {
		t.Errorf("log contains a setup code: %s", e.logs.String())
	}
}

func TestSetupClosesExactlyAfter30Minutes(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		time.Sleep(windowOpenFor)
		if _, raw := e.status(nil); e.flag(raw, "setupOpen") {
			t.Error("setupOpen true at exactly 30 minutes")
		}
		e.want(e.setup("admin", password), http.StatusForbidden)
	})
}

func TestStartLogNamesTheSetupOnlyWhileItIsNeeded(t *testing.T) {
	hint := func(e *env) bool { return strings.Contains(e.logs.String(), "within 30 minutes") }
	dir := t.TempDir()
	first := newEnvIn(t, dir)
	if !hint(first) {
		t.Errorf("start without login does not point to the setup: %s", first.logs.String())
	}
	first.mustSession(first.setup("admin", password), http.StatusNoContent)
	if second := newEnvIn(t, dir); hint(second) {
		t.Errorf("start with a login points to the setup: %s", second.logs.String())
	}
	if none := newEnv(t, "ARRHUB_AUTH_MODE=none"); hint(none) {
		t.Errorf("start in mode none points to the setup: %s", none.logs.String())
	}
}

func TestSetupUnderEnvModeReplacesStoredNone(t *testing.T) {
	idp := newIDP(t)
	for _, mode := range []string{"local", "oidc"} {
		t.Run(mode, func(t *testing.T) {
			dir := t.TempDir()
			writeAuthFile(t, dir, `{"mode":"none"}`)
			e := newEnvIn(t, dir, "ARRHUB_AUTH_MODE="+mode, "ARRHUB_OIDC_ISSUER="+idp.srv.URL, "ARRHUB_OIDC_CLIENT_ID="+clientID, "ARRHUB_OIDC_CLIENT_SECRET="+clientSecret)
			e.remember(clientSecret)
			setup := map[string]func() *httptest.ResponseRecorder{
				"local": func() *httptest.ResponseRecorder { return e.setup("admin", password) },
				"oidc":  func() *httptest.ResponseRecorder { return e.setupOIDC("") },
			}
			e.mustSession(setup[mode](), http.StatusNoContent)
			cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + dir})
			if err != nil {
				t.Fatal(err)
			}
			if a := cfg.Auth(); a.Mode != mode || a.PasswordHash == "" {
				t.Errorf("auth after restart without ARRHUB_AUTH_MODE = mode %q, password set %v; want mode %q with password", a.Mode, a.PasswordHash != "", mode)
			}
		})
	}
}
