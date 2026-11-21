package auth_test

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

var codePattern = regexp.MustCompile(`code=(\S+)`)

func (e *env) setupWithCode(user, pass, code string, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodPost, "/api/auth/setup", fields{"username": user, "password": pass, "code": code}, opts...)
}

func (e *env) setupLogLines() []string {
	var out []string
	for _, l := range strings.Split(e.logs.String(), "\n") {
		if strings.Contains(l, "setup code") {
			out = append(out, l)
		}
	}
	return out
}

func (e *env) setupCode() string {
	e.t.Helper()
	lines := e.setupLogLines()
	if len(lines) != 1 {
		e.t.Fatalf("want exactly one log line with \"setup code\", got %d in log:\n%s", len(lines), e.logs.String())
	}
	if !strings.Contains(lines[0], "level=WARN") {
		e.t.Errorf("setup code line is not WARN: %s", lines[0])
	}
	m := codePattern.FindStringSubmatch(lines[0])
	if m == nil {
		e.t.Fatalf("no code attribute in line: %s", lines[0])
	}
	return strings.Trim(m[1], `"`)
}

func TestSetupCodeLoggedAtStartWithoutPassword(t *testing.T) {
	e := newEnv(t)
	code := e.setupCode()
	if len(code) < 8 {
		t.Errorf("code %q is too short", code)
	}
	if strings.ContainsAny(code, " \t") {
		t.Errorf("code %q contains whitespace", code)
	}
}

func TestSetupCodeDiffersBetweenStarts(t *testing.T) {
	a := newEnv(t).setupCode()
	b := newEnv(t).setupCode()
	if a == b {
		t.Errorf("same code %q on two starts", a)
	}
}

func TestSetupCodeNotLoggedWhenPasswordSet(t *testing.T) {
	dir := t.TempDir()
	first := newEnvIn(t, dir)
	first.mustSession(first.setupWithCode("alice", password, first.setupCode()), http.StatusNoContent)
	second := newEnvIn(t, dir)
	if lines := second.setupLogLines(); len(lines) != 0 {
		t.Errorf("setup code logged although a password is set: %v", lines)
	}
}

func TestSetupWithRightCode(t *testing.T) {
	e := newEnv(t)
	c := e.mustSession(e.setupWithCode("alice", password, e.setupCode()), http.StatusNoContent)
	if !e.isLoggedIn(c) {
		t.Error("session cookie does not give access")
	}
	if e.cfg.Auth().Username != "alice" || e.cfg.Auth().PasswordHash == "" {
		t.Errorf("credentials not stored: %+v", e.cfg.Auth())
	}
}

func TestSetupCodeAcceptsLowerCaseAndSpaces(t *testing.T) {
	e := newEnv(t)
	code := strings.ToLower(e.setupCode())
	e.mustSession(e.setupWithCode("alice", password, "  "+code+" \t"), http.StatusNoContent)
}

func TestSetupWithoutCodeIsForbidden(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodPost, "/api/auth/setup", fields{"username": "alice", "password": password})
	e.want(rec, http.StatusForbidden)
	if msg := e.errorMessage(rec); !strings.Contains(strings.ToLower(msg), "log") {
		t.Errorf("message %q does not point to the log", msg)
	}
	if sessionCookie(rec) != nil {
		t.Error("session cookie set")
	}
	if e.cfg.Auth().PasswordHash != "" || e.cfg.Auth().Username != "" {
		t.Errorf("credentials stored: %+v", e.cfg.Auth())
	}
}

func TestSetupWithWrongCodeIsForbidden(t *testing.T) {
	e := newEnv(t)
	right := e.setupCode()
	for _, wrong := range []string{"WRONGCODE", right + "x", right[1:], " "} {
		rec := e.setupWithCode("alice", password, wrong)
		e.want(rec, http.StatusForbidden)
		if msg := e.errorMessage(rec); !strings.Contains(strings.ToLower(msg), "log") {
			t.Errorf("message %q does not point to the log", msg)
		}
		if sessionCookie(rec) != nil {
			t.Error("session cookie set")
		}
	}
	if e.cfg.Auth().PasswordHash != "" || e.cfg.Auth().Username != "" {
		t.Errorf("credentials stored: %+v", e.cfg.Auth())
	}
	e.mustSession(e.setupWithCode("alice", password, right), http.StatusNoContent)
}

func TestSetupWrongCodesAreRateLimited(t *testing.T) {
	e := newEnv(t)
	right := e.setupCode()
	for i := range 5 {
		e.want(e.setupWithCode("alice", password, "WRONG"+string(rune('A'+i))), http.StatusForbidden)
	}
	rec := e.setupWithCode("alice", password, right)
	e.want(rec, http.StatusTooManyRequests)
	e.retryAfter(rec)
	if e.cfg.Auth().PasswordHash != "" {
		t.Error("password stored while locked")
	}
}

func TestSetupWrongCodesLockOnlyThatAddress(t *testing.T) {
	e := newEnv(t)
	right := e.setupCode()
	for range 5 {
		e.want(e.setupWithCode("alice", password, "WRONG"), http.StatusForbidden)
	}
	other := func(r *http.Request) { r.RemoteAddr = "192.0.2.77:1234" }
	e.mustSession(e.setupWithCode("alice", password, right, other), http.StatusNoContent)
}

func TestSetupWrongCodesCountAsFailedLogins(t *testing.T) {
	e := newEnv(t)
	for range 3 {
		e.want(e.setupWithCode("alice", password, "WRONG"), http.StatusForbidden)
	}
	for range 2 {
		e.want(e.login("alice", wrongPass), http.StatusUnauthorized)
	}
	e.want(e.setupWithCode("alice", password, e.setupCode()), http.StatusTooManyRequests)
}

func TestSetupCodeCheckedBeforeValidation(t *testing.T) {
	e := newEnv(t)
	rec := e.setupWithCode("alice", "short", "WRONG")
	e.want(rec, http.StatusForbidden)
}

func TestSetupWhenPasswordSetAnswersConflictWithoutCountingCodes(t *testing.T) {
	dir := t.TempDir()
	first := newEnvIn(t, dir)
	first.mustSession(first.setupWithCode("alice", password, first.setupCode()), http.StatusNoContent)
	e := newEnvIn(t, dir)
	for range 6 {
		e.want(e.setupWithCode("mallory", password, "WRONGCODE"), http.StatusConflict)
	}
	e.mustSession(e.login("alice", password), http.StatusNoContent)
}
