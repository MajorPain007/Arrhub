//go:build integration

package testenv

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

var settingsApps = []string{"sonarr", "radarr"}

func TestIndexerDownloadClientAndImportListOptionsRoundTripThroughTheProxy(t *testing.T) {
	c := session(t)
	changes := map[string]map[string]any{
		"indexer":        {"minimumAge": 7.0, "retention": 11.0, "maximumSize": 13.0, "rssSyncInterval": 17.0},
		"downloadclient": {"enableCompletedDownloadHandling": false, "autoRedownloadFailed": false},
		"importlist":     {"listSyncLevel": "logOnly"},
	}
	for _, app := range settingsApps {
		for area, change := range changes {
			url := appBase(app) + "config/" + area
			before := sendMap(t, c, http.MethodGet, url, nil)
			target := fmt.Sprintf("%s/%d", url, numberID(before))
			t.Cleanup(func() { fetch(t, c, http.MethodPut, target, before, nil) })
			edited := map[string]any{}
			for k, v := range before {
				edited[k] = v
			}
			for k, v := range change {
				if _, ok := before[k]; !ok {
					t.Fatalf("%s %s has no field %s: %v", app, area, k, before)
				}
				edited[k] = v
			}
			send(t, c, http.MethodPut, target, edited)
			after := sendMap(t, c, http.MethodGet, url, nil)
			for k, v := range change {
				if after[k] != v {
					t.Errorf("%s %s %s = %v after saving, want %v", app, area, k, after[k], v)
				}
			}
			send(t, c, http.MethodPut, target, before)
			if restored := sendMap(t, c, http.MethodGet, url, nil); fmt.Sprint(restored) != fmt.Sprint(before) {
				t.Errorf("%s %s differs after restoring: %v, was %v", app, area, restored, before)
			}
		}
	}
}

func TestAutoTaggingAndReleaseProfilesWorkForBothAppsThroughTheProxy(t *testing.T) {
	c := session(t)
	sweepTestData(t, c)
	for _, app := range settingsApps {
		base := appBase(app)
		tag := sendMap(t, c, http.MethodPost, base+"tag", map[string]any{"label": testPrefix + "auto"})
		t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%stag/%d", base, numberID(tag)), nil, nil) })

		schemas := listOf(t, c, base+"autotagging/schema")
		i := slices.IndexFunc(schemas, func(s map[string]any) bool { return s["implementation"] == "RootFolderSpecification" })
		if i < 0 {
			t.Fatalf("%s autotagging schema has no RootFolderSpecification", app)
		}
		spec := schemas[i]
		spec["name"] = "Root"
		setField(t, spec, "value", "/tmp/media")
		created := sendMap(t, c, http.MethodPost, base+"autotagging", map[string]any{"name": testPrefix + "auto", "removeTagsAutomatically": false, "tags": []any{tag["id"]}, "specifications": []any{spec}})
		autoURL := fmt.Sprintf("%sautotagging/%d", base, numberID(created))
		t.Cleanup(func() { fetch(t, c, http.MethodDelete, autoURL, nil, nil) })
		if got := sendMap(t, c, http.MethodGet, autoURL, nil); got["name"] != testPrefix+"auto" {
			t.Errorf("%s auto tag reads back as %v", app, got)
		}
	}

	base := appBase("radarr")
	made := sendMap(t, c, http.MethodPost, base+"releaseprofile", map[string]any{"name": testPrefix + "release", "enabled": true, "required": []any{"x264"}, "ignored": []any{"cam"}, "tags": []any{}, "indexerId": 0})
	url := fmt.Sprintf("%sreleaseprofile/%d", base, numberID(made))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, url, nil, nil) })
	made["ignored"] = []any{"cam", "ts"}
	send(t, c, http.MethodPut, url, made)
	if got := sendMap(t, c, http.MethodGet, url, nil); !slices.Equal(got["ignored"].([]any), []any{"cam", "ts"}) {
		t.Errorf("radarr release profile ignored = %v", got["ignored"])
	}
}

func TestTestAllBulkEditAndBulkDeleteReachTheAppsThroughTheProxy(t *testing.T) {
	c := session(t)
	sweepTestData(t, c)
	for _, app := range settingsApps {
		base := appBase(app) + "downloadclient"
		schemas := listOf(t, c, base+"/schema")
		i := slices.IndexFunc(schemas, func(s map[string]any) bool { return s["implementation"] == "UsenetBlackhole" })
		if i < 0 {
			t.Fatalf("%s schema has no UsenetBlackhole", app)
		}
		var ids []int
		for n := 0; n < 2; n++ {
			bh := schemas[i]
			bh["name"] = fmt.Sprintf("%s%d-%d", testPrefix, n, time.Now().UnixNano())
			bh["enable"] = true
			setField(t, bh, "nzbFolder", "/tmp")
			setField(t, bh, "watchFolder", "/tmp")
			id := numberID(sendMap(t, c, http.MethodPost, base+"?forceSave=true", bh))
			ids = append(ids, id)
			t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%s/%d", base, id), nil, nil) })
		}

		results := listOfPost(t, c, base+"/testall")
		for _, id := range ids {
			if !slices.ContainsFunc(results, func(r map[string]any) bool { return numberID(r) == id }) {
				t.Errorf("%s testall has no result for client %d: %v", app, id, results)
			}
		}

		send(t, c, http.MethodPut, base+"/bulk", map[string]any{"ids": ids, "enable": false, "priority": 9, "tags": []any{}, "applyTags": "add"})
		for _, id := range ids {
			got := sendMap(t, c, http.MethodGet, fmt.Sprintf("%s/%d", base, id), nil)
			if got["enable"] != false || got["priority"] != 9.0 {
				t.Errorf("%s client %d after the bulk edit: enable=%v priority=%v, want false and 9", app, id, got["enable"], got["priority"])
			}
		}

		send(t, c, http.MethodDelete, base+"/bulk", map[string]any{"ids": ids})
		for _, id := range ids {
			if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%s/%d", base, id), nil, nil); a.status != http.StatusNotFound {
				t.Errorf("%s client %d still answers %d after the bulk delete", app, id, a.status)
			}
		}
	}
}

