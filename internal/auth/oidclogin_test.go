package auth_test

import (
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

const stateCookie = "arrhub_oidc"

type flow struct {
	e        *env
	idp      *fakeIDP
	location *url.URL
	browser  *http.Cookie
}

func oidcEnv(t *testing.T, idp *fakeIDP, kv ...string) *env {
	t.Helper()
	e := newEnv(t, append([]string{"ARRHUB_AUTH_MODE=oidc", "ARRHUB_OIDC_ISSUER=" + idp.srv.URL, "ARRHUB_OIDC_CLIENT_ID=" + clientID, "ARRHUB_OIDC_CLIENT_SECRET=" + clientSecret}, kv...)...)
	e.remember(clientSecret)
	e.remember("access-token-value-xyz")
	return e
}

func (e *env) start(opts ...func(*http.Request)) *flow {
	e.t.Helper()
	rec := e.get("/api/auth/oidc/start", nil, opts...)
	e.want(rec, http.StatusSeeOther)
	loc, err := url.Parse(rec.Header().Get("Location"))
	if err != nil {
		e.t.Fatal(err)
	}
	f := &flow{e: e, location: loc}
	for _, c := range rec.Result().Cookies() {
		if c.Name == stateCookie {
			f.browser = c
		}
	}
	if f.browser == nil {
		e.t.Fatal("start set no state cookie")
	}
	return f
}

func (f *flow) q(k string) string {
	return f.location.Query().Get(k)
}

func (f *flow) callback(query string, c *http.Cookie) *httptest.ResponseRecorder {
	f.e.t.Helper()
	return f.e.get("/api/auth/oidc/callback?"+query, c)
}

func (f *flow) finish(token string) *httptest.ResponseRecorder {
	f.e.t.Helper()
	f.idp.setToken(token)
	f.e.remember(token)
	f.e.remember("code-for-" + f.q("state"))
	return f.callback(url.Values{"code": {"code-for-" + f.q("state")}, "state": {f.q("state")}}.Encode(), f.browser)
}

func (e *env) wantFailed(rec *httptest.ResponseRecorder, code, logPart string) {
	e.t.Helper()
	e.want(rec, http.StatusSeeOther)
	if got := rec.Header().Get("Location"); got != "/#/login/failed/"+code {
		e.t.Errorf("Location = %q, want /#/login/failed/%s", got, code)
	}
	if c := sessionCookie(rec); c != nil && c.Value != "" {
		e.t.Error("session cookie set on a failed OIDC login")
	}
	if !strings.Contains(e.logs.String(), logPart) {
		e.t.Errorf("log does not contain %q: %s", logPart, e.logs.String())
	}
}

func (e *env) newFlow(idp *fakeIDP) *flow {
	f := e.start()
	f.idp = idp
	return f
}

func TestOIDCStartRedirectsToTheProvider(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	f := e.newFlow(idp)
	if f.location.Scheme+"://"+f.location.Host+f.location.Path != idp.srv.URL+"/authorize" {
		t.Errorf("redirect target = %s", f.location)
	}
	want := map[string]string{"response_type": "code", "client_id": clientID, "scope": "openid profile email", "code_challenge_method": "S256", "redirect_uri": "http://" + host + "/api/auth/oidc/callback"}
	for k, v := range want {
		if got := f.q(k); got != v {
			t.Errorf("%s = %q, want %q", k, got, v)
		}
	}
	for _, k := range []string{"state", "nonce", "code_challenge"} {
		if len(f.q(k)) < 20 {
			t.Errorf("%s = %q is missing or too short", k, f.q(k))
		}
	}
	if f.q("state") == f.q("nonce") {
		t.Error("state and nonce are the same value")
	}
	if !f.browser.HttpOnly || f.browser.SameSite != http.SameSiteLaxMode || f.browser.MaxAge != 600 || f.browser.Secure || f.browser.Path != "/api/auth/oidc" {
		t.Errorf("state cookie = %+v", f.browser)
	}
	g := e.start(overTLS())
	if !g.browser.Secure || g.q("state") == f.q("state") {
		t.Errorf("second start over TLS: cookie %+v, same state %v", g.browser, g.q("state") == f.q("state"))
	}
}

func TestOIDCLoginCreatesASession(t *testing.T) {
	for _, alg := range []string{"RS256", "ES256"} {
		t.Run(alg, func(t *testing.T) {
			idp := newIDP(t)
			e := oidcEnv(t, idp)
			f := e.newFlow(idp)
			kid := "rsa1"
			if alg == "ES256" {
				kid = "ec1"
			}
			rec := f.finish(idp.sign(alg, kid, idp.claims(f.q("nonce"))))
			e.want(rec, http.StatusSeeOther)
			if rec.Header().Get("Location") != "/" {
				t.Errorf("Location = %q", rec.Header().Get("Location"))
			}
			c := sessionCookie(rec)
			if c == nil || c.Value == "" || !e.isLoggedIn(c) {
				t.Fatal("no working session after the OIDC login")
			}
			if s, _ := e.status(c); s.Username != "alice" || !s.Authenticated || s.Mode != "oidc" {
				t.Errorf("status = %+v", s)
			}
			form, user, pass := idp.lastToken()
			e.remember(form["code_verifier"])
			sum := sha256.Sum256([]byte(form["code_verifier"]))
			if b64(sum[:]) != f.q("code_challenge") || len(form["code_verifier"]) < 43 {
				t.Error("code_verifier does not match the S256 code_challenge")
			}
			if form["grant_type"] != "authorization_code" || form["code"] != "code-for-"+f.q("state") || form["redirect_uri"] != f.q("redirect_uri") {
				t.Errorf("token request = %v", form)
			}
			if user != clientID || pass != clientSecret {
				t.Error("token request without the client credentials")
			}
			if !strings.Contains(e.logs.String(), "alice") {
				t.Error("log does not name the user")
			}
		})
	}
}

func TestOIDCUsernameFallsBackToEmailThenSubject(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	for _, tc := range []struct {
		drop []string
		want string
	}{{[]string{"preferred_username"}, "alice@example.com"}, {[]string{"preferred_username", "email"}, "user-1234"}} {
		f := e.newFlow(idp)
		cl := idp.claims(f.q("nonce"))
		for _, k := range tc.drop {
			delete(cl, k)
		}
		c := sessionCookie(f.finish(idp.sign("RS256", "rsa1", cl)))
		if s, _ := e.status(c); s.Username != tc.want {
			t.Errorf("without %v: username = %q, want %q", tc.drop, s.Username, tc.want)
		}
	}
}

func TestOIDCRejectsBadTokens(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	now := time.Now().Unix()
	for _, tc := range []struct {
		name string
		mk   func(f *flow) string
	}{
		{"nonce", func(f *flow) string { return idp.sign("RS256", "rsa1", idp.claims("other-nonce")) }},
		{"aud", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			c["aud"] = "someone-else"
			return idp.sign("RS256", "rsa1", c)
		}},
		{"aud list without us", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			c["aud"] = []string{"a", "b"}
			return idp.sign("RS256", "rsa1", c)
		}},
		{"aud list with other azp", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			c["aud"], c["azp"] = []string{clientID, "b"}, "b"
			return idp.sign("RS256", "rsa1", c)
		}},
		{"iss", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			c["iss"] = "https://evil.example.com"
			return idp.sign("RS256", "rsa1", c)
		}},
		{"exp", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			c["exp"] = now - 120
			return idp.sign("RS256", "rsa1", c)
		}},
		{"no exp", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			delete(c, "exp")
			return idp.sign("RS256", "rsa1", c)
		}},
		{"iat", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			c["iat"] = now + 600
			return idp.sign("RS256", "rsa1", c)
		}},
		{"no iat", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			delete(c, "iat")
			return idp.sign("RS256", "rsa1", c)
		}},
		{"nbf", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			c["nbf"] = now + 600
			return idp.sign("RS256", "rsa1", c)
		}},
		{"no sub", func(f *flow) string {
			c := idp.claims(f.q("nonce"))
			delete(c, "sub")
			return idp.sign("RS256", "rsa1", c)
		}},
		{"alg none", func(f *flow) string { return idp.sign("none", "rsa1", idp.claims(f.q("nonce"))) }},
		{"alg HS256", func(f *flow) string { return idp.sign("HS256", "rsa1", idp.claims(f.q("nonce"))) }},
		{"alg RS256 with EC key", func(f *flow) string { return idp.sign("RS256", "ec1", idp.claims(f.q("nonce"))) }},
		{"unknown kid", func(f *flow) string { return idp.sign("RS256", "nobody", idp.claims(f.q("nonce"))) }},
		{"wrong signature", func(f *flow) string {
			tok := idp.sign("RS256", "rsa1", idp.claims(f.q("nonce")))
			other := idp.sign("RS256", "rsa1", idp.claims("x"))
			return tok[:strings.LastIndex(tok, ".")] + other[strings.LastIndex(other, "."):]
		}},
		{"garbage", func(*flow) string { return "not.a.jwt" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := e.newFlow(idp)
			e.wantFailed(f.finish(tc.mk(f)), "rejected", "OIDC login failed")
		})
	}
}

