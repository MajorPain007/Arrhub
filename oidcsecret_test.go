package main

import (
	"net/http"
	"strings"
	"testing"
)

func TestOIDCSecretStaysOutOfDiagnosticsAndOpenAPI(t *testing.T) {
	const secret = "oidc-secret-never-shown-42"
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	rec := e.do(http.MethodPut, "/api/auth/oidc", `{"issuer":"https://id.example.com","clientId":"arrhub","clientSecret":"`+secret+`"}`, e.admin...)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("PUT /api/auth/oidc = %d %s", rec.Code, rec.Body.String())
	}
	for _, p := range []string{"/api/diag", "/api/openapi.json", "/api/auth/oidc", "/api/auth/status"} {
		rec := e.do(http.MethodGet, p, "", e.admin...)
		if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), secret) {
			t.Errorf("GET %s = %d, contains the secret: %v", p, rec.Code, strings.Contains(rec.Body.String(), secret))
		}
	}
	if strings.Contains(e.logs.String(), secret) {
		t.Error("log contains the OIDC client secret")
	}
}
