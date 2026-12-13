package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type codedError struct {
	Error string            `json:"error"`
	Code  string            `json:"code"`
	Args  map[string]string `json:"args"`
}

func codedOf(t *testing.T, rec *httptest.ResponseRecorder, status int) codedError {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("status = %d, want %d (body %q)", rec.Code, status, rec.Body.String())
	}
	var c codedError
	if err := json.Unmarshal(rec.Body.Bytes(), &c); err != nil {
		t.Fatalf("body %q is not JSON: %v", rec.Body.String(), err)
	}
	return c
}

func wantCoded(t *testing.T, rec *httptest.ResponseRecorder, status int, code, errPrefix string) codedError {
	t.Helper()
	c := codedOf(t, rec, status)
	if c.Code != code {
		t.Errorf("code = %q, want %q (body %q)", c.Code, code, rec.Body.String())
	}
	if !strings.HasPrefix(c.Error, errPrefix) {
		t.Errorf("error = %q, want prefix %q", c.Error, errPrefix)
	}
	return c
}

func TestCodeWrongLoginKeepsEnglishMessage(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	rec := e.do(http.MethodPost, "/api/auth/login", `{"username":"admin","password":"`+wrongPass+`"}`, "X-Arrhub", "1")
	c := wantCoded(t, rec, http.StatusUnauthorized, "wrong_login", "")
	if c.Error != "wrong username or password" {
		t.Errorf("error = %q", c.Error)
	}
}

func TestCodeWrongPasswordOnPasswordChange(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	rec := e.do(http.MethodPost, "/api/auth/password", `{"current":"`+wrongPass+`","new":"another long password"}`, e.admin...)
	c := wantCoded(t, rec, http.StatusForbidden, "wrong_password", "")
	if c.Error != "current password is wrong" {
		t.Errorf("error = %q", c.Error)
	}
}

func TestCodePasswordShortOnSetup(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), "")
	rec := e.do(http.MethodPost, "/api/auth/setup", `{"mode":"local","username":"admin","password":"short"}`, "X-Arrhub", "1")
	wantCoded(t, rec, http.StatusBadRequest, "password_short", "password must have at least")
}

func TestCodePasswordExistsOnSecondSetup(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	rec := e.do(http.MethodPost, "/api/auth/setup", setupBody, "X-Arrhub", "1")
	wantCoded(t, rec, http.StatusConflict, "password_exists", "a password is already set")
}

func TestCodeLoginRequiredWithoutSession(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	rec := e.do(http.MethodGet, "/api/tokens", "", "X-Arrhub", "1")
	c := wantCoded(t, rec, http.StatusUnauthorized, "login_required", "")
	if c.Error != "login required" {
		t.Errorf("error = %q", c.Error)
	}
}

func TestCodeKeyChangeOnResetApiKeyCommand(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	rec := e.do(http.MethodPost, "/api/i/sonarr/api/v3/command", `{"name":"ResetApiKey"}`, e.admin...)
	wantCoded(t, rec, http.StatusForbidden, "key_change", "the API key cannot be changed through arrhub")
}

func TestCodeUnreachableCarriesInstanceReasonAndDetail(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	dead := newUpstream(t)
	url := dead.URL
	dead.Close()
	e.addInstance("radarr4k", "radarr", url)
	rec := e.do(http.MethodGet, "/api/i/radarr4k/api/v3/movie", "", e.admin...)
	c := wantCoded(t, rec, http.StatusBadGateway, "unreachable", "radarr4k unreachable: ")
	if c.Args["instance"] != "radarr4k" {
		t.Errorf("args.instance = %q, want radarr4k", c.Args["instance"])
	}
	if c.Args["reason"] == "" || !strings.HasSuffix(c.Error, c.Args["reason"]) {
		t.Errorf("args.reason = %q, want the plain text at the end of %q", c.Args["reason"], c.Error)
	}
	var raw map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	if d, _ := raw["detail"].(string); d == "" {
		t.Errorf("detail is missing in %q", rec.Body.String())
	}
}

func TestCodeTooManyCarriesSeconds(t *testing.T) {
	e := newRLEnv(t, "", true)
	rec := e.strictTrip("login", victim)
	c := wantCoded(t, rec, http.StatusTooManyRequests, "too_many", "too many ")
	secs := retryAfter(t, rec)
	if c.Args["seconds"] != secs {
		t.Errorf("args.seconds = %q, want %q (Retry-After)", c.Args["seconds"], secs)
	}
}