func TestOIDCAcceptsClockSkewWithinAMinute(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	f := e.newFlow(idp)
	c := idp.claims(f.q("nonce"))
	now := time.Now().Unix()
	c["exp"], c["iat"], c["nbf"] = now-30, now+30, now+30
	if s := sessionCookie(f.finish(idp.sign("RS256", "rsa1", c))); s == nil || !e.isLoggedIn(s) {
		t.Error("token within 60 s of clock skew rejected")
	}
}

func TestOIDCRejectsBadState(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	f := e.newFlow(idp)
	good := f.q("state")
	e.wantFailed(f.callback("code=x", f.browser), "expired", "OIDC login failed")
	e.wantFailed(f.callback("code=x&state=made-up-state-value", f.browser), "expired", "state")
	e.wantFailed(f.callback("code=x&state="+good, nil), "expired", "state")
	g := e.newFlow(idp)
	e.wantFailed(g.callback("code=x&state="+g.q("state"), &http.Cookie{Name: stateCookie, Value: "another-browser-value"}), "expired", "state")
	h := e.newFlow(idp)
	if s := sessionCookie(h.finish(idp.sign("RS256", "rsa1", idp.claims(h.q("nonce"))))); s == nil {
		t.Fatal("first use of a state failed")
	}
	e.wantFailed(h.finish(idp.sign("RS256", "rsa1", idp.claims(h.q("nonce")))), "expired", "state")
}

