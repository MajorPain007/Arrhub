package main

import (
	"net/http"
	"strings"
	"testing"
)

const (
	clientLogURL  = "/api/diagnostics/clientlog"
	clientLogBody = `{"kind":"guard","page":"#/","message":"render failed","stack":""}`
)

func TestClientLogReadTokenIsRefusedEverywhere(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	read := append(bearer(e.create("viewer", "read").Token), "X-Arrhub", "1")
	for _, m := range []string{http.MethodGet, http.MethodPost, http.MethodDelete} {
		body := ""
		if m == http.MethodPost {
			body = clientLogBody
		}
		if rec := e.do(m, clientLogURL, body, read...); rec.Code != http.StatusForbidden {
			t.Errorf("%s with read token = %d, want 403 (body %q)", m, rec.Code, rec.Body.String())
		}
	}
}

func TestClientLogWithoutLoginIsRefused(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	for _, m := range []string{http.MethodGet, http.MethodPost, http.MethodDelete} {
		if rec := e.do(m, clientLogURL, clientLogBody, "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
			t.Errorf("%s without login = %d, want 401", m, rec.Code)
		}
	}
	rec := e.do(http.MethodGet, clientLogURL, "", e.admin...)
	if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "render failed") {
		t.Errorf("after refused posts: %d %q", rec.Code, rec.Body.String())
	}
}

func TestClientLogSessionNeedsHeaderAndSameOrigin(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	var noHeader []string
	for i := 0; i+1 < len(e.admin); i += 2 {
		if e.admin[i] != "X-Arrhub" {
			noHeader = append(noHeader, e.admin[i], e.admin[i+1])
		}
	}
	if rec := e.do(http.MethodPost, clientLogURL, clientLogBody, noHeader...); rec.Code != http.StatusForbidden {
		t.Errorf("POST without X-Arrhub = %d, want 403", rec.Code)
	}
	cross := append(append([]string{}, e.admin...), "Sec-Fetch-Site", "cross-site")
	if rec := e.do(http.MethodPost, clientLogURL, clientLogBody, cross...); rec.Code != http.StatusForbidden {
		t.Errorf("cross-site POST = %d, want 403", rec.Code)
	}
	if rec := e.do(http.MethodPost, clientLogURL, clientLogBody, e.admin...); rec.Code != http.StatusNoContent {
		t.Fatalf("POST as admin = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
	rec := e.do(http.MethodGet, clientLogURL, "", e.admin...)
	if rec.Code != http.StatusOK || strings.Count(rec.Body.String(), "render failed") != 1 {
		t.Errorf("GET as admin = %d %q, want the one entry", rec.Code, rec.Body.String())
	}
	if rec := e.do(http.MethodDelete, clientLogURL, "", e.admin...); rec.Code != http.StatusNoContent {
		t.Errorf("DELETE as admin = %d, want 204", rec.Code)
	}
}

func TestClientLogFullTokenMayPostReadAndClear(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	full := append(bearer(e.create("writer", "full").Token), "X-Arrhub", "1")
	if rec := e.do(http.MethodPost, clientLogURL, clientLogBody, full...); rec.Code != http.StatusNoContent {
		t.Fatalf("POST with full token = %d (body %q)", rec.Code, rec.Body.String())
	}
	if rec := e.do(http.MethodGet, clientLogURL, "", full...); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "render failed") {
		t.Errorf("GET with full token = %d %q", rec.Code, rec.Body.String())
	}
	if rec := e.do(http.MethodDelete, clientLogURL, "", full...); rec.Code != http.StatusNoContent {
		t.Errorf("DELETE with full token = %d", rec.Code)
	}
}
