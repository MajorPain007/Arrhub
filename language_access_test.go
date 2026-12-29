package main

import (
	"net/http"
	"strings"
	"testing"
)

func TestLanguageIsPartOfThePublicStatusAndNeedsFullAccessToChange(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	const url, body = "/api/language", `{"language":"de"}`
	read := append(bearer(e.create("viewer", "read").Token), "X-Arrhub", "1")
	full := append(bearer(e.create("writer", "full").Token), "X-Arrhub", "1")

	if rec := e.do(http.MethodPut, url, body, "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("PUT without credentials = %d, want 401", rec.Code)
	}
	if rec := e.do(http.MethodPut, url, body, read...); rec.Code != http.StatusForbidden {
		t.Errorf("PUT with read token = %d, want 403", rec.Code)
	}
	if rec := e.do(http.MethodGet, "/api/auth/status", ""); strings.Contains(rec.Body.String(), `"language"`) {
		t.Errorf("status = %s, want no language before one is chosen", rec.Body.String())
	}
	if rec := e.do(http.MethodPut, url, body, full...); rec.Code != http.StatusNoContent {
		t.Fatalf("PUT with full token = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
	if rec := e.do(http.MethodGet, "/api/auth/status", ""); !strings.Contains(rec.Body.String(), `"language":"de"`) {
		t.Errorf("status = %s, want language de before the login", rec.Body.String())
	}
}
