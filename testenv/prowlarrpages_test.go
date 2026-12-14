//go:build integration

package testenv

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

var prowlarrBase = arrhub + "/api/i/prowlarr/api/v1/"

func waitForCommand(t *testing.T, c *http.Client, base, name string) {
	t.Helper()
	a := fetch(t, c, http.MethodPost, base+"command", map[string]any{"name": name}, nil)
	var started map[string]any
	if a.status != http.StatusCreated || json.Unmarshal(a.body, &started) != nil {
		t.Fatalf("%s through arrhub answered %d %s, want 201", name, a.status, a.body)
	}
	for i := 0; i < 60; i++ {
		cmd := sendMap(t, c, http.MethodGet, fmt.Sprintf("%scommand/%d", base, numberID(started)), nil)
		switch cmd["status"] {
		case "completed":
			return
		case "failed", "aborted", "cancelled", "orphaned":
			t.Fatalf("%s ended as %v: %v", name, cmd["status"], cmd["message"])
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatalf("%s did not complete within 30 seconds", name)
}

func TestProwlarrHistoryPagesAndFiltersByEventAndIndexer(t *testing.T) {
	mock := mockIndexer(t)
	c := session(t)
	for _, q := range []string{"Arrhub Test Show", "Arrhub Test Movie"} {
		prowlarrList(t, c, fmt.Sprintf("search?query=%s&type=search&indexerIds=%d&limit=100&offset=0", strings.ReplaceAll(q, " ", "+"), numberID(mock)))
	}
	path := fmt.Sprintf("history?pageSize=1&sortKey=date&sortDirection=descending&eventType=2&indexerIds=%d&page=", numberID(mock))
	first := sendMap(t, c, http.MethodGet, prowlarrBase+path+"1", nil)
	second := sendMap(t, c, http.MethodGet, prowlarrBase+path+"2", nil)
	if total, _ := first["totalRecords"].(float64); total < 2 {
		t.Fatalf("the filtered history has %v records after two searches, want at least 2", first["totalRecords"])
	}
	var ids []int
	for _, page := range []map[string]any{first, second} {
		records, _ := page["records"].([]any)
		if len(records) != 1 {
			t.Fatalf("a page of size 1 has %d records", len(records))
		}
		r := records[0].(map[string]any)
		data, _ := r["data"].(map[string]any)
		if query, _ := data["query"].(string); r["eventType"] != "indexerQuery" || r["indexerId"] != float64(numberID(mock)) || query == "" {
			t.Errorf("the record does not match the filter or has no details: %v", r)
		}
		ids = append(ids, numberID(r))
	}
	if ids[0] == ids[1] {
		t.Errorf("page 1 and 2 show the same record %d", ids[0])
	}
	grabs := sendMap(t, c, http.MethodGet, fmt.Sprintf("%shistory?page=1&pageSize=50&eventType=1&indexerIds=%d", prowlarrBase, numberID(mock)), nil)
	for _, r := range grabs["records"].([]any) {
		if r.(map[string]any)["eventType"] != "releaseGrabbed" {
			t.Errorf("the grab filter returned another event: %v", r)
		}
	}
}

func TestProwlarrAppIsTestedAddedAndSyncedAndSettingsRoundTrip(t *testing.T) {
	c := session(t)
	name := testPrefix + "sonarr-app"
	removeNamed(t, "applications", name)
	t.Cleanup(func() { removeNamed(t, "applications", name) })
	schemas := prowlarrList(t, c, "applications/schema")
	i := slices.IndexFunc(schemas, func(s map[string]any) bool { return s["implementation"] == "Sonarr" })
	if i < 0 {
		t.Fatal("the application schemas through arrhub lack Sonarr")
	}
	app := schemas[i]
	app["name"], app["syncLevel"] = name, "disabled"
	setField(t, app, "prowlarrUrl", "http://prowlarr:9696")
	setField(t, app, "baseUrl", "http://sonarr:8989")
	setField(t, app, "apiKey", instances[0].key)
	if a := viaArrhub(t, c, http.MethodPost, "applications/test", app); a.status != http.StatusOK {
		t.Fatalf("the test of the Sonarr app through arrhub answered %d %s", a.status, a.body)
	}
	if a := viaArrhub(t, c, http.MethodPost, "applications", app); a.status != http.StatusCreated {
		t.Fatalf("saving the Sonarr app through arrhub answered %d %s", a.status, a.body)
	}
	if !slices.ContainsFunc(prowlarrList(t, c, "applications"), func(m map[string]any) bool { return m["name"] == name }) {
		t.Errorf("the saved app %s is not listed", name)
	}
	waitForCommand(t, c, prowlarrBase, "ApplicationIndexerSync")

	for _, p := range []string{"downloadclient", "notification", "indexerproxy", "appprofile", "tag", "downloadclient/schema", "notification/schema", "indexerproxy/schema"} {
		prowlarrList(t, c, p)
	}
	for _, p := range []string{"config/ui", "config/host"} {
		cfg := sendMap(t, c, http.MethodGet, prowlarrBase+p, nil)
		if a := fetch(t, c, http.MethodPut, prowlarrBase+p, cfg, nil); a.status/100 != 2 {
			t.Errorf("saving %s unchanged through arrhub answered %d %s", p, a.status, a.body)
		}
	}
	profile := sendMap(t, c, http.MethodPost, prowlarrBase+"appprofile", map[string]any{"name": testPrefix + "profile", "enableRss": true, "enableAutomaticSearch": false, "enableInteractiveSearch": true, "minimumSeeders": 1})
	send(t, c, http.MethodDelete, fmt.Sprintf("%sappprofile/%d", prowlarrBase, numberID(profile)), nil)
	tag := sendMap(t, c, http.MethodPost, prowlarrBase+"tag", map[string]any{"label": testPrefix + "tag"})
	send(t, c, http.MethodDelete, fmt.Sprintf("%stag/%d", prowlarrBase, numberID(tag)), nil)
}

func TestProwlarrSystemPagesWorkThroughArrhub(t *testing.T) {
	c := session(t)
	if status := sendMap(t, c, http.MethodGet, prowlarrBase+"system/status", nil); status["appName"] != "Prowlarr" {
		t.Errorf("appName = %v, want Prowlarr", status["appName"])
	}
	for _, p := range []string{"health", "system/task", "command", "update", "log/file"} {
		prowlarrList(t, c, p)
	}
	if page := sendMap(t, c, http.MethodGet, prowlarrBase+"log?page=1&pageSize=5", nil); page["records"] == nil {
		t.Errorf("the events have no records: %v", page)
	}
	files := prowlarrList(t, c, "log/file")
	if len(files) == 0 {
		t.Fatal("no log files listed")
	}
	if a := fetch(t, c, http.MethodGet, prowlarrBase+"log/file/"+files[0]["filename"].(string), nil, nil); a.status != http.StatusOK || len(a.body) == 0 {
		t.Errorf("the log file answered %d with %d bytes", a.status, len(a.body))
	}
	waitForCommand(t, c, prowlarrBase, "CheckHealth")

	known := map[int]bool{}
	for _, b := range prowlarrList(t, c, "system/backup") {
		known[numberID(b)] = true
	}
	tagsBefore := string(send(t, c, http.MethodGet, prowlarrBase+"tag", nil))
	waitForCommand(t, c, prowlarrBase, "Backup")
	var mine map[string]any
	for _, b := range prowlarrList(t, c, "system/backup") {
		if !known[numberID(b)] && b["type"] == "manual" {
			mine = b
		}
	}
	if mine == nil {
		t.Fatal("the new backup does not show up in the list")
	}
	id := numberID(mine)
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%ssystem/backup/%d", prowlarrBase, id), nil, nil) })
	zip := fetch(t, c, http.MethodGet, arrhub+"/api/i/prowlarr/backup/manual/"+mine["name"].(string), nil, nil)
	if zip.status != http.StatusOK || !bytes.HasPrefix(zip.body, []byte("PK")) {
		t.Fatalf("the backup download answered %d with %d bytes", zip.status, len(zip.body))
	}

	tag := sendMap(t, c, http.MethodPost, prowlarrBase+"tag", map[string]any{"label": testPrefix + "restore"})
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%stag/%d", prowlarrBase, numberID(tag)), nil, nil) })
	started := startTime(t, c, prowlarrBase)
	send(t, c, http.MethodPost, fmt.Sprintf("%ssystem/backup/restore/%d", prowlarrBase, id), nil)
	restartAndWait(t, c, prowlarrBase, started)
	if after := string(send(t, c, http.MethodGet, prowlarrBase+"tag", nil)); after != tagsBefore {
		t.Errorf("the tags after the restore differ from the tags at the backup:\n%s\n---\n%s", tagsBefore, after)
	}

	send(t, c, http.MethodDelete, fmt.Sprintf("%ssystem/backup/%d", prowlarrBase, id), nil)
	if slices.ContainsFunc(prowlarrList(t, c, "system/backup"), func(b map[string]any) bool { return numberID(b) == id }) {
		t.Error("the deleted backup is still listed")
	}
}