func TestOIDCStateExpiresAfterTenMinutes(t *testing.T) {
	idp := newIDP(t)
	idp.srv.Config.SetKeepAlivesEnabled(false)
	synctest.Test(t, func(t *testing.T) {
		e := oidcEnv(t, idp)
		f := e.newFlow(idp)
		time.Sleep(10*time.Minute + time.Second)
		e.wantFailed(f.callback("code=x&state="+f.q("state"), f.browser), "expired", "state")
	})
}

func TestOIDCKeepsAtMostHundredOpenLogins(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	first := e.newFlow(idp)
	var last *flow
	for i := range 100 {
		last = e.start(fromAddr(fmt.Sprintf("192.0.2.%d:1234", 100+i)))
		last.idp = idp
	}
	e.wantFailed(first.callback("code=x&state="+first.q("state"), first.browser), "expired", "state")
	if s := sessionCookie(last.finish(idp.sign("RS256", "rsa1", idp.claims(last.q("nonce"))))); s == nil {
		t.Error("newest login failed")
	}
}

func TestOIDCProviderErrorAndOutage(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	f := e.newFlow(idp)
	e.wantFailed(f.callback("error=access_denied&state="+f.q("state"), f.browser), "denied", "access_denied")

	g := e.newFlow(idp)
	idp.setTokenStatus(http.StatusBadRequest)
	e.wantFailed(g.finish("unused"), "rejected", "invalid_grant")
	idp.setTokenStatus(http.StatusOK)

	h := e.newFlow(idp)
	idp.srv.Close()
	e.wantFailed(h.finish("unused"), "unreachable", "OIDC login failed")

	down := newIDP(t)
	down.srv.Close()
	d := oidcEnv(t, down)
	d.wantFailed(d.get("/api/auth/oidc/start", nil), "unreachable", "OIDC login failed")
}

func TestOIDCStartNeedsModeOIDC(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t, "ARRHUB_OIDC_ISSUER="+idp.srv.URL, "ARRHUB_OIDC_CLIENT_ID="+clientID, "ARRHUB_OIDC_CLIENT_SECRET="+clientSecret)
	e.remember(clientSecret)
	e.wantFailed(e.get("/api/auth/oidc/start", nil), "config", "OIDC login failed")
}

