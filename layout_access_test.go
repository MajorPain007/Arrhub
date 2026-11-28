package main

import (
	"net/http"
	"strings"
	"testing"
)

const (
	layoutURL  = "/api/overview/layout"
	layoutBody = `{"order":["apps","stats","recent","coming","needs"],"hidden":["stats"]}`
)

func TestLayoutReadTokenMayReadButNotWrite(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	read := append(bearer(e.create("viewer", "read").Token), "X-Arrhub", "1")

	rec := e.do(http.MethodGet, layoutURL, "", read...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET with read token = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), `"order":["recent","coming","needs","stats","apps"]`) {
		t.Errorf("body = %q, want the default order", rec.Body.String())
	}

	before := e.config()
	rec = e.do(http.MethodPut, layoutURL, layoutBody, read...)
	if rec.Code != http.StatusForbidden {
		t.Errorf("PUT with read token = %d, want 403 (body %q)", rec.Code, rec.Body.String())
	}
	if after := e.config(); after != before {
		t.Errorf("a refused PUT changed arrhub.json")
	}
}

func TestLayoutFullTokenMayWrite(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	full := append(bearer(e.create("writer", "full").Token), "X-Arrhub", "1")

	rec := e.do(http.MethodPut, layoutURL, layoutBody, full...)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("PUT with full token = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
	rec = e.do(http.MethodGet, layoutURL, "", full...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET = %d", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"order":["apps","stats","recent","coming","needs"]`) || !strings.Contains(rec.Body.String(), `"hidden":["stats"]`) {
		t.Errorf("body = %q", rec.Body.String())
	}
}

func TestLayoutWithoutTokenIsRefused(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	before := e.config()
	if rec := e.do(http.MethodGet, layoutURL, "", "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("GET without credentials = %d, want 401", rec.Code)
	}
	if rec := e.do(http.MethodPut, layoutURL, layoutBody, "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("PUT without credentials = %d, want 401", rec.Code)
	}
	if after := e.config(); after != before {
		t.Errorf("a refused PUT changed arrhub.json")
	}
}

func TestLayoutSessionMayWrite(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	if rec := e.do(http.MethodPut, layoutURL, layoutBody, e.admin...); rec.Code != http.StatusNoContent {
		t.Fatalf("PUT as admin = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
}
