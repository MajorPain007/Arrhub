//go:build integration

package testenv

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"testing"
)

var posterPath = regexp.MustCompile(`^/MediaCoverProxy/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$`)

func imageRequest(t *testing.T, c *http.Client, url string, header map[string]string) *http.Response {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	for k, v := range header {
		req.Header.Set(k, v)
	}
	resp, err := c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = resp.Body.Close() })
	return resp
}

func TestLookupPostersLoadAsImagesThroughTheProxy(t *testing.T) {
	c := session(t)
	for _, tc := range testTitles {
		var url string
		for _, found := range tc.lookup(t, c) {
			images, _ := found["images"].([]any)
			for _, raw := range images {
				if img, _ := raw.(map[string]any); img["coverType"] == "poster" {
					if u, _ := img["url"].(string); posterPath.MatchString(u) && url == "" {
						url = u
					}
				}
			}
		}
		if url == "" {
			t.Fatalf("%s: the lookup of %q has no poster under /MediaCoverProxy/", tc.id, tc.term)
		}
		full := arrhub + "/api/i/" + tc.id + url
		img := map[string]string{"Sec-Fetch-Site": "same-origin", "Sec-Fetch-Dest": "image"}
		if resp := imageRequest(t, c, full, img); resp.StatusCode != http.StatusOK || !strings.HasPrefix(resp.Header.Get("Content-Type"), "image/") {
			t.Errorf("%s: poster answered %d %q, want an image", tc.id, resp.StatusCode, resp.Header.Get("Content-Type"))
		}
		if resp := imageRequest(t, c, full, nil); resp.StatusCode != http.StatusForbidden {
			t.Errorf("%s: poster without image headers answered %d, want 403", tc.id, resp.StatusCode)
		}
		if resp := imageRequest(t, c, full, map[string]string{"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Dest": "image"}); resp.StatusCode != http.StatusForbidden {
			t.Errorf("%s: cross-site poster answered %d, want 403", tc.id, resp.StatusCode)
		}
	}
}

func TestLibraryImportAddsAnUnmappedDummyFolderThroughTheProxy(t *testing.T) {
	c := session(t)
	for _, tc := range testTitles {
		container := "arrhubtest-" + tc.id + "-1"
		var roots []struct {
			Path            string
			UnmappedFolders []struct{ Name, Path string }
		}
		if a := fetch(t, c, http.MethodGet, tc.base()+"rootfolder", nil, nil); json.Unmarshal(a.body, &roots) != nil || len(roots) == 0 {
			t.Fatalf("%s rootfolder answered %d %s", tc.id, a.status, a.body)
		}
		dir := roots[0].Path + "/ZZ Import " + tc.id
		inContainer(t, container, "mkdir -p '"+dir+"'")
		t.Cleanup(func() { inContainer(t, container, "rm -rf '"+dir+"'") })

		if a := fetch(t, c, http.MethodGet, tc.base()+"rootfolder", nil, nil); json.Unmarshal(a.body, &roots) != nil || !strings.Contains(string(a.body), dir) {
			t.Fatalf("%s: the root folder list does not show %q as unmapped: %s", tc.id, dir, a.body)
		}

		body := tc.lookup(t, c)[0]
		if id, _ := body["id"].(float64); id != 0 {
			t.Fatalf("%s: %q is already in the library", tc.id, tc.term)
		}
		var profiles []struct{ ID int }
		if a := fetch(t, c, http.MethodGet, tc.base()+"qualityprofile", nil, nil); json.Unmarshal(a.body, &profiles) != nil || len(profiles) == 0 {
			t.Fatalf("%s qualityprofile answered %d %s", tc.id, a.status, a.body)
		}
		delete(body, "path")
		delete(body, "added")
		delete(body, "id")
		body["path"], body["rootFolderPath"], body["qualityProfileId"], body["monitored"] = dir, roots[0].Path, profiles[0].ID, false
		if tc.id == "sonarr" {
			body["seasonFolder"], body["seriesType"] = true, "standard"
			body["addOptions"] = map[string]any{"monitor": "none", "searchForMissingEpisodes": false, "searchForCutoffUnmetEpisodes": false}
		} else {
			body["minimumAvailability"] = "announced"
			body["addOptions"] = map[string]any{"monitor": "none", "searchForMovie": false}
		}
		a := fetch(t, c, http.MethodPost, tc.base()+tc.list+"/import", []any{body}, nil)
		if a.status >= 300 {
			t.Fatalf("%s import answered %d %s", tc.id, a.status, a.body)
		}
		var list []struct {
			ID   int
			Path string
		}
		if g := fetch(t, c, http.MethodGet, tc.base()+tc.list, nil, nil); json.Unmarshal(g.body, &list) != nil {
			t.Fatalf("%s list answered %d %s", tc.id, g.status, g.body)
		}
		id := 0
		for _, item := range list {
			if item.Path == dir {
				id = item.ID
			}
		}
		if id == 0 {
			t.Fatalf("%s: after the import no title has the path %q", tc.id, dir)
		}
		t.Cleanup(func() { tc.remove(t, c, id, false) })
	}
}
