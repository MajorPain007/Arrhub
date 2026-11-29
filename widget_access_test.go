package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

var widgetKeys = []string{
	"downloadsActive", "downloadsTotal", "downloadSpeed", "downloadTimeLeft", "series", "episodes", "episodesMissing",
	"movies", "moviesMissing", "healthWarnings", "healthErrors", "instancesOnline", "instancesTotal", "nextTitle", "nextDate",
}

func TestWidgetIsReadableWithReadTokenAndSessionButNotWithoutCredentials(t *testing.T) {
	up := newUpstream(t)
	e := newTokenEnv(t, up, modeLocal)
	read := e.create("homepage", "read")

	for name, headers := range map[string][]string{
		"read token": append(bearer(read.Token), "X-Arrhub", "1"),
		"session":    e.admin,
	} {
		rec := e.do(http.MethodGet, "/api/widget", "", headers...)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET /api/widget with %s = %d, want 200 (body %q)", name, rec.Code, rec.Body.String())
		}
		var out map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
		}
		for _, k := range widgetKeys {
			if _, ok := out[k]; !ok {
				t.Errorf("%s: key %q is missing: %s", name, k, rec.Body.String())
			}
		}
		if strings.Contains(rec.Body.String(), up.URL) || strings.Contains(rec.Body.String(), sonarrKey) {
			t.Errorf("%s: answer carries the instance URL or key: %s", name, rec.Body.String())
		}
	}

	if rec := e.do(http.MethodGet, "/api/widget", "", "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("GET /api/widget without credentials = %d, want 401", rec.Code)
	}
	for _, m := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		if rec := e.do(m, "/api/widget", "", e.admin...); rec.Code != http.StatusMethodNotAllowed {
			t.Errorf("%s /api/widget as admin = %d, want 405", m, rec.Code)
		}
	}
}

func TestOpenAPIDescribesEveryWidgetKey(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	doc, _ := loadSpec(t, e)
	c := &schemaChecker{t: t, schemas: doc.Components.Schemas}
	schema := responseSchema(t, doc, http.MethodGet, "/api/widget", http.StatusOK)
	props, _ := c.resolve(schema)["properties"].(map[string]any)
	for _, k := range widgetKeys {
		if _, ok := props[k]; !ok {
			t.Errorf("openapi.json does not describe the widget key %q", k)
		}
	}

	rec := e.do(http.MethodGet, "/api/widget", "", e.admin...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/widget = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	var v any
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	c.check("GET /api/widget", schema, v)
}
