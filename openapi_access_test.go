package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"testing"
)

func describedOperations(t *testing.T) []opDoc {
	t.Helper()
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	doc, _ := loadSpec(t, e)
	var ops []opDoc
	for path, item := range doc.Paths {
		for method, v := range item {
			op := v.(map[string]any)
			responses := op["responses"].(map[string]any)
			o := opDoc{method: strings.ToUpper(method), path: path, access: op["x-arrhub-access"].(string)}
			for code := range responses {
				n, err := strconv.Atoi(code)
				if err != nil {
					t.Fatalf("%s %s: response code %q is not a number", o.method, path, code)
				}
				o.codes = append(o.codes, n)
				if n/100 == 2 || n/100 == 3 {
					o.success = append(o.success, n)
				}
			}
			if len(o.success) == 0 {
				t.Fatalf("%s %s describes no successful status", o.method, path)
			}
			if len(o.success) > 1 && path != "/api/auth/login" {
				t.Fatalf("%s %s describes more than one successful status", o.method, path)
			}
			ops = append(ops, o)
		}
	}
	slices.SortFunc(ops, func(a, b opDoc) int { return strings.Compare(a.method+a.path, b.method+b.path) })
	return ops
}

type opDoc struct {
	method, path, access string
	codes                []int
	success              []int
}

var needsState = map[string]int{
	"POST /api/auth/login/code":          http.StatusUnauthorized,
	"POST /api/auth/login/passkey":       http.StatusUnauthorized,
	"POST /api/auth/login/passkey/start": http.StatusUnauthorized,
	"PUT /api/auth/mfa/totp":             http.StatusConflict,
	"POST /api/auth/mfa/passkeys":        http.StatusConflict,
	"POST /api/auth/mfa/passkeys/start":  http.StatusConflict,
	"PUT /api/auth/mfa/passkeys/{id}":    http.StatusNotFound,
	"DELETE /api/auth/mfa/passkeys/{id}": http.StatusNotFound,
}

func TestOpenAPIAccessLevelsAndStatusCodes(t *testing.T) {
	up := newUpstream(t)
	for _, op := range describedOperations(t) {
		for _, cred := range []string{"none", "read", "full", "session"} {
			if op.access == "public" && (cred == "read" || cred == "full") {
				continue
			}
			t.Run(op.method+" "+op.path+" "+cred, func(t *testing.T) {
				mode := modeLocal
				if op.path == "/api/auth/setup" {
					mode = "fresh"
				}
				e := newTokenEnv(t, up, mode)
				headers := []string{"X-Arrhub", "1"}
				switch cred {
				case "read", "full":
					headers = append(headers, bearer(e.create("t", cred).Token)...)
				case "session":
					headers = e.admin
				}
				id := "extra"
				if mode == modeLocal {
					target := up.URL
					if strings.HasSuffix(op.path, "/resetkey") {
						target = renewingApp(t)
					}
					e.addInstance("extra", "sonarr", target)
					if strings.HasPrefix(op.path, "/api/tokens") {
						id = e.create("victim", "read").ID
					}
				}
				target := strings.NewReplacer("{id}", id, "{path}", "api/v3/system/status").Replace(op.path)
				if strings.HasPrefix(op.path, "/api/i/") {
					target = "/api/i/sonarr/api/v3/system/status"
				}
				if op.path == "/api/calendar" {
					target += "?start=2026-11-01&end=2026-11-30"
				}
				rec := e.do(op.method, target, requestBody(t, e, op, up.URL), headers...)
				if !slices.Contains(op.codes, rec.Code) {
					t.Errorf("status %d is not described (described: %v), body %q", rec.Code, op.codes, rec.Body.String())
				}
				pass := op.access == "public" || cred == "session" || cred == "full" && op.access != "session" || cred == "read" && op.access == "read"
				want := http.StatusForbidden
				if cred == "none" {
					want = http.StatusUnauthorized
				}
				switch {
				case pass && (op.access == "public" || cred == "session"):
					want := op.success
					if n, ok := needsState[op.method+" "+op.path]; ok {
						want = []int{n}
					}
					if !slices.Contains(want, rec.Code) {
						t.Errorf("status = %d, want one of %v (body %q)", rec.Code, want, rec.Body.String())
					}
				case pass:
					if rec.Code == http.StatusUnauthorized || rec.Code == http.StatusForbidden || rec.Code == http.StatusTooManyRequests {
						t.Errorf("%s access with a %s token answered %d, want it to pass (body %q)", op.access, cred, rec.Code, rec.Body.String())
					}
				case rec.Code != want:
					t.Errorf("%s access with %s answered %d, want %d (body %q)", op.access, cred, rec.Code, want, rec.Body.String())
				}
			})
		}
	}
}

func renewingApp(t *testing.T) string {
	t.Helper()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusUnauthorized)
		}
	}))
	t.Cleanup(s.Close)
	return s.URL
}

func requestBody(t *testing.T, e *tokenEnv, op opDoc, upURL string) string {
	t.Helper()
	switch op.method + " " + op.path {
	case "POST /api/instances":
		return `{"id":"new","type":"sonarr","name":"New","url":"` + upURL + `","apiKey":"` + newKey + `"}`
	case "PUT /api/instances/{id}":
		return `{"type":"sonarr","name":"Extra","url":"` + upURL + `","apiKey":"` + newKey + `"}`
	case "POST /api/i/{id}/{path}", "PUT /api/i/{id}/{path}":
		return `{"name":"x"}`
	case "POST /api/tokens":
		return `{"name":"new","scope":"read"}`
	case "PUT /api/auth/mfa/totp":
		return `{"code":"123456"}`
	case "PUT /api/auth/mfa/passkeys/{id}":
		return `{"name":"x"}`
	case "POST /api/auth/setup":
		return setupBody
	case "POST /api/auth/login":
		return `{"username":"admin","password":"` + tokenPassword + `"}`
	case "POST /api/auth/password":
		return `{"current":"` + tokenPassword + `","new":"another long pass phrase 987"}`
	case "PUT /api/overview/layout":
		return `{"order":["recent","apps"],"hidden":["stats"]}`
	case "POST /api/diagnostics/clientlog":
		return `{"kind":"error","page":"#/","message":"boom","stack":""}`
	case "PUT /api/settings/formats":
		return `{"date":"DD.MM.YYYY","time":"24h","decimal":"comma","weekStart":"monday"}`
	case "PUT /api/auth/oidc":
		return `{"issuer":"https://id.example.com","clientId":"arrhub","clientSecret":"oidc-secret-123"}`
	case "POST /api/auth/oidc/test":
		return `{"issuer":"` + upURL + `"}`
	case "PUT /api/auth/mode":
		b, _ := json.Marshal(map[string]string{"mode": modeLocal})
		return string(b)
	}
	return ""
}
