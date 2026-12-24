package proxy_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

var lockedNames = []string{
	"bindAddress", "port", "sslPort", "enableSsl", "sslCertPath", "sslKeyPath", "sslCertPassword",
	"authenticationMethod", "authenticationRequired", "username", "password", "passwordConfirmation",
	"apiKey", "urlBase", "trustedNetworks", "allowedHosts", "updateScriptPath", "trustCgnatIpAddresses",
}

func isLocked(k string) bool {
	k = strings.ToLower(k)
	if strings.HasPrefix(k, "oidc") {
		return true
	}
	for _, n := range lockedNames {
		if strings.ToLower(n) == k {
			return true
		}
	}
	return false
}

func hostCurrent(key, pw, cert, oidc string) string {
	return fmt.Sprintf(`{"id":1,"bindAddress":"*","port":8989,"sslPort":9898,"enableSsl":false,"sslCertPath":"","sslKeyPath":"","sslCertPassword":%q,`+
		`"authenticationMethod":"forms","authenticationRequired":"enabled","username":"admin","password":%q,"passwordConfirmation":%q,`+
		`"apiKey":%q,"urlBase":"/x","trustedNetworks":"a","allowedHosts":"b","updateScriptPath":"","trustCgnatIpAddresses":false,`+
		`"oidcAuthority":"https://idp","oidcClientSecret":%q,"proxyPassword":"pp-current","logLevel":"info"}`,
		cert, pw, pw, key, oidc)
}

func hostApp(t *testing.T, current string, writeStatus int, writeBody string) *upstream {
	return newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte(current))
			return
		}
		w.WriteHeader(writeStatus)
		_, _ = w.Write([]byte(writeBody))
	})
}

func (u *upstream) writes() []seen {
	u.mu.Lock()
	defer u.mu.Unlock()
	var out []seen
	for _, r := range u.reqs {
		if r.method != http.MethodGet {
			out = append(out, r)
		}
	}
	return out
}

func (u *upstream) reads() []seen {
	u.mu.Lock()
	defer u.mu.Unlock()
	var out []seen
	for _, r := range u.reqs {
		if r.method == http.MethodGet {
			out = append(out, r)
		}
	}
	return out
}

func decodeObject(t *testing.T, b []byte) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatalf("not a JSON object: %v: %s", err, b)
	}
	return m
}

var hostTypes = []struct{ typ, key, path string }{
	{"sonarr", sonarrKey, "api/v3/config/host"},
	{"radarr", radarrKey, "api/v3/config/host/1"},
	{"prowlarr", prowlarrKey, "api/v1/config/host/1"},
}

func TestHostConfigAnswersHideSecretValues(t *testing.T) {
	secretKeys := map[string]bool{"password": true, "proxypassword": true, "sslcertpassword": true, "oidcclientsecret": true}
	filled := `{"id":1,"password":"pw-hash-1","ProxyPassword":"proxy-pw-2","SSLCERTPASSWORD":"cert-pw-3","oidcClientSecret":"oidc-sec-4","port":8989,"urlBase":"/x"}`
	empty := `{"id":1,"password":"","proxyPassword":"","sslCertPassword":"","OidcClientSecret":"","port":8989,"urlBase":"/x"}`
	mixed := `{"id":1,"password":"pw-hash-1","proxyPassword":"","sslCertPassword":"cert-pw-3","oidcClientSecret":"","port":8989}`
	for _, h := range hostTypes {
		for _, body := range []string{filled, empty, mixed} {
			for _, c := range []struct {
				method string
				status int
			}{{http.MethodGet, 200}, {http.MethodPut, 200}, {http.MethodPut, 202}, {http.MethodPut, 400}, {http.MethodPost, 500}} {
				t.Run(fmt.Sprintf("%s %s %d %s", h.typ, c.method, c.status, body), func(t *testing.T) {
					u := hostApp(t, body, c.status, body)
					e := newEnv(t, instance("x", h.typ, u.URL, h.key))
					e.secrets = append(e.secrets, "pw-hash-1", "proxy-pw-2", "cert-pw-3", "oidc-sec-4")
					rec := e.do(c.method, "/api/i/x/"+h.path, strings.NewReader("{}"))
					if c.method == http.MethodGet && rec.Code != c.status {
						t.Fatalf("status = %d, want %d", rec.Code, c.status)
					}
					if rec.Code != c.status && c.method != http.MethodGet {
						t.Fatalf("status = %d, want %d: %s", rec.Code, c.status, rec.Body.String())
					}
					got := decodeObject(t, rec.Body.Bytes())
					want := decodeObject(t, []byte(body))
					for k, v := range want {
						if s, ok := v.(string); ok && s != "" && secretKeys[strings.ToLower(k)] {
							want[k] = "(hidden)"
						}
					}
					if !reflect.DeepEqual(got, want) {
						t.Errorf("answer = %v, want %v", got, want)
					}
				})
			}
		}
	}
}

