package api_test

import (
	"net/http"
	"strings"
	"testing"
)

func TestOversizedBodyIs400(t *testing.T) {
	e := newEnv(t)
	body := `{"id":"big","type":"sonarr","url":"http://s:8989","apiKey":"` + sonarrKey + `","name":"` + strings.Repeat("n", 70<<10) + `"}`
	e.wantError(e.do(http.MethodPost, "/api/instances", body), http.StatusBadRequest)
	if _, ok := e.find("big"); ok {
		t.Error("oversized instance was stored")
	}
}

func TestDiagForbiddenMentionsAPIKey(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusForbidden) })
	e := newEnv(t, envInstance("one", "sonarr", u.URL, sonarrKey)...)
	got := e.diagInstance("one")
	if msg, _ := got["error"].(string); got["reachable"] != false || !strings.Contains(msg, "API key") {
		t.Errorf("diag instance = %v", got)
	}
}

func TestDiagAnswerWithoutVersionIsNotReachable(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{}`)) })
	e := newEnv(t, envInstance("one", "sonarr", u.URL, sonarrKey)...)
	got := e.diagInstance("one")
	if msg, _ := got["error"].(string); got["reachable"] != false || msg == "" {
		t.Errorf("diag instance = %v", got)
	}
}
