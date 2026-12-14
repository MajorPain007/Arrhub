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

const brokenIndexerName = "arrhub-test-newznab-broken"

func viaArrhub(t *testing.T, c *http.Client, method, path string, body any) answer {
	t.Helper()
	return fetch(t, c, method, arrhub+"/api/i/prowlarr/api/v1/"+path, body, nil)
}

func prowlarrList(t *testing.T, c *http.Client, path string) []map[string]any {
	t.Helper()
	return listOf(t, c, arrhub+"/api/i/prowlarr/api/v1/"+path)
}

func brokenIndexer(t *testing.T, c *http.Client) map[string]any {
	t.Helper()
	removeNamed(t, "indexer", brokenIndexerName)
	var schemas []map[string]any
	_ = json.Unmarshal(prowlarr(t, http.MethodGet, "indexer/schema", nil).body, &schemas)
	i := slices.IndexFunc(schemas, func(s map[string]any) bool { return s["name"] == "Generic Newznab" })
	if i < 0 {
		t.Fatal("prowlarr has no Generic Newznab schema")
	}
	indexer := schemas[i]
	indexer["name"], indexer["appProfileId"], indexer["enable"] = brokenIndexerName, 1, false
	setField(t, indexer, "baseUrl", newznabURL)
	setField(t, indexer, "apiKey", "wrong")
	a := prowlarr(t, http.MethodPost, "indexer", indexer)
	if a.status != http.StatusCreated || json.Unmarshal(a.body, &indexer) != nil {
		t.Fatalf("prowlarr did not take the disabled broken indexer: %d %s", a.status, a.body)
	}
	t.Cleanup(func() { prowlarr(t, http.MethodDelete, fmt.Sprintf("indexer/%d", numberID(indexer)), nil) })
	if a := viaArrhub(t, c, http.MethodPut, "indexer/bulk", map[string]any{"ids": []int{numberID(indexer)}, "enable": true}); a.status/100 != 2 {
		t.Fatalf("enabling the broken indexer through arrhub answered %d %s", a.status, a.body)
	}
	return indexer
}

func TestIndexerListShowsStatusProtocolPriorityProfileAndTags(t *testing.T) {
	mock := mockIndexer(t)
	c := session(t)
	list := prowlarrList(t, c, "indexer")
	i := slices.IndexFunc(list, func(m map[string]any) bool { return m["name"] == mockIndexerName })
	if i < 0 {
		t.Fatalf("the indexer list through arrhub lacks %s: %v", mockIndexerName, list)
	}
	row := list[i]
	if row["enable"] != true || row["protocol"] != "usenet" || row["priority"] == nil || row["appProfileId"] != float64(1) {
		t.Errorf("the mock indexer row lacks status, protocol, priority or app profile: %v", row)
	}
	if _, ok := row["tags"].([]any); !ok {
		t.Errorf("the mock indexer row has no tag list: %v", row)
	}
	if numberID(row) != numberID(mock) {
		t.Errorf("the list shows id %d, prowlarr made %d", numberID(row), numberID(mock))
	}
	profiles := prowlarrList(t, c, "appprofile")
	if !slices.ContainsFunc(profiles, func(p map[string]any) bool { return p["id"] == float64(1) && p["name"] != "" }) {
		t.Errorf("the app profiles through arrhub lack profile 1: %v", profiles)
	}
	prowlarrList(t, c, "tag")
	prowlarrList(t, c, "indexerstatus")
}

func TestTestAllReportsEachIndexerAndTheFailedOneIsDisabledUntilLater(t *testing.T) {
	good := mockIndexer(t)
	c := session(t)
	bad := brokenIndexer(t, c)
	var results []struct {
		ID                 int
		IsValid            bool
		ValidationFailures []struct{ ErrorMessage string }
	}
	a := viaArrhub(t, c, http.MethodPost, "indexer/testall", nil)
	if a.status/100 != 2 && a.status != http.StatusBadRequest || json.Unmarshal(a.body, &results) != nil {
		t.Fatalf("test all through arrhub answered %d %s", a.status, a.body)
	}
	byID := map[int]int{}
	for i, r := range results {
		byID[r.ID] = i
	}
	g, okGood := byID[numberID(good)]
	b, okBad := byID[numberID(bad)]
	if !okGood || !okBad {
		t.Fatalf("test all lacks a result for the mock (%d) or the broken indexer (%d): %s", numberID(good), numberID(bad), a.body)
	}
	if !results[g].IsValid {
		t.Errorf("the mock indexer failed the test: %s", a.body)
	}
	if results[b].IsValid || len(results[b].ValidationFailures) == 0 || results[b].ValidationFailures[0].ErrorMessage == "" {
		t.Errorf("the broken indexer passed or came without the message of the app: %s", a.body)
	}
	statuses := prowlarrList(t, c, "indexerstatus")
	i := slices.IndexFunc(statuses, func(s map[string]any) bool { return s["indexerId"] == float64(numberID(bad)) })
	if i < 0 {
		t.Fatalf("indexerstatus has no entry for the broken indexer after the failed test: %v", statuses)
	}
	till, err := time.Parse(time.RFC3339, fmt.Sprint(statuses[i]["disabledTill"]))
	if err != nil || !till.After(time.Now()) {
		t.Errorf("the broken indexer is not disabled until a later time: %v", statuses[i])
	}
}