func TestHostConfigAnswerHidesSecretsUnderOtherPathSpellings(t *testing.T) {
	for _, p := range []string{"API/V3/Config/Host/1", "api/v3/config/host", "api/v5/config/host/7", "api/config/host"} {
		t.Run(p, func(t *testing.T) {
			u := hostApp(t, `{"password":"pw-hash-1","port":1}`, 200, `{"password":"pw-hash-1","port":1}`)
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
			e.secrets = append(e.secrets, "pw-hash-1")
			rec := e.do(http.MethodGet, "/api/i/x/"+p, nil)
			if got := decodeObject(t, rec.Body.Bytes()); got["password"] != "(hidden)" || got["port"] != float64(1) {
				t.Errorf("answer = %v, want password hidden and port kept", got)
			}
		})
	}
}

type hostCase struct {
	name    string
	current string
	body    string
	status  int
	extra   string
	names   []string
}

func TestHostConfigWriteIsCheckedAgainstTheCurrentConfig(t *testing.T) {
	std := hostCurrent("KEY", "pw-hash", "cert-pw", "oidc-sec")
	blank := hostCurrent("KEY", "", "", "")
	cases := []hostCase{
		{name: "unlocked field only", body: `{"logLevel":"debug"}`, status: 200, extra: `{"logLevel":"debug"}`},
		{name: "same port passes", body: `{"port":8989,"logLevel":"debug"}`, status: 200, extra: `{"logLevel":"debug"}`},
		{name: "port changed", body: `{"port":9000}`, status: 403, names: []string{"port"}},
		{name: "port and sslPort changed", body: `{"port":9000,"sslPort":1}`, status: 403, names: []string{"port", "sslPort"}},
		{name: "other spelling of port with a new value", body: `{"Port":9000}`, status: 403, names: []string{"port"}},
		{name: "other spelling of port with the current value", body: `{"Port":8989}`, status: 200},
		{name: "two spellings with the current value", body: `{"port":8989,"PORT":8989}`, status: 200},
		{name: "two spellings and one differs", body: `{"port":8989,"PORT":9000}`, status: 403, names: []string{"port"}},
		{name: "authenticationMethod missing", body: `{"port":8989}`, status: 200},
		{name: "authenticationMethod changed", body: `{"authenticationMethod":"none"}`, status: 403, names: []string{"authenticationMethod"}},
		{name: "enableSsl changed", body: `{"enableSsl":true}`, status: 403, names: []string{"enableSsl"}},
		{name: "urlBase changed", body: `{"urlBase":"/y"}`, status: 403, names: []string{"urlBase"}},
		{name: "username changed", body: `{"username":"root"}`, status: 403, names: []string{"username"}},
		{name: "trustedNetworks changed", body: `{"trustedNetworks":"0.0.0.0/0"}`, status: 403, names: []string{"trustedNetworks"}},
		{name: "allowedHosts changed", body: `{"allowedHosts":"*"}`, status: 403, names: []string{"allowedHosts"}},
		{name: "updateScriptPath changed", body: `{"updateScriptPath":"/bin/sh"}`, status: 403, names: []string{"updateScriptPath"}},
		{name: "trustCgnatIpAddresses changed", body: `{"trustCgnatIpAddresses":true}`, status: 403, names: []string{"trustCgnatIpAddresses"}},
		{name: "oidc prefix changed", body: `{"oidcAuthority":"https://evil"}`, status: 403, names: []string{"oidcAuthority"}},
		{name: "oidc prefix added", body: `{"oidcNew":"x"}`, status: 403, names: []string{"oidcNew"}},
		{name: "oidc prefix unchanged", body: `{"oidcAuthority":"https://idp"}`, status: 200},
		{name: "password plaintext", body: `{"password":"hunter2"}`, status: 403, names: []string{"password"}},
		{name: "password equal to the current hash", body: `{"password":"pw-hash"}`, status: 403, names: []string{"password"}},
		{name: "password hidden placeholder", body: `{"password":"(hidden)"}`, status: 200},
		{name: "password stars", body: `{"password":"********"}`, status: 200},
		{name: "password empty while set", body: `{"password":""}`, status: 403, names: []string{"password"}},
		{name: "password empty while empty", current: blank, body: `{"password":""}`, status: 200},
		{name: "password plaintext while empty", current: blank, body: `{"password":"x"}`, status: 403, names: []string{"password"}},
		{name: "passwordConfirmation changed", body: `{"passwordConfirmation":"other"}`, status: 403, names: []string{"passwordConfirmation"}},
		{name: "sslCertPassword stars", body: `{"sslCertPassword":"********"}`, status: 200},
		{name: "sslCertPassword new", body: `{"sslCertPassword":"new-cert"}`, status: 403, names: []string{"sslCertPassword"}},
		{name: "sslCertPassword equal to the current value", body: `{"sslCertPassword":"cert-pw"}`, status: 403, names: []string{"sslCertPassword"}},
		{name: "sslCertPassword other spelling new", body: `{"SSLCERTPASSWORD":"new-cert"}`, status: 403, names: []string{"sslCertPassword"}},
		{name: "oidcClientSecret new", body: `{"oidcClientSecret":"new-sec"}`, status: 403, names: []string{"oidcClientSecret"}},
		{name: "oidcClientSecret hidden", body: `{"oidcClientSecret":"(hidden)"}`, status: 200},
		{name: "secrets empty while empty", current: blank, body: `{"sslCertPassword":"","oidcClientSecret":"","password":""}`, status: 200},
		{name: "apiKey other value", body: `{"apiKey":"0123456789abcdef0123456789abcdef"}`, status: 403, names: []string{"apiKey"}},
		{name: "apiKey equal to the stored key", body: `{"apiKey":"KEY"}`, status: 403, names: []string{"apiKey"}},
		{name: "apiKey other spelling", body: `{"ApiKey":"other"}`, status: 403, names: []string{"apiKey"}},
		{name: "apiKey hidden", body: `{"apiKey":"(hidden)"}`, status: 200},
		{name: "apiKey stars", body: `{"apiKey":"********"}`, status: 200},
		{name: "apiKey empty", body: `{"apiKey":""}`, status: 403, names: []string{"apiKey"}},
		{name: "proxyPassword hidden", body: `{"proxyPassword":"(hidden)"}`, status: 200, extra: `{"proxyPassword":"pp-current"}`},
		{name: "proxyPassword stars", body: `{"proxyPassword":"********"}`, status: 200, extra: `{"proxyPassword":"pp-current"}`},
		{name: "proxyPassword other spelling hidden", body: `{"ProxyPassword":"(hidden)"}`, status: 200, extra: `{"ProxyPassword":"pp-current"}`},
		{name: "proxyPassword new", body: `{"proxyPassword":"new-secret"}`, status: 200, extra: `{"proxyPassword":"new-secret"}`},
		{name: "proxyPassword other spelling new", body: `{"PROXYPASSWORD":"new-secret"}`, status: 200, extra: `{"PROXYPASSWORD":"new-secret"}`},
		{name: "proxyPassword cleared", body: `{"proxyPassword":""}`, status: 200, extra: `{"proxyPassword":""}`},
		{name: "mixed forbidden and allowed", body: `{"port":1,"logLevel":"debug","apiKey":"(hidden)"}`, status: 403, names: []string{"port"}},
	}
	for _, h := range hostTypes {
		for _, c := range cases {
			t.Run(h.typ+" "+c.name, func(t *testing.T) {
				cur := c.current
				if cur == "" {
					cur = std
				}
				cur = strings.ReplaceAll(cur, "KEY", h.key)
				body := strings.ReplaceAll(c.body, "KEY", h.key)
				u := hostApp(t, cur, 200, `{"id":1}`)
				e := newEnv(t, instance("x", h.typ, u.URL, h.key))
				e.secrets = append(e.secrets, "pw-hash", "cert-pw", "oidc-sec", "pp-current")
				rec := e.do(http.MethodPut, "/api/i/x/"+h.path, strings.NewReader(body))
				if c.status == 403 {
					msg := jsonError(t, rec, 403)
					for _, n := range c.names {
						if !strings.Contains(strings.ToLower(msg), strings.ToLower(n)) {
							t.Errorf("error %q does not name %s", msg, n)
						}
					}
					if len(u.writes()) != 0 {
						t.Errorf("app received %d write calls, want none", len(u.writes()))
					}
					return
				}
				if rec.Code != 200 {
					t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
				}
				w := u.writes()
				if len(w) != 1 {
					t.Fatalf("app received %d write calls, want 1", len(w))
				}
				want := map[string]any{}
				for k, v := range decodeObject(t, []byte(cur)) {
					if isLocked(k) {
						want[k] = v
					}
				}
				for k, v := range decodeObject(t, []byte(body)) {
					if !isLocked(k) {
						want[k] = v
					}
				}
				if c.extra != "" {
					for k, v := range decodeObject(t, []byte(c.extra)) {
						want[k] = v
					}
				}
				if got := decodeObject(t, w[0].body); !reflect.DeepEqual(got, want) {
					t.Errorf("app received %v, want %v", got, want)
				}
			})
		}
	}
}

