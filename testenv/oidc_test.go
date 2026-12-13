//go:build integration

package testenv

import (
	"encoding/json"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os/exec"
	"strings"
	"testing"
	"time"
)

const (
	pocketID     = "http://localhost:1411"
	pocketKey    = "88888888888888888888888888888888"
	oidcArrhub   = "http://localhost:9798"
	oidcName     = "arrhub-oidc-test"
	pocketDocker = "arrhubtest-pocketid-1"
)

func noRedirect(jar http.CookieJar) *http.Client {
	return &http.Client{Jar: jar, Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

func waitFor(t *testing.T, url string) {
	t.Helper()
	deadline := time.Now().Add(60 * time.Second)
	for {
		resp, err := http.Get(url)
		if err == nil {
			_ = resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				return
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("%s did not answer 200 within 60 seconds (are pocketid and arrhub-oidc running? see testenv/README.md)", url)
		}
		time.Sleep(500 * time.Millisecond)
	}
}

func pocket(t *testing.T, method, path string, body any, cookie string) answer {
	t.Helper()
	h := http.Header{"X-Api-Key": {pocketKey}}
	if cookie != "" {
		h = http.Header{"Cookie": {cookie}}
	}
	return fetch(t, noRedirect(nil), method, pocketID+path, body, h)
}

func pocketJSON(t *testing.T, a answer, want int, v any) {
	t.Helper()
	if a.status != want {
		t.Fatalf("Pocket ID answered %d %s, want %d", a.status, a.body, want)
	}
	if v != nil {
		if err := json.Unmarshal(a.body, v); err != nil {
			t.Fatalf("Pocket ID answer %s: %v", a.body, err)
		}
	}
}

type list struct {
	Data []struct{ ID, Username, Name string }
}

func pocketUser(t *testing.T) string {
	t.Helper()
	var users list
	pocketJSON(t, pocket(t, http.MethodGet, "/api/admin/users?search="+oidcName, nil, ""), http.StatusOK, &users)
	for _, u := range users.Data {
		if u.Username == oidcName {
			return u.ID
		}
	}
	var u struct{ ID string }
	pocketJSON(t, pocket(t, http.MethodPost, "/api/admin/users", map[string]any{"username": oidcName, "email": oidcName + "@example.com", "firstName": "arrhub", "lastName": "test"}, ""), http.StatusCreated, &u)
	return u.ID
}

func pocketClient(t *testing.T) (id, secret string) {
	t.Helper()
	var clients list
	pocketJSON(t, pocket(t, http.MethodGet, "/api/admin/clients?search="+oidcName, nil, ""), http.StatusOK, &clients)
	for _, c := range clients.Data {
		if c.Name == oidcName {
			pocketJSON(t, pocket(t, http.MethodDelete, "/api/admin/clients/"+c.ID, nil, ""), http.StatusNoContent, nil)
		}
	}
	var c struct {
		ID            string
		CreatedSecret struct{ Secret string }
	}
	pocketJSON(t, pocket(t, http.MethodPost, "/api/admin/clients", map[string]any{"name": oidcName, "callbackURLs": []string{oidcArrhub + "/api/auth/oidc/callback"}}, ""), http.StatusCreated, &c)
	return c.ID, c.CreatedSecret.Secret
}

func pocketSession(t *testing.T, userID string) string {
	t.Helper()
	var tok struct{ Token string }
	pocketJSON(t, pocket(t, http.MethodPost, "/api/admin/users/"+userID+"/one-time-access-token", map[string]string{"ttl": "5m"}, ""), http.StatusCreated, &tok)
	resp, err := http.Post(pocketID+"/api/one-time-access-token", "application/json", strings.NewReader(`{"token":"`+tok.Token+`"}`))
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	for _, c := range resp.Cookies() {
		if c.Name == "session_token" {
			return c.Name + "=" + c.Value
		}
	}
	t.Fatalf("Pocket ID set no session cookie, answer %d", resp.StatusCode)
	return ""
}

func oidcAdmin(t *testing.T) (*http.Client, string) {
	t.Helper()
	waitFor(t, pocketID+"/.well-known/openid-configuration")
	waitFor(t, oidcArrhub+"/healthz")
	clientID, secret := pocketClient(t)
	jar, _ := cookiejar.New(nil)
	c := &http.Client{Jar: jar, Timeout: 30 * time.Second}
	var status struct{ SetupRequired, SetupOpen bool }
	_ = json.Unmarshal(fetch(t, c, http.MethodGet, oidcArrhub+"/api/auth/status", nil, nil).body, &status)
	settings := map[string]string{"issuer": pocketID, "clientId": clientID, "clientSecret": secret}
	if status.SetupRequired {
		if !status.SetupOpen {
			t.Fatal("arrhub-oidc has no login yet and its 30 minutes for the setup are over: restart it, see testenv/README.md")
		}
		settings["mode"], settings["username"], settings["password"] = "oidc", user, password
		if a := fetch(t, c, http.MethodPost, oidcArrhub+"/api/auth/setup", settings, nil); a.status != http.StatusNoContent {
			t.Fatalf("setup with OIDC answered %d %s", a.status, a.body)
		}
		return c, clientID
	}
	if a := fetch(t, c, http.MethodPost, oidcArrhub+"/api/auth/login", map[string]string{"username": user, "password": password}, nil); a.status != http.StatusNoContent {
		t.Fatalf("local login answered %d %s; the arrhub-oidc volume holds another login, recreate it as described in testenv/README.md", a.status, a.body)
	}
	if a := fetch(t, c, http.MethodPut, oidcArrhub+"/api/auth/oidc", settings, nil); a.status != http.StatusNoContent {
		t.Fatalf("saving the OIDC settings answered %d %s", a.status, a.body)
	}
	if a := fetch(t, c, http.MethodPut, oidcArrhub+"/api/auth/mode", map[string]string{"mode": "oidc"}, nil); a.status != http.StatusNoContent {
		t.Fatalf("switching to OIDC answered %d %s", a.status, a.body)
	}
	return c, clientID
}

func location(t *testing.T, c *http.Client, url string, header http.Header) string {
	t.Helper()
	req, _ := http.NewRequest(http.MethodGet, url, nil)
	for k, v := range header {
		req.Header[k] = v
	}
	resp, err := c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode/100 != 3 {
		t.Fatalf("GET %s answered %d, want a redirect", url, resp.StatusCode)
	}
	return resp.Header.Get("Location")
}

func authorize(t *testing.T, authURL, cookie string) string {
	t.Helper()
	c := noRedirect(nil)
	next := authURL
	for range 5 {
		if strings.HasPrefix(next, oidcArrhub) {
			return next
		}
		if strings.HasPrefix(next, "/") {
			next = pocketID + next
		}
		u, _ := url.Parse(next)
		if u.Path == "/interaction/error" {
			return next
		}
		if id := u.Query().Get("interaction"); u.Path == "/interaction" && id != "" {
			var step struct {
				CurrentStep string
				Scopes      []string
			}
			pocketJSON(t, pocket(t, http.MethodGet, "/api/oidc/interactions/"+id, nil, cookie), http.StatusOK, &step)
			var done struct{ RedirectURL string }
			pocketJSON(t, pocket(t, http.MethodPost, "/api/oidc/interactions/"+id+"/complete", map[string]any{"step": step.CurrentStep, "scopes": step.Scopes}, cookie), http.StatusOK, &done)
			next = done.RedirectURL
			continue
		}
		next = location(t, c, next, http.Header{"Cookie": {cookie}})
	}
	t.Fatalf("Pocket ID did not send the browser back to arrhub, last stop %s", next)
	return ""
}

type oidcStatus struct {
	Mode          string
	Authenticated bool
	Username      string
}

func statusOf(t *testing.T, c *http.Client) oidcStatus {
	t.Helper()
	var s oidcStatus
	_ = json.Unmarshal(fetch(t, c, http.MethodGet, oidcArrhub+"/api/auth/status", nil, nil).body, &s)
	return s
}

func TestOIDCSignInWithPocketID(t *testing.T) {
	oidcAdmin(t)
	cookie := pocketSession(t, pocketUser(t))
	jar, _ := cookiejar.New(nil)
	browser := noRedirect(jar)
	if s := statusOf(t, browser); s.Mode != "oidc" || s.Authenticated {
		t.Fatalf("status before the sign-in: %+v", s)
	}
	authURL := location(t, browser, oidcArrhub+"/api/auth/oidc/start", nil)
	q := mustQuery(t, authURL)
	if !strings.HasPrefix(authURL, pocketID+"/authorize?") || q.Get("code_challenge_method") != "S256" || q.Get("redirect_uri") != oidcArrhub+"/api/auth/oidc/callback" {
		t.Fatalf("start sends the browser to %s", authURL)
	}
	callback := authorize(t, authURL, cookie)
	if got := location(t, browser, callback, nil); got != "/" {
		t.Fatalf("callback sends the browser to %s, want /", got)
	}
	if s := statusOf(t, browser); !s.Authenticated || s.Username != oidcName {
		t.Fatalf("status after the sign-in: %+v, want signed in as %s", s, oidcName)
	}
	if a := fetch(t, browser, http.MethodGet, oidcArrhub+"/api/instances", nil, nil); a.status != http.StatusOK {
		t.Errorf("instances with the OIDC session answered %d %s", a.status, a.body)
	}
	if got := location(t, browser, callback, nil); got != "/#/login/failed/expired" {
		t.Errorf("a second use of the callback sends the browser to %s", got)
	}
	if a := fetch(t, browser, http.MethodPost, oidcArrhub+"/api/auth/logout", nil, nil); a.status != http.StatusNoContent {
		t.Fatalf("logout answered %d %s", a.status, a.body)
	}
	if s := statusOf(t, browser); s.Authenticated {
		t.Errorf("status after the logout: %+v", s)
	}
	if a := fetch(t, browser, http.MethodGet, oidcArrhub+"/api/instances", nil, nil); a.status != http.StatusUnauthorized {
		t.Errorf("instances after the logout answered %d", a.status)
	}
}

func mustQuery(t *testing.T, raw string) url.Values {
	t.Helper()
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return u.Query()
}

func docker(t *testing.T, args ...string) {
	t.Helper()
	if out, err := exec.Command("limactl", append([]string{"shell", "arrhubtest", "docker"}, args...)...).CombinedOutput(); err != nil {
		t.Fatalf("docker %v: %v %s", args, err, out)
	}
}

func TestOIDCProviderDownShowsAnErrorAndKeepsTheEmergencyLogin(t *testing.T) {
	oidcAdmin(t)
	jar, _ := cookiejar.New(nil)
	browser := noRedirect(jar)
	authURL := location(t, browser, oidcArrhub+"/api/auth/oidc/start", nil)
	docker(t, "stop", pocketDocker)
	t.Cleanup(func() {
		docker(t, "start", pocketDocker)
		waitFor(t, pocketID+"/.well-known/openid-configuration")
	})
	callback := oidcArrhub + "/api/auth/oidc/callback?code=any&state=" + url.QueryEscape(mustQuery(t, authURL).Get("state"))
	if got := location(t, browser, callback, nil); got != "/#/login/failed/unreachable" {
		t.Fatalf("callback with the provider down sends the browser to %s", got)
	}
	if s := statusOf(t, browser); s.Authenticated {
		t.Fatalf("status after the failed sign-in: %+v", s)
	}
	if a := fetch(t, browser, http.MethodPost, oidcArrhub+"/api/auth/login", map[string]string{"username": user, "password": password}, nil); a.status != http.StatusNoContent {
		t.Fatalf("emergency login answered %d %s", a.status, a.body)
	}
	if s := statusOf(t, browser); !s.Authenticated || s.Mode != "oidc" {
		t.Errorf("status after the emergency login: %+v", s)
	}
}

func pocketGroup(t *testing.T) string {
	t.Helper()
	var groups list
	pocketJSON(t, pocket(t, http.MethodGet, "/api/admin/user-groups?search="+oidcName, nil, ""), http.StatusOK, &groups)
	for _, g := range groups.Data {
		if g.Name == oidcName {
			pocketJSON(t, pocket(t, http.MethodDelete, "/api/admin/user-groups/"+g.ID, nil, ""), http.StatusNoContent, nil)
		}
	}
	var g struct{ ID string }
	pocketJSON(t, pocket(t, http.MethodPost, "/api/admin/user-groups", map[string]string{"name": oidcName, "friendlyName": oidcName}, ""), http.StatusCreated, &g)
	return g.ID
}

func TestOIDCUserOutsideTheAllowedGroupIsRejected(t *testing.T) {
	_, clientID := oidcAdmin(t)
	cookie := pocketSession(t, pocketUser(t))
	group := pocketGroup(t)
	restrict := func(on bool, groups ...string) {
		t.Helper()
		pocketJSON(t, pocket(t, http.MethodPut, "/api/admin/clients/"+clientID, map[string]any{"name": oidcName, "callbackURLs": []string{oidcArrhub + "/api/auth/oidc/callback"}, "isGroupRestricted": on}, ""), http.StatusOK, nil)
		pocketJSON(t, pocket(t, http.MethodPut, "/api/admin/clients/"+clientID+"/allowed-user-groups", map[string][]string{"userGroupIds": append([]string{}, groups...)}, ""), http.StatusOK, nil)
	}
	t.Cleanup(func() {
		restrict(false)
		pocketJSON(t, pocket(t, http.MethodDelete, "/api/admin/user-groups/"+group, nil, ""), http.StatusNoContent, nil)
	})
	restrict(true, group)
	jar, _ := cookiejar.New(nil)
	browser := noRedirect(jar)
	stop := authorize(t, location(t, browser, oidcArrhub+"/api/auth/oidc/start", nil), cookie)
	if q := mustQuery(t, stop); !strings.HasPrefix(stop, pocketID+"/interaction/error?") || q.Get("code") != "oidc_access_denied" {
		t.Fatalf("Pocket ID sends a user outside the allowed group to %s, want its error page with oidc_access_denied", stop)
	}
	if s := statusOf(t, browser); s.Authenticated {
		t.Errorf("status after the rejected sign-in: %+v", s)
	}
}
