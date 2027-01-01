package main

import (
	"net/http"
	"strings"
	"testing"
)

func TestLanguageIsPartOfThePublicStatusAndNeedsALoginToChange(t *testing.T) {
	e := newLoginEnv(t, newUpstream(t), modeLocal)
	const url, body = "/api/language", `{"language":"de"}`
	if rec := e.do(http.MethodPut, url, body, "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("PUT without login = %d, want 401", rec.Code)
	}
	if rec := e.do(http.MethodGet, "/api/auth/status", ""); strings.Contains(rec.Body.String(), `"language"`) {
		t.Errorf("status = %s, want no language before one is chosen", rec.Body.String())
	}
	if rec := e.do(http.MethodPut, url, body, e.admin...); rec.Code != http.StatusOK {
		t.Fatalf("PUT with login = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	if rec := e.do(http.MethodGet, "/api/auth/status", ""); !strings.Contains(rec.Body.String(), `"language":"de"`) {
		t.Errorf("status = %s, want language de before the login", rec.Body.String())
	}
}