func TestHostConfigWriteReadsTheCurrentConfigFirstWithTheStoredKey(t *testing.T) {
	for _, c := range []struct{ typ, key, path, method, readPath string }{
		{"sonarr", sonarrKey, "api/v3/config/host/1", http.MethodPut, "/api/v3/config/host"},
		{"radarr", radarrKey, "api/v3/config/host", http.MethodPost, "/api/v3/config/host"},
		{"prowlarr", prowlarrKey, "api/v1/config/host/1", http.MethodPut, "/api/v1/config/host"},
		{"sonarr", sonarrKey, "API/V3/Config/Host/1", "put", "/api/v3/config/host"},
		{"sonarr", sonarrKey, "api/v3/config/host/1", "Put", "/api/v3/config/host"},
		{"sonarr", sonarrKey, "api/v3/config/host/1", "post", "/api/v3/config/host"},
	} {
		t.Run(c.typ+" "+c.method+" "+c.path, func(t *testing.T) {
			u := hostApp(t, hostCurrent(c.key, "h", "c", "o"), 200, `{}`)
			e := newEnv(t, instance("x", c.typ, u.URL, c.key))
			rec := e.do(c.method, "/api/i/x/"+c.path, strings.NewReader(`{"port":9000}`), withHeader("X-Api-Key", browserKey))
			jsonError(t, rec, 403)
			r := u.reads()
			if len(r) != 1 {
				t.Fatalf("app received %d reads, want 1", len(r))
			}
			if strings.ToLower(r[0].path) != c.readPath {
				t.Errorf("read path = %q, want %q", r[0].path, c.readPath)
			}
			if r[0].header.Get("X-Api-Key") != c.key {
				t.Errorf("read used key %q, want the stored key", r[0].header.Get("X-Api-Key"))
			}
			if len(u.writes()) != 0 {
				t.Errorf("app received a write call")
			}
		})
	}
}

