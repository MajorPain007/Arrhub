package main

import (
	"net/http"
	"strings"
	"testing"
)

const (
	formatsURL  = "/api/settings/formats"
	formatsBody = `{"date":"DD.MM.YYYY","time":"24h","decimal":"comma","weekStart":"monday"}`
)

func TestFormatsReadTokenMayReadButNotWrite(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	read := append(bearer(e.create("viewer", "read").Token), "X-Arrhub", "1")

	rec := e.do(http.MethodGet, formatsURL, "", read...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET with read token = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), `"weekStart"`) {
		t.Errorf("body = %q, want the formats", rec.Body.String())
	}

	before := e.config()
	rec = e.do(http.MethodPut, formatsURL, formatsBody, read...)
	if rec.Code != http.StatusForbidden {
		t.Errorf("PUT with read token = %d, want 403 (body %q)", rec.Code, rec.Body.String())
	}
	if after := e.config(); after != before {
		t.Errorf("a refused PUT changed arrhub.json")
	}
}

func TestFormatsFullTokenMayWrite(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	full := append(bearer(e.create("writer", "full").Token), "X-Arrhub", "1")

	rec := e.do(http.MethodPut, formatsURL, formatsBody, full...)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("PUT with full token = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
	rec = e.do(http.MethodGet, formatsURL, "", full...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET = %d", rec.Code)
	}
	for _, want := range []string{`"date":"DD.MM.YYYY"`, `"time":"24h"`, `"decimal":"comma"`, `"weekStart":"monday"`} {
		if !strings.Contains(rec.Body.String(), want) {
			t.Errorf("body = %q, want %s", rec.Body.String(), want)
		}
	}
}

func TestFormatsSessionMayWriteAndAReadTokenSeesIt(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	if rec := e.do(http.MethodPut, formatsURL, formatsBody, e.admin...); rec.Code != http.StatusNoContent {
		t.Fatalf("PUT as admin = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
	read := append(bearer(e.create("viewer", "read").Token), "X-Arrhub", "1")
	rec := e.do(http.MethodGet, formatsURL, "", read...)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"date":"DD.MM.YYYY"`) {
		t.Errorf("GET with read token = %d %q", rec.Code, rec.Body.String())
	}
}

func TestFormatsWithoutCredentialsAreRefused(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	before := e.config()
	if rec := e.do(http.MethodGet, formatsURL, "", "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("GET without credentials = %d, want 401", rec.Code)
	}
	if rec := e.do(http.MethodPut, formatsURL, formatsBody, "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("PUT without credentials = %d, want 401", rec.Code)
	}
	if after := e.config(); after != before {
		t.Errorf("a refused PUT changed arrhub.json")
	}
}