func TestIndexerIsAddedFromItsDefinitionThroughArrhub(t *testing.T) {
	c := session(t)
	const name = "arrhub-test-newznab-added"
	removeNamed(t, "indexer", name)
	t.Cleanup(func() { removeNamed(t, "indexer", name) })
	schemas := prowlarrList(t, c, "indexer/schema")
	if len(schemas) < 500 {
		t.Fatalf("indexer/schema through arrhub has %d definitions, want more than 500", len(schemas))
	}
	i := slices.IndexFunc(schemas, func(s map[string]any) bool { return s["name"] == "Generic Newznab" })
	if i < 0 {
		t.Fatal("the definitions through arrhub lack Generic Newznab")
	}
	indexer := schemas[i]
	if indexer["protocol"] != "usenet" || indexer["language"] == "" || indexer["privacy"] == "" {
		t.Errorf("the definition lacks protocol, language or privacy for the filters: %v", indexer)
	}
	profiles := prowlarrList(t, c, "appprofile")
	if len(profiles) == 0 {
		t.Fatal("prowlarr has no app profile")
	}
	indexer["name"], indexer["appProfileId"], indexer["enable"] = name, profiles[0]["id"], true
	setField(t, indexer, "baseUrl", newznabURL)
	setField(t, indexer, "apiKey", newznabKey)
	if a := viaArrhub(t, c, http.MethodPost, "indexer/test", indexer); a.status != http.StatusOK {
		t.Fatalf("the test of the new indexer through arrhub answered %d %s", a.status, a.body)
	}
	if a := viaArrhub(t, c, http.MethodPost, "indexer", indexer); a.status != http.StatusCreated {
		t.Fatalf("saving the new indexer through arrhub answered %d %s", a.status, a.body)
	}
	if !slices.ContainsFunc(prowlarrList(t, c, "indexer"), func(m map[string]any) bool { return m["name"] == name && m["enable"] == true }) {
		t.Errorf("the saved indexer %s is not in the list", name)
	}
}

func TestSearchGrabAndDownloadGoThroughArrhub(t *testing.T) {
	indexer := mockIndexer(t)
	ours := prowlarrClient(t)
	c := session(t)
	hits := prowlarrList(t, c, fmt.Sprintf("search?query=%s&type=search&indexerIds=%d&categories=5000&limit=100&offset=0", "Arrhub+Test+Show", numberID(indexer)))
	if len(hits) == 0 || len(hits) == mockReleaseCount {
		t.Fatalf("searching the show in TV through arrhub returned %d of %d releases", len(hits), mockReleaseCount)
	}
	hit := hits[0]
	cats, _ := hit["categories"].([]any)
	if hit["indexer"] != mockIndexerName || hit["title"] == "" || hit["size"].(float64) <= 0 || hit["ageMinutes"] == nil || hit["grabs"] == nil || len(cats) == 0 || hit["protocol"] != "usenet" {
		t.Errorf("the hit lacks indexer, title, size, age, grabs, category or protocol: %v", hit)
	}
	link, err := url.Parse(fmt.Sprint(hit["downloadUrl"]))
	if err != nil || link.Query().Get("apikey") != "(hidden)" || link.Query().Get("link") == "" {
		t.Fatalf("the download link through arrhub does not hide the key or lacks the link: %v", hit["downloadUrl"])
	}
	q := link.Query()
	q.Del("apikey")
	noFollow := &http.Client{Jar: c.Jar, Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	download := fetch(t, noFollow, http.MethodGet, fmt.Sprintf("%s/api/i/prowlarr/%d/download?%s", arrhub, numberID(indexer), q.Encode()), nil, nil)
	if download.status/100 != 3 {
		t.Errorf("the download of a usenet hit through arrhub answered %d %s, want the redirect of prowlarr to the indexer", download.status, download.body)
	}
	if a := viaArrhub(t, c, http.MethodPost, "search", map[string]any{"guid": hit["guid"], "indexerId": numberID(indexer)}); a.status != http.StatusOK {
		t.Fatalf("grab of %s through arrhub answered %d %s", hit["title"], a.status, a.body)
	}
	if ours {
		waitForMockJob(t, hit["title"].(string))
	}
	if a := viaArrhub(t, c, http.MethodPost, "search", map[string]any{"guid": "arrhub-test-unknown", "indexerId": numberID(indexer)}); a.status/100 == 2 || !strings.Contains(string(a.body), "search") {
		t.Errorf("grab of an unknown hit through arrhub answered %d %s, want an error that asks to search again", a.status, a.body)
	}
}