func TestHostConfigWriteWithLowercaseMethodAndUppercasePathReachesTheApp(t *testing.T) {
	u := hostApp(t, hostCurrent(sonarrKey, "pw-hash-h", "c", "o"), 202, `{"id":1,"password":"pw-hash-h"}`)
	e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
	e.secrets = append(e.secrets, "pw-hash-h")
	rec := e.do("put", "/api/i/x/API/V3/Config/Host/1", strings.NewReader(`{"logLevel":"debug","apiKey":"(hidden)"}`))
	if rec.Code != 202 {
		t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
	}
	w := u.writes()
	if len(w) != 1 || strings.ToLower(w[0].method) != "put" {
		t.Fatalf("writes = %v", w)
	}
	if got := decodeObject(t, w[0].body); got["apiKey"] != sonarrKey || got["logLevel"] != "debug" {
		t.Errorf("app received %v", got)
	}
	if got := decodeObject(t, rec.Body.Bytes()); got["password"] != "(hidden)" {
		t.Errorf("answer = %v, want password hidden", got)
	}
}

func TestHostConfigWriteFailsWithBadGatewayWhenTheCurrentConfigIsUnreadable(t *testing.T) {
	reads := map[string]func(w http.ResponseWriter){
		"status 500":     func(w http.ResponseWriter) { w.WriteHeader(500) },
		"status 404":     func(w http.ResponseWriter) { w.WriteHeader(404) },
		"status 401":     func(w http.ResponseWriter) { w.WriteHeader(401) },
		"array":          func(w http.ResponseWriter) { _, _ = w.Write([]byte(`[]`)) },
		"string":         func(w http.ResponseWriter) { _, _ = w.Write([]byte(`"x"`)) },
		"null":           func(w http.ResponseWriter) { _, _ = w.Write([]byte(`null`)) },
		"html":           func(w http.ResponseWriter) { _, _ = w.Write([]byte(`<html></html>`)) },
		"empty":          func(w http.ResponseWriter) {},
		"500 with JSON":  func(w http.ResponseWriter) { w.WriteHeader(500); _, _ = w.Write([]byte(`{"port":8989}`)) },
		"two JSON items": func(w http.ResponseWriter) { _, _ = w.Write([]byte(`{"port":8989} {"port":1}`)) },
	}
	for name, read := range reads {
		for _, h := range hostTypes {
			t.Run(h.typ+" "+name, func(t *testing.T) {
				u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
					if r.Method == http.MethodGet {
						read(w)
						return
					}
					_, _ = w.Write([]byte(`{}`))
				})
				e := newEnv(t, instance("x", h.typ, u.URL, h.key))
				rec := e.do(http.MethodPut, "/api/i/x/"+h.path, strings.NewReader(`{"port":8989}`))
				jsonError(t, rec, http.StatusBadGateway)
				if len(u.writes()) != 0 {
					t.Errorf("app received a write call")
				}
			})
		}
	}
	t.Run("app unreachable", func(t *testing.T) {
		e := newEnv(t, instance("x", "sonarr", closedURL(t), sonarrKey))
		rec := e.do(http.MethodPut, "/api/i/x/api/v3/config/host/1", strings.NewReader(`{"port":8989}`))
		jsonError(t, rec, http.StatusBadGateway)
	})
}

