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