func listOfPost(t *testing.T, c *http.Client, url string) []map[string]any {
	t.Helper()
	var l []map[string]any
	if err := json.Unmarshal(send(t, c, http.MethodPost, url, nil), &l); err != nil {
		t.Fatalf("POST %s: %v", url, err)
	}
	return l
}

func settingsState(t *testing.T, c *http.Client, base string) string {
	t.Helper()
	var all []string
	for _, p := range []string{"config/mediamanagement", "config/naming", "config/ui", "config/indexer", "config/downloadclient", "config/importlist", "tag", "qualityprofile", "customformat", "delayprofile", "downloadclient", "indexer", "importlist", "notification"} {
		all = append(all, p+"="+string(send(t, c, http.MethodGet, base+p, nil)))
	}
	return strings.Join(all, "\n")
}

func startTime(t *testing.T, c *http.Client, base string) string {
	t.Helper()
	return sendMap(t, c, http.MethodGet, base+"system/status", nil)["startTime"].(string)
}

func restartAndWait(t *testing.T, c *http.Client, base, started string) {
	t.Helper()
	send(t, c, http.MethodPost, base+"system/restart", nil)
	deadline := time.Now().Add(150 * time.Second)
	for time.Now().Before(deadline) {
		time.Sleep(3 * time.Second)
		if a := fetch(t, c, http.MethodGet, base+"system/status", nil, nil); a.status == http.StatusOK && !bytes.Contains(a.body, []byte(started)) {
			return
		}
	}
	t.Fatal("the app does not come back with a new start time after the restart")
}

func changeThenRestore(t *testing.T, c *http.Client, base, before string, restore func()) {
	t.Helper()
	tag := sendMap(t, c, http.MethodPost, base+"tag", map[string]any{"label": testPrefix + "restore"})
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%stag/%d", base, numberID(tag)), nil, nil) })
	started := startTime(t, c, base)
	restore()
	restartAndWait(t, c, base, started)
	if after := settingsState(t, c, base); after != before {
		t.Errorf("the state after the restore differs from the state at the backup (the tag made after the backup must be gone):\n%s\n---\n%s", before, after)
	}
}

func TestBackupIsCreatedDownloadedRestoredAndDeletedThroughTheProxy(t *testing.T) {
	c := session(t)
	base := appBase("sonarr2")
	known := map[int]bool{}
	for _, b := range listOf(t, c, base+"system/backup") {
		known[numberID(b)] = true
	}
	before := settingsState(t, c, base)

	send(t, c, http.MethodPost, base+"command", map[string]any{"name": "Backup"})
	var mine map[string]any
	for i := 0; i < 40 && mine == nil; i++ {
		time.Sleep(time.Second)
		for _, b := range listOf(t, c, base+"system/backup") {
			if !known[numberID(b)] && b["type"] == "manual" {
				mine = b
			}
		}
	}
	if mine == nil {
		t.Fatal("the new backup does not show up in the list")
	}
	id := numberID(mine)
	deleted := false
	t.Cleanup(func() {
		if !deleted {
			fetch(t, c, http.MethodDelete, fmt.Sprintf("%ssystem/backup/%d", base, id), nil, nil)
		}
	})

	zip := fetch(t, c, http.MethodGet, arrhub+"/api/i/sonarr2/backup/manual/"+mine["name"].(string), nil, nil)
	if zip.status != http.StatusOK || !bytes.HasPrefix(zip.body, []byte("PK")) {
		t.Fatalf("the backup download answered %d with %d bytes", zip.status, len(zip.body))
	}

	changeThenRestore(t, c, base, before, func() {
		send(t, c, http.MethodPost, fmt.Sprintf("%ssystem/backup/restore/%d", base, id), nil)
	})

	changeThenRestore(t, c, base, before, func() {
		var body bytes.Buffer
		w := multipart.NewWriter(&body)
		part, _ := w.CreateFormFile("file", mine["name"].(string))
		_, _ = part.Write(zip.body)
		_ = w.Close()
		req, err := http.NewRequest(http.MethodPost, base+"system/backup/restore/upload", &body)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("X-Arrhub", "1")
		req.Header.Set("Content-Type", w.FormDataContentType())
		resp, err := c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("the upload restore answered %d", resp.StatusCode)
		}
	})

	deleted = true
	send(t, c, http.MethodDelete, fmt.Sprintf("%ssystem/backup/%d", base, id), nil)
	for _, b := range listOf(t, c, base+"system/backup") {
		if numberID(b) == id {
			t.Error("the deleted backup is still listed")
		}
	}
}
