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

func wantCode(t *testing.T, rec *httptest.ResponseRecorder, status int, code string, args map[string]string) {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("status = %d, want %d (body %q)", rec.Code, status, rec.Body.String())
	}
	var got struct {
		Code string            `json:"code"`
		Args map[string]string `json:"args"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Code != code {
		t.Errorf("code = %q, want %q", got.Code, code)
	}
	for k, part := range args {
		if !strings.Contains(got.Args[k], part) {
			t.Errorf("args[%s] = %q, want it to contain %q", k, got.Args[k], part)
		}
	}
}

func TestAuthRefusalsCarryTheirCode(t *testing.T) {
	dead := httptest.NewServer(http.NotFoundHandler())
	dead.Close()
	cases := []struct {
		name, code string
		status     int
		args       map[string]string
		call       func(t *testing.T) *httptest.ResponseRecorder
	}{
		{"username length", "username_length", http.StatusBadRequest, nil, func(t *testing.T) *httptest.ResponseRecorder {
			return newEnv(t).setup("", password)
		}},
		{"mode locked", "mode_locked", http.StatusConflict, nil, func(t *testing.T) *httptest.ResponseRecorder {
			return newEnv(t, "ARRHUB_AUTH_MODE=none").setMode(nil, "local")
		}},
		{"no login", "no_login", http.StatusConflict, nil, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t)
			e.want(e.setupMode("none"), http.StatusNoContent)
			return e.setMode(nil, "local")
		}},
		{"oidc needs login", "oidc_needs_login", http.StatusConflict, nil, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t)
			e.want(e.setupMode("none"), http.StatusNoContent)
			return e.setMode(nil, "oidc")
		}},
		{"oidc incomplete", "oidc_incomplete", http.StatusConflict, map[string]string{"missing": "issuer"}, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t)
			return e.setMode(e.loggedIn(), "oidc")
		}},
		{"oidc test failed", "oidc_test_failed", http.StatusBadGateway, map[string]string{"reason": dead.URL}, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t)
			e.remember(clientSecret)
			c := e.loggedIn()
			e.want(e.saveOIDC(c, dead.URL, clientSecret), http.StatusNoContent)
			return e.setMode(c, "oidc")
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			wantCode(t, c.call(t), c.status, c.code, c.args)
		})
	}
}

func TestSetupClosedCarriesItsCode(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		time.Sleep(windowOpenFor + time.Second)
		wantCode(t, e.setup("admin", password), http.StatusForbidden, "setup_closed", nil)
	})
}
