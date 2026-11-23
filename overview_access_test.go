package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestOverviewReadTokenMayReadButNobodyMayWrite(t *testing.T) {
	up := newUpstream(t)
	e := newTokenEnv(t, up, modeLocal)
	read := e.create("viewer", "read")

	rec := e.do(http.MethodGet, "/api/overview", "", append(bearer(read.Token), "X-Arrhub", "1")...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/overview with read token = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	var out struct {
		Instances []struct {
			ID string `json:"id"`
		} `json:"instances"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	if len(out.Instances) != 1 || out.Instances[0].ID != "sonarr" {
		t.Errorf("instances = %+v, want the sonarr env instance", out.Instances)
	}
	if strings.Contains(rec.Body.String(), up.URL) {
		t.Errorf("answer carries the instance URL: %s", rec.Body.String())
	}

	if rec := e.do(http.MethodGet, "/api/overview", "", "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("GET /api/overview without credentials = %d, want 401", rec.Code)
	}
	if rec := e.do(http.MethodPost, "/api/overview", "", e.admin...); rec.Code != http.StatusMethodNotAllowed {
		t.Errorf("POST /api/overview as admin = %d, want 405", rec.Code)
	}
}
