//go:build integration

package testenv

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
)

const (
	newznabURL        = "http://newznab:8000"
	newznabKey        = "99999999999999999999999999999999"
	mockIndexerName   = "arrhub-test-newznab"
	mockClientName    = "arrhub-test-sabnzbd"
	mockReleasePrefix = "Arrhub.Test."
	mockReleaseCount  = 4
)

func prowlarr(t *testing.T, method, path string, body any) answer {
	t.Helper()
	return fetch(t, http.DefaultClient, method, instances[3].url+"/api/v1/"+path, body, http.Header{"X-Api-Key": {instances[3].key}})
}

func removeNamed(t *testing.T, path, name string) {
	t.Helper()
	var list []struct {
		ID   int
		Name string
	}
	_ = json.Unmarshal(prowlarr(t, http.MethodGet, path, nil).body, &list)
	for _, l := range list {
		if l.Name == name {
			prowlarr(t, http.MethodDelete, fmt.Sprintf("%s/%d", path, l.ID), nil)
		}
	}
}

func mockIndexer(t *testing.T) map[string]any {
	t.Helper()
	removeNamed(t, "indexer", mockIndexerName)
	var schemas []map[string]any
	_ = json.Unmarshal(prowlarr(t, http.MethodGet, "indexer/schema", nil).body, &schemas)
	i := slices.IndexFunc(schemas, func(s map[string]any) bool { return s["name"] == "Generic Newznab" })
	if i < 0 {
		t.Fatal("prowlarr has no Generic Newznab schema")
	}
	indexer := schemas[i]
	indexer["name"], indexer["appProfileId"], indexer["enable"] = mockIndexerName, 1, true
	setField(t, indexer, "baseUrl", newznabURL)
	setField(t, indexer, "apiKey", newznabKey)
	a := prowlarr(t, http.MethodPost, "indexer", indexer)
	if a.status != http.StatusCreated || json.Unmarshal(a.body, &indexer) != nil {
		t.Fatalf("prowlarr did not take the mock indexer: %d %s (is the newznab service running? see testenv/README.md)", a.status, a.body)
	}
	t.Cleanup(func() { prowlarr(t, http.MethodDelete, fmt.Sprintf("indexer/%d", numberID(indexer)), nil) })
	return indexer
}

func removeMockJobs(t *testing.T) {
	t.Helper()
	queue, _ := direct(t, "mode", "queue")["queue"].(map[string]any)
	slots, _ := queue["slots"].([]any)
	history, _ := direct(t, "mode", "history")["history"].(map[string]any)
	done, _ := history["slots"].([]any)
	for _, list := range []struct {
		mode, field string
		slots       []any
	}{{"queue", "filename", slots}, {"history", "name", done}} {
		for _, s := range list.slots {
			if name := s.(map[string]any)[list.field].(string); strings.HasPrefix(name, mockReleasePrefix) || strings.HasPrefix(name, newznabURL) {
				direct(t, "mode", list.mode, "name", "delete", "del_files", "1", "value", s.(map[string]any)["nzo_id"].(string))
			}
		}
	}
}

func prowlarrClient(t *testing.T) bool {
	t.Helper()
	removeNamed(t, "downloadclient", mockClientName)
	removeMockJobs(t)
	t.Cleanup(func() { removeMockJobs(t) })
	var clients []struct {
		Enable   bool
		Protocol string
	}
	_ = json.Unmarshal(prowlarr(t, http.MethodGet, "downloadclient", nil).body, &clients)
	if slices.ContainsFunc(clients, func(c struct {
		Enable   bool
		Protocol string
	}) bool {
		return c.Enable && c.Protocol == "usenet"
	}) {
		return false
	}
	client := map[string]any{
		"enable": true, "name": mockClientName, "implementation": "Sabnzbd", "configContract": "SabnzbdSettings", "protocol": "usenet", "priority": 1,
		"fields": []map[string]any{{"name": "host", "value": "sabnzbd"}, {"name": "port", "value": 8080}, {"name": "apiKey", "value": sabKeyOfTestenv()}, {"name": "category", "value": ""}, {"name": "priority", "value": -2}},
	}
	var made struct{ ID int }
	if a := prowlarr(t, http.MethodPost, "downloadclient?forceSave=true", client); a.status != http.StatusCreated || json.Unmarshal(a.body, &made) != nil {
		t.Fatalf("prowlarr did not take the SABnzbd client: %d %s", a.status, a.body)
	}
	t.Cleanup(func() { prowlarr(t, http.MethodDelete, fmt.Sprintf("downloadclient/%d", made.ID), nil) })
	return true
}