func TestOIDCReloadsKeysForAnUnknownKidAtMostEveryFiveMinutes(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	f := e.newFlow(idp)
	if s := sessionCookie(f.finish(idp.sign("RS256", "rsa1", idp.claims(f.q("nonce"))))); s == nil {
		t.Fatal("first login failed")
	}
	hits := idp.hits()
	idp.setKid("rsa2")
	g := e.newFlow(idp)
	if s := sessionCookie(g.finish(idp.sign("RS256", "rsa2", idp.claims(g.q("nonce"))))); s == nil {
		t.Fatal("login with a rotated key failed")
	}
	if idp.hits() != hits+1 {
		t.Errorf("JWKS fetched %d times for one rotation, want 1", idp.hits()-hits)
	}
	h := e.newFlow(idp)
	e.wantFailed(h.finish(idp.sign("RS256", "rsa3", idp.claims(h.q("nonce")))), "rejected", "OIDC login failed")
	if idp.hits() != hits+1 {
		t.Error("JWKS fetched again within 5 minutes")
	}
}

func TestOIDCSeveralTabsShareTheBrowserCookie(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	one := e.newFlow(idp)
	two := e.start(withCookie(one.browser))
	two.idp = idp
	if two.browser.Value != one.browser.Value {
		t.Fatal("second tab got a new browser cookie, the first tab could not finish")
	}
	for _, f := range []*flow{two, one} {
		if s := sessionCookie(f.finish(idp.sign("RS256", "rsa1", idp.claims(f.q("nonce"))))); s == nil {
			t.Error("a tab could not finish its login")
		}
	}
}

func TestOIDCCachesDiscoveryForAnHourAndOnlyForTheStoredIssuer(t *testing.T) {
	a, b := newIDP(t), newIDP(t)
	a.srv.Config.SetKeepAlivesEnabled(false)
	b.srv.Config.SetKeepAlivesEnabled(false)
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		e.remember(clientSecret)
		c := e.loggedIn()
		e.want(e.saveOIDC(c, a.srv.URL, clientSecret), http.StatusNoContent)
		e.want(e.setMode(c, "oidc"), http.StatusNoContent)
		e.start()
		n := a.discoveries()
		e.start()
		if a.discoveries() != n {
			t.Error("discovery fetched again within the hour")
		}
		time.Sleep(59 * time.Minute)
		e.start()
		if a.discoveries() != n {
			t.Error("discovery fetched again before the hour is over")
		}
		time.Sleep(time.Minute + time.Second)
		e.start()
		if a.discoveries() != n+1 {
			t.Error("discovery not fetched again after an hour")
		}
		e.want(e.saveOIDC(c, b.srv.URL, clientSecret), http.StatusNoContent)
		if f := e.start(); !strings.HasPrefix(f.location.String(), b.srv.URL) {
			t.Errorf("start after an issuer change goes to %s", f.location)
		}
	})
}

func TestOIDCCallbackChecksTheModeAgain(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	c := e.loggedIn()
	e.want(e.saveOIDC(c, idp.srv.URL, clientSecret), http.StatusNoContent)
	e.want(e.setMode(c, "oidc"), http.StatusNoContent)
	f := e.newFlow(idp)
	e.want(e.setMode(c, "local"), http.StatusNoContent)
	e.wantFailed(f.finish(idp.sign("RS256", "rsa1", idp.claims(f.q("nonce")))), "config", "OIDC login failed")
}

func TestOIDCSendsSpecialCharactersInTheClientSecret(t *testing.T) {
	idp := newIDP(t)
	const odd = "a b+c:%x/y=z"
	e := newEnv(t, "ARRHUB_AUTH_MODE=oidc", "ARRHUB_OIDC_ISSUER="+idp.srv.URL, "ARRHUB_OIDC_CLIENT_ID="+clientID, "ARRHUB_OIDC_CLIENT_SECRET="+odd)
	f := e.newFlow(idp)
	f.finish(idp.sign("RS256", "rsa1", idp.claims(f.q("nonce"))))
	if _, user, pass := idp.lastToken(); user != clientID || pass != odd {
		t.Error("client credentials with special characters arrived changed")
	}
}