func TestHostConfigWriteWithoutJSONObjectStaysBadRequest(t *testing.T) {
	for _, body := range []string{``, `null`, `[]`, `"x"`, `{"port":`, `{} {}`} {
		t.Run(body, func(t *testing.T) {
			u := hostApp(t, hostCurrent(sonarrKey, "h", "c", "o"), 200, `{}`)
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
			rec := e.do(http.MethodPost, "/api/i/x/api/v3/config/host", strings.NewReader(body))
			jsonError(t, rec, http.StatusBadRequest)
			if len(u.writes()) != 0 {
				t.Errorf("app received a write call")
			}
		})
	}
}

func TestHostConfigRulesDoNotApplyToSabnzbd(t *testing.T) {
	u := hostApp(t, `{"port":1}`, 200, `{"port":2}`)
	e := newEnv(t, instance("x", "sabnzbd", u.URL, sabKey))
	rec := e.do(http.MethodPut, "/api/i/x/api", strings.NewReader(`{"port":9000}`))
	if rec.Code != 200 || len(u.reads()) != 0 || len(u.writes()) != 1 {
		t.Errorf("status = %d with %d reads and %d writes, want a plain pass-through", rec.Code, len(u.reads()), len(u.writes()))
	}
}

func TestOtherPathsAreNotTreatedAsHostConfig(t *testing.T) {
	for _, p := range []string{"api/v3/config/hostx", "api/v3/config/ui", "api/v3/myconfig/host"} {
		t.Run(p, func(t *testing.T) {
			u := hostApp(t, `{"port":1}`, 200, `{"port":2,"password":"visible"}`)
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
			rec := e.do(http.MethodPut, "/api/i/x/"+p, strings.NewReader(`{"port":9000}`))
			if rec.Code != 200 || len(u.reads()) != 0 {
				t.Errorf("status = %d with %d reads, want a plain pass-through", rec.Code, len(u.reads()))
			}
		})
	}
}