func searchMock(t *testing.T, indexerID int, query string) []map[string]any {
	t.Helper()
	path := fmt.Sprintf("search?type=search&limit=100&offset=0&indexerIds=%d&query=%s", indexerID, url.QueryEscape(query))
	var releases []map[string]any
	if a := prowlarr(t, http.MethodGet, path, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &releases) != nil {
		t.Fatalf("search %q answered %d %s", query, a.status, a.body)
	}
	return releases
}

func TestMockIndexerIsTestedSearchedAndGrabbedInProwlarr(t *testing.T) {
	indexer := mockIndexer(t)
	ours := prowlarrClient(t)

	if a := prowlarr(t, http.MethodPost, "indexer/test", indexer); a.status != http.StatusOK {
		t.Fatalf("prowlarr indexer test of the mock answered %d %s", a.status, a.body)
	}

	releases := searchMock(t, numberID(indexer), "")
	if len(releases) != mockReleaseCount {
		t.Fatalf("search returned %d releases, want the %d of the mock", len(releases), mockReleaseCount)
	}
	for _, r := range releases {
		if r["size"].(float64) <= 0 || r["publishDate"] == "" || len(r["categories"].([]any)) == 0 || r["indexer"] != mockIndexerName {
			t.Errorf("release %v lacks size, date, category or indexer", r)
		}
	}
	shows := searchMock(t, numberID(indexer), "Arrhub Test Show")
	if len(shows) == 0 || len(shows) == mockReleaseCount {
		t.Fatalf("searching the show returned %d of %d releases", len(shows), mockReleaseCount)
	}

	release := shows[0]
	noFollow := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := noFollow.Get(release["downloadUrl"].(string))
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if to := resp.Header.Get("Location"); resp.StatusCode/100 != 3 || !strings.HasPrefix(to, newznabURL+"/api?t=get&id=") {
		t.Errorf("download of %s through prowlarr answered %d to %q, want a redirect to the mock", release["title"], resp.StatusCode, to)
	}

	if a := prowlarr(t, http.MethodPost, "search", map[string]any{"guid": release["guid"], "indexerId": numberID(indexer)}); a.status != http.StatusOK {
		t.Fatalf("grab of %s answered %d %s", release["title"], a.status, a.body)
	}
	if ours {
		waitForMockJob(t, release["title"].(string))
	}
	setField(t, indexer, "apiKey", "wrong")
	if a := prowlarr(t, http.MethodPost, "indexer/test", indexer); a.status != http.StatusBadRequest {
		t.Errorf("prowlarr indexer test of the mock with a wrong key answered %d %s, want 400", a.status, a.body)
	}
}

func waitForMockJob(t *testing.T, title string) {
	t.Helper()
	for deadline := time.Now().Add(20 * time.Second); ; time.Sleep(250 * time.Millisecond) {
		queue, _ := direct(t, "mode", "queue")["queue"].(map[string]any)
		slots, _ := queue["slots"].([]any)
		if slices.ContainsFunc(slots, func(s any) bool {
			job := s.(map[string]any)
			return job["filename"] == title && job["status"] == "Paused"
		}) {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("SABnzbd did not fetch the nzb of %s from the mock: queue %v", title, slots)
		}
	}
}
