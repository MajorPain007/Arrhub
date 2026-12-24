//go:build integration

package testenv

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestLayoutSurvivesARestart(t *testing.T) {
	c := session(t)
	url := arrhub + "/api/overview/layout"
	before := fetch(t, c, http.MethodGet, url, nil, nil)
	if before.status != http.StatusOK {
		t.Fatalf("layout answered %d %s", before.status, before.body)
	}
	if a := fetch(t, c, http.MethodPut, url, map[string]any{"order": []string{"nonsense"}}, nil); a.status != http.StatusBadRequest {
		t.Errorf("unknown section answered %d %s, want 400", a.status, a.body)
	}
	want := map[string]any{"order": []string{"apps", "stats", "needs", "coming", "recent"}, "hidden": []string{"stats"}}
	if a := fetch(t, c, http.MethodPut, url, want, nil); a.status/100 != 2 {
		t.Fatalf("save answered %d %s", a.status, a.body)
	}
	saved := fetch(t, c, http.MethodGet, url, nil, nil)
	docker(t, "restart", "arrhubtest-arrhub-1")
	c = session(t)
	if after := fetch(t, c, http.MethodGet, url, nil, nil); string(after.body) != string(saved.body) || string(after.body) == string(before.body) {
		t.Errorf("layout after the restart = %s, want %s", after.body, saved.body)
	}
	if a := fetch(t, c, http.MethodPut, url, json.RawMessage(before.body), nil); a.status/100 != 2 {
		t.Errorf("restoring the layout answered %d %s", a.status, a.body)
	}
}