func TestHostConfigRefusalNamesEachFieldOnce(t *testing.T) {
	u := hostApp(t, hostCurrent(sonarrKey, "pw-hash", "cert-pw", "oidc-sec"), 200, `{"id":1}`)
	e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
	e.secrets = append(e.secrets, "pw-hash", "cert-pw", "oidc-sec", "pp-current")
	rec := e.do(http.MethodPut, "/api/i/x/api/v3/config/host", strings.NewReader(`{"port":1,"PORT":2,"Port":3}`))
	if msg := jsonError(t, rec, http.StatusForbidden); !strings.HasPrefix(msg, "port can lock arrhub out") {
		t.Errorf("error = %q, want port named once", msg)
	}
}

func TestConfirmedHostFieldsReachTheApp(t *testing.T) {
	u := hostApp(t, hostCurrent(sonarrKey, "pw-hash", "cert-pw", "oidc-sec"), 202, `{"id":1}`)
	e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
	e.secrets = append(e.secrets, "pw-hash", "cert-pw", "oidc-sec", "pp-current")
	rec := e.do(http.MethodPut, "/api/i/x/api/v3/config/host", strings.NewReader(`{"id":1,"Port":9000,"password":"brand-new","sslCertPassword":"(hidden)","apiKey":"(hidden)","urlBase":"/x"}`), withHeader("X-Arrhub-Confirm", "risky"))
	if rec.Code != 202 || len(u.writes()) != 1 {
		t.Fatalf("status = %d with %d writes, want one accepted write: %s", rec.Code, len(u.writes()), rec.Body)
	}
	w := u.writes()[0]
	if w.header.Get("X-Arrhub-Confirm") != "" {
		t.Error("the confirmation header reached the app")
	}
	got := decodeObject(t, []byte(w.body))
	for k, want := range map[string]any{"port": 9000.0, "password": "brand-new", "sslCertPassword": "cert-pw", "apiKey": sonarrKey, "urlBase": "/x", "bindAddress": "*", "oidcClientSecret": "oidc-sec"} {
		if got[k] != want {
			t.Errorf("%s = %v, want %v", k, got[k], want)
		}
	}
	if _, twice := got["Port"]; twice {
		t.Error("the field was sent in two spellings")
	}
}

func TestConfirmationNeverChangesTheKeyOrUnknownFields(t *testing.T) {
	for _, body := range []string{`{"apiKey":"another"}`, `{"APIKEY":"another"}`, `{"oidcNew":"x"}`} {
		u := hostApp(t, hostCurrent(sonarrKey, "pw-hash", "cert-pw", "oidc-sec"), 202, `{"id":1}`)
		e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
		rec := e.do(http.MethodPut, "/api/i/x/api/v3/config/host", strings.NewReader(body), withHeader("X-Arrhub-Confirm", "risky"))
		if rec.Code != http.StatusForbidden || len(u.writes()) != 0 {
			t.Errorf("%s: status = %d with %d writes, want 403 and nothing sent", body, rec.Code, len(u.writes()))
		}
	}
}