func TestLeavingModeOIDCEndsOIDCSessions(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	c := e.loggedIn()
	e.want(e.saveOIDC(c, idp.srv.URL, clientSecret), http.StatusNoContent)
	e.want(e.setMode(c, "oidc"), http.StatusNoContent)
	f := e.newFlow(idp)
	o := sessionCookie(f.finish(idp.sign("RS256", "rsa1", idp.claims(f.q("nonce")))))
	e.want(e.setMode(c, "local"), http.StatusNoContent)
	if e.isLoggedIn(o) {
		t.Error("OIDC session still valid after switching to local")
	}
	if !e.isLoggedIn(c) {
		t.Error("local session ended by the mode switch")
	}
}

func TestChangesNameTheOIDCUserOrLocal(t *testing.T) {
	idp := newIDP(t)
	e := newEnv(t)
	e.remember(clientSecret)
	c := e.loggedIn()
	e.want(e.saveOIDC(c, idp.srv.URL, clientSecret), http.StatusNoContent)
	e.want(e.setMode(c, "oidc"), http.StatusNoContent)
	f := e.newFlow(idp)
	o := sessionCookie(f.finish(idp.sign("RS256", "rsa1", idp.claims(f.q("nonce")))))
	e.want(e.setMode(o, "oidc"), http.StatusNoContent)
	e.want(e.login("admin", password), http.StatusNoContent)
	e.want(e.do(http.MethodPost, "/api/auth/password", fields{"current": password, "new": "another passphrase"}, withCookie(o)), http.StatusNoContent)
	for _, want := range []string{
		`msg="login successful" method=local user=local`,
		`msg="password changed, other sessions ended" user=alice`,
		`msg="OIDC settings saved" issuer=` + idp.srv.URL + ` user=local`,
		`msg="login enabled" mode=oidc user=local`,
		`msg="login enabled" mode=oidc user=alice`,
	} {
		if !strings.Contains(e.logs.String(), want) {
			t.Errorf("log does not contain %q", want)
		}
	}
}

func TestOIDCStartsFromOneAddressDoNotPushOutOthers(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	other := e.start(fromAddr("192.0.2.10:1234"))
	other.idp = idp
	flood := e.start(fromAddr("192.0.2.20:1234"))
	for range 150 {
		e.start(fromAddr("192.0.2.20:1234"))
	}
	e.wantFailed(flood.callback("code=x&state="+flood.q("state"), flood.browser), "expired", "state")
	if s := sessionCookie(other.finish(idp.sign("RS256", "rsa1", idp.claims(other.q("nonce"))))); s == nil {
		t.Error("a sign-in from another address was pushed out by many starts from one address")
	}
}

func TestOIDCKeepsTenOpenLoginsPerAddress(t *testing.T) {
	idp := newIDP(t)
	e := oidcEnv(t, idp)
	first := e.newFlow(idp)
	second := e.newFlow(idp)
	for range 8 {
		e.start()
	}
	if s := sessionCookie(first.finish(idp.sign("RS256", "rsa1", idp.claims(first.q("nonce"))))); s == nil {
		t.Fatal("one of ten open logins of an address was dropped")
	}
	e.start()
	e.start()
	e.wantFailed(second.callback("code=x&state="+second.q("state"), second.browser), "expired", "state")
}

func TestOIDCRemembersAFailedDiscoveryForTenSeconds(t *testing.T) {
	idp := newIDP(t)
	idp.srv.Config.SetKeepAlivesEnabled(false)
	idp.issuer = "https://someone-else.example.com"
	synctest.Test(t, func(t *testing.T) {
		e := oidcEnv(t, idp)
		e.wantFailed(e.get("/api/auth/oidc/start", nil), "rejected", "OIDC login failed")
		n := idp.discoveries()
		for range 20 {
			e.wantFailed(e.get("/api/auth/oidc/start", nil), "rejected", "OIDC login failed")
		}
		time.Sleep(9 * time.Second)
		e.wantFailed(e.get("/api/auth/oidc/start", nil), "rejected", "OIDC login failed")
		if got := idp.discoveries() - n; got != 0 {
			t.Errorf("discovery fetched %d more times within 10 s after a failure, want 0", got)
		}
		idp.mu.Lock()
		idp.issuer = ""
		idp.mu.Unlock()
		time.Sleep(time.Second)
		e.start()
		if got := idp.discoveries() - n; got != 1 {
			t.Errorf("discovery fetched %d times after 10 s, want 1", got)
		}
	})
}
