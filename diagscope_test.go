package main

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

var (
	readKeys = []string{"instances", "version"}
	fullKeys = []string{"client", "configPath", "instances", "locks", "loginMode", "notices", "trustedProxies", "version"}
)

func diagKeys(t *testing.T, body string) []string {
	t.Helper()
	var m map[string]json.RawMessage
	if err := json.Unmarshal([]byte(body), &m); err != nil {
		t.Fatalf("diag is not a JSON object: %v (body %q)", err, body)
	}
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

func diagInstances(t *testing.T, body string) []map[string]json.RawMessage {
	t.Helper()
	var m struct {
		Instances []map[string]json.RawMessage `json:"instances"`
	}
	if err := json.Unmarshal([]byte(body), &m); err != nil {
		t.Fatalf("diag is not JSON: %v (body %q)", err, body)
	}
	return m.Instances
}

func getDiag(t *testing.T, e *tokenEnv, headers ...string) string {
	t.Helper()
	rec := e.do(http.MethodGet, "/api/diag", "", headers...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/diag = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	return rec.Body.String()
}

func TestDiagScopeReadTokenSeesOnlyVersionAndInstances(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	body := getDiag(t, e, bearer(e.create("grafana", "read").Token)...)
	if got := diagKeys(t, body); !slices.Equal(got, readKeys) {
		t.Errorf("read token diag keys = %v, want exactly %v (body %s)", got, readKeys, body)
	}
	for _, k := range []string{"loginMode", "configPath", "notices", "locks", "client", "trustedProxies"} {
		if strings.Contains(body, `"`+k+`"`) {
			t.Errorf("read token diag contains %q: %s", k, body)
		}
	}
}

func TestDiagScopeReadTokenKeepsInstanceFields(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	read := diagInstances(t, getDiag(t, e, bearer(e.create("grafana", "read").Token)...))
	full := diagInstances(t, getDiag(t, e, e.admin...))
	if len(read) != 1 || len(full) != 1 {
		t.Fatalf("instances: read %d, session %d, want 1 each", len(read), len(full))
	}
	for _, k := range []string{"id", "type", "name", "reachable"} {
		if _, ok := read[0][k]; !ok {
			t.Errorf("read instance entry lacks %q: %v", k, read[0])
		}
	}
	for k := range full[0] {
		if _, ok := read[0][k]; !ok {
			t.Errorf("read instance entry lacks %q that the session sees", k)
		}
	}
	if string(read[0]["id"]) != `"sonarr"` || string(read[0]["reachable"]) != "true" {
		t.Errorf("read instance entry = %v, want id sonarr and reachable true", read[0])
	}
}

func TestDiagScopeFullTokenSeesAllKeys(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	body := getDiag(t, e, bearer(e.create("ci", "full").Token)...)
	if got := diagKeys(t, body); !slices.Equal(got, fullKeys) {
		t.Errorf("full token diag keys = %v, want %v", got, fullKeys)
	}
}

func TestDiagScopeSessionSeesAllKeys(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	body := getDiag(t, e, e.admin...)
	if got := diagKeys(t, body); !slices.Equal(got, fullKeys) {
		t.Errorf("session diag keys = %v, want %v", got, fullKeys)
	}
}

func TestDiagScopeLoginModeNoneWithoutTokenSeesAllKeys(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), config.ModeNone)
	body := getDiag(t, e)
	if got := diagKeys(t, body); !slices.Equal(got, fullKeys) {
		t.Errorf("mode none diag keys = %v, want %v", got, fullKeys)
	}
}

func TestDiagScopeReadTokenSeesNoAddressAfterLock(t *testing.T) {
	e := newRLEnv(t, "", true)
	rec := e.at(adminAddr, http.MethodPost, "/api/tokens", `{"name":"grafana","scope":"read"}`, e.admin...)
	var c createdToken
	if err := json.Unmarshal(rec.Body.Bytes(), &c); rec.Code != http.StatusCreated || err != nil {
		t.Fatalf("create read token = %d (body %q)", rec.Code, rec.Body.String())
	}
	e.strictTrip("token", victim)
	if _, locks := e.diag(); len(locks) != 1 {
		t.Fatalf("session diag locks = %+v, want one entry", locks)
	}
	rec = e.at(adminAddr, http.MethodGet, "/api/diag", "", bearer(c.Token)...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/diag with read token = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	for _, s := range []string{"198.51.100.7", "locks", adminAddr, "203.0.113.250"} {
		if strings.Contains(body, s) {
			t.Errorf("read token diag contains %q: %s", s, body)
		}
	}
	if got := diagKeys(t, body); !slices.Equal(got, readKeys) {
		t.Errorf("read token diag keys = %v, want %v", got, readKeys)
	}
}
