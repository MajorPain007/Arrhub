package auth_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

type oidcView struct {
	Issuer      string `json:"issuer"`
	ClientID    string `json:"clientId"`
	SecretSet   bool   `json:"secretSet"`
	Locked      bool   `json:"locked"`
	RedirectURL string `json:"redirectUrl"`
}

func (e *env) loggedIn() *http.Cookie {
	e.t.Helper()
	return e.mustSession(e.setup("admin", password), http.StatusNoContent)
}

func (e *env) oidcView(c *http.Cookie, opts ...func(*http.Request)) oidcView {
	e.t.Helper()
	rec := e.get("/api/auth/oidc", c, opts...)
	e.want(rec, http.StatusOK)
	if strings.Contains(rec.Body.String(), "clientSecret") {
		e.t.Errorf("GET /api/auth/oidc returns a clientSecret field: %s", rec.Body.String())
	}
	var v oidcView
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		e.t.Fatal(err)
	}
	return v
}

func (e *env) saveOIDC(c *http.Cookie, issuer, secret string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodPut, "/api/auth/oidc", fields{"issuer": issuer, "clientId": clientID, "clientSecret": secret}, withCookie(c))
}

func (e *env) setMode(c *http.Cookie, mode string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodPut, "/api/auth/mode", fields{"mode": mode}, withCookie(c))
}

func TestOIDCSettingsNeedASession(t *testing.T) {
	e := newEnv(t)
	e.loggedIn()
	e.want(e.get("/api/auth/oidc", nil), http.StatusUnauthorized)
	e.want(e.saveOIDC(nil, "https://id.example.com", clientSecret), http.StatusUnauthorized)
	e.want(e.do(http.MethodPost, "/api/auth/oidc/test", fields{}), http.StatusUnauthorized)
}

func TestOIDCSecretNeverLeavesAndEmptyKeepsIt(t *testing.T) {
	e := newEnv(t)
	c := e.loggedIn()
	e.remember(clientSecret)
	if v := e.oidcView(c); v.SecretSet || v.Issuer != "" {
		t.Errorf("fresh view = %+v", v)
	}
	e.want(e.saveOIDC(c, "https://id.example.com/", clientSecret), http.StatusNoContent)
	e.want(e.saveOIDC(c, "https://id.example.com", ""), http.StatusNoContent)
	v := e.oidcView(c)
	if !v.SecretSet || v.Issuer != "https://id.example.com" || v.ClientID != clientID || v.Locked {
		t.Errorf("view = %+v", v)
	}
	if got := e.cfg.OIDC().ClientSecret; got != clientSecret {
		t.Error("empty secret did not keep the stored one")
	}
	if rec := e.saveOIDC(c, "http://id.example.com", ""); rec.Code != http.StatusBadRequest || !strings.Contains(e.errorMessage(rec), "https") {
		t.Errorf("http issuer: %d %s", rec.Code, rec.Body.String())
	}
}

func TestOIDCSettingsFromEnvAreLocked(t *testing.T) {
	e := newEnv(t, "ARRHUB_OIDC_ISSUER=https://id.example.com", "ARRHUB_OIDC_CLIENT_ID="+clientID, "ARRHUB_OIDC_CLIENT_SECRET="+clientSecret)
	e.remember(clientSecret)
	c := e.loggedIn()
	if v := e.oidcView(c); !v.Locked || !v.SecretSet || v.Issuer != "https://id.example.com" {
		t.Errorf("view = %+v", v)
	}
	rec := e.saveOIDC(c, "https://other.example.com", "x")
	e.want(rec, http.StatusConflict)
	if !strings.Contains(e.errorMessage(rec), "ARRHUB_OIDC_") {
		t.Errorf("message %q does not name the variables", e.errorMessage(rec))
	}
}

func TestOIDCRedirectURL(t *testing.T) {
	e := newEnv(t)
	c := e.loggedIn()
	if got := e.oidcView(c).RedirectURL; got != "http://"+host+"/api/auth/oidc/callback" {
		t.Errorf("redirectUrl from request = %q", got)
	}
	if got := e.oidcView(c, overTLS()).RedirectURL; got != "https://"+host+"/api/auth/oidc/callback" {
		t.Errorf("redirectUrl over TLS = %q", got)
	}
	p := newEnv(t, "ARRHUB_PUBLIC_URL=https://arrhub.example.org")
	pc := p.loggedIn()
	if got := p.oidcView(pc).RedirectURL; got != "https://arrhub.example.org/api/auth/oidc/callback" {
		t.Errorf("redirectUrl from ARRHUB_PUBLIC_URL = %q", got)
	}
}

