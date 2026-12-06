//go:build integration

package testenv

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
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