func TestPublicURLHostPassesHostCheck(t *testing.T) {
	e := newEnv(t, "ARRHUB_PUBLIC_URL=https://arrhub.example.org")
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "https://arrhub.example.org/api/auth/status", nil))
	e.want(rec, http.StatusOK)
}

func TestOIDCTestConfiguration(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	c := e.loggedIn()
	rec := e.do(http.MethodPost, "/api/auth/oidc/test", fields{"issuer": idp.srv.URL, "clientId": clientID, "clientSecret": clientSecret}, withCookie(c))
	e.want(rec, http.StatusOK)
	var res struct {
		Issuer        string `json:"issuer"`
		Authorization string `json:"authorizationEndpoint"`
		Token         string `json:"tokenEndpoint"`
		JWKS          string `json:"jwksUri"`
		Keys          int    `json:"keys"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	if res.Issuer != idp.srv.URL || res.Token != idp.srv.URL+"/token" || res.Authorization != idp.srv.URL+"/authorize" || res.JWKS != idp.srv.URL+"/jwks" || res.Keys != 2 {
		t.Errorf("test result = %+v", res)
	}

	dead := httptest.NewServer(http.NotFoundHandler())
	dead.Close()
	rec = e.do(http.MethodPost, "/api/auth/oidc/test", fields{"issuer": dead.URL, "clientId": clientID, "clientSecret": clientSecret}, withCookie(c))
	e.want(rec, http.StatusBadGateway)
	if msg := e.errorMessage(rec); !strings.Contains(msg, dead.URL) {
		t.Errorf("message %q does not name the issuer", msg)
	}

	idp.mu.Lock()
	idp.issuer = "https://someone-else.example.com"
	idp.mu.Unlock()
	rec = e.do(http.MethodPost, "/api/auth/oidc/test", fields{"issuer": idp.srv.URL, "clientId": clientID, "clientSecret": clientSecret}, withCookie(c))
	e.want(rec, http.StatusBadGateway)
	if !strings.Contains(e.errorMessage(rec), "issuer") {
		t.Errorf("issuer mismatch message = %q", e.errorMessage(rec))
	}

	e.want(e.do(http.MethodPost, "/api/auth/oidc/test", fields{"issuer": "http://id.example.com", "clientId": clientID, "clientSecret": clientSecret}, withCookie(c)), http.StatusBadRequest)
}

func TestOIDCTestUsesStoredValuesForEmptyFields(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	c := e.loggedIn()
	e.want(e.saveOIDC(c, idp.srv.URL, clientSecret), http.StatusNoContent)
	e.want(e.do(http.MethodPost, "/api/auth/oidc/test", fields{}, withCookie(c)), http.StatusOK)
}

func TestModeOIDCNeedsSettingsWorkingProviderAndPassword(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	c := e.loggedIn()

	rec := e.setMode(c, "oidc")
	e.want(rec, http.StatusConflict)
	if msg := e.errorMessage(rec); !strings.Contains(msg, "issuer") || !strings.Contains(msg, "client secret") {
		t.Errorf("message %q does not say what is missing", msg)
	}

	dead := httptest.NewServer(http.NotFoundHandler())
	dead.Close()
	e.want(e.saveOIDC(c, dead.URL, clientSecret), http.StatusNoContent)
	e.want(e.setMode(c, "oidc"), http.StatusBadGateway)
	if got := e.cfg.Auth().Mode; got != "local" {
		t.Fatalf("mode = %q after a failed test", got)
	}

	e.want(e.saveOIDC(c, idp.srv.URL, ""), http.StatusBadRequest)
	e.want(e.saveOIDC(c, idp.srv.URL, clientSecret), http.StatusNoContent)
	e.want(e.setMode(c, "oidc"), http.StatusNoContent)
	s, _ := e.status(c)
	if s.Mode != "oidc" || !s.Authenticated {
		t.Errorf("status = %+v", s)
	}
	e.want(e.setMode(c, "none"), http.StatusNoContent)
	if got := e.cfg.Auth().Mode; got != "none" {
		t.Errorf("mode = %q, none and oidc are one setting", got)
	}
}

func TestOIDCSettingsChangeWhileActiveNeedsAWorkingProvider(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	c := e.loggedIn()
	e.want(e.saveOIDC(c, idp.srv.URL, clientSecret), http.StatusNoContent)
	e.want(e.setMode(c, "oidc"), http.StatusNoContent)
	dead := httptest.NewServer(http.NotFoundHandler())
	dead.Close()
	e.want(e.saveOIDC(c, dead.URL, "another-secret-value"), http.StatusBadGateway)
	e.want(e.do(http.MethodPut, "/api/auth/oidc", fields{"issuer": idp.srv.URL}, withCookie(c)), http.StatusNoContent)
	if e.cfg.OIDC().ClientID != clientID {
		t.Error("PUT without clientId emptied the client ID")
	}
	rec := e.saveOIDC(c, "https://other.example.com", "")
	e.want(rec, http.StatusConflict)
	if o := e.cfg.OIDC(); o.Issuer != idp.srv.URL || o.ClientSecret != clientSecret {
		t.Errorf("settings changed by rejected saves: issuer %q", o.Issuer)
	}
}

func TestOIDCTestWithoutSessionOnlyWhileSetupIsOpen(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		e.want(e.do(http.MethodPost, "/api/auth/oidc/test", fields{"issuer": "http://id.example.com"}), http.StatusBadRequest)
		time.Sleep(windowOpenFor + time.Second)
		e.want(e.do(http.MethodPost, "/api/auth/oidc/test", fields{"issuer": "http://id.example.com"}), http.StatusUnauthorized)
	})
}

func TestModeOIDCNeedsALocalPassword(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	e.want(e.setupMode("none"), http.StatusNoContent)
	e.want(e.saveOIDC(nil, idp.srv.URL, clientSecret), http.StatusNoContent)
	rec := e.setMode(nil, "oidc")
	e.want(rec, http.StatusConflict)
	if !strings.Contains(e.errorMessage(rec), "password") {
		t.Errorf("message %q does not mention the local password", e.errorMessage(rec))
	}
}

func (e *env) setupOIDC(issuer string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodPost, "/api/auth/setup", fields{"mode": "oidc", "username": "admin", "password": password, "issuer": issuer, "clientId": clientID, "clientSecret": clientSecret})
}

func TestOnboardingOffersOIDC(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	_, raw := e.status(nil)
	e.wantModes(raw, "local", "none", "oidc")

	e.want(e.do(http.MethodPost, "/api/auth/oidc/test", fields{"issuer": idp.srv.URL, "clientId": clientID, "clientSecret": clientSecret}), http.StatusOK)

	dead := httptest.NewServer(http.NotFoundHandler())
	dead.Close()
	e.want(e.setupOIDC(dead.URL), http.StatusBadGateway)
	e.wantNothingStored()

	c := e.mustSession(e.setupOIDC(idp.srv.URL), http.StatusNoContent)
	a := e.cfg.Auth()
	if a.Mode != "oidc" || a.Username != "admin" || a.PasswordHash == "" {
		t.Errorf("auth after OIDC setup = %+v", a)
	}
	if o := e.cfg.OIDC(); o.Issuer != idp.srv.URL || o.ClientSecret != clientSecret {
		t.Errorf("OIDC after setup = %+v", o)
	}
	if !e.isLoggedIn(c) {
		t.Error("not logged in after OIDC setup")
	}
	e.want(e.do(http.MethodPost, "/api/auth/oidc/test", fields{"issuer": idp.srv.URL, "clientId": clientID, "clientSecret": clientSecret}), http.StatusUnauthorized)
}

func TestLockedOIDCIgnoresValuesFromTheRequest(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t, "ARRHUB_AUTH_MODE=oidc", "ARRHUB_OIDC_ISSUER=http://127.0.0.1:1", "ARRHUB_OIDC_CLIENT_ID="+clientID, "ARRHUB_OIDC_CLIENT_SECRET="+clientSecret)
	e.remember(clientSecret)
	e.want(e.setupOIDC(idp.srv.URL), http.StatusBadGateway)
	if a := e.cfg.Auth(); a.PasswordHash != "" {
		t.Error("login stored although the locked issuer was not reachable")
	}
}

func TestAuthModeEnvOIDCOffersOnlyOIDCInOnboarding(t *testing.T) {
	e := newEnv(t, "ARRHUB_AUTH_MODE=oidc")
	_, raw := e.status(nil)
	e.wantModes(raw, "oidc")
}
