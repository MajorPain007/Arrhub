package api_test

import (
	"encoding/json"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
)

type historyFieldsItem struct {
	Event        string   `json:"event"`
	Instance     string   `json:"instance"`
	EpisodeTitle string   `json:"episodeTitle"`
	Languages    []string `json:"languages"`
	Formats      []string `json:"formats"`
	Score        int      `json:"score"`
	Client       string   `json:"client"`
	Indexer      string   `json:"indexer"`
	Group        string   `json:"group"`
	AgeMinutes   int      `json:"ageMinutes"`
	Published    string   `json:"published"`
	DownloadURL  string   `json:"downloadUrl"`
	InfoURL      string   `json:"infoUrl"`
	Source       string   `json:"source"`
	Destination  string   `json:"destination"`
	Reason       string   `json:"reason"`
	Message      string   `json:"message"`
}

func historyFieldsOf(t *testing.T, instType, body string) (historyFieldsItem, map[string]json.RawMessage) {
	t.Helper()
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(body))
	key := sonarrKey
	switch instType {
	case "radarr":
		key = radarrKey
	case "sabnzbd":
		key = sabKey
	}
	addInstance(t, e, "a", instType, "App", up.URL, key)
	rec := e.do(http.MethodGet, "/api/activity/history", "")
	e.want(rec, http.StatusOK)
	var typed struct {
		Items []historyFieldsItem `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &typed); err != nil {
		t.Fatal(err)
	}
	var raw struct {
		Items []map[string]json.RawMessage `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	if len(typed.Items) != 1 || len(raw.Items) != 1 {
		t.Fatalf("items = %d, want 1: %s", len(typed.Items), rec.Body.String())
	}
	return typed.Items[0], raw.Items[0]
}

func historyRec(extra, data string) string {
	return `{"records":[{"id":9,"eventType":"grabbed","date":"2026-11-21T13:50:23Z","sourceTitle":"X.S38E07.720p",` + extra + `"data":` + data + `}]}`
}

const historySimpsons = `{"id":9,"eventType":"grabbed","date":"2026-11-21T13:50:23Z","sourceTitle":"The.Simpsons.S38E07.720p","seriesId":2,"series":{"title":"The Simpsons"},"episode":{"seasonNumber":38,"episodeNumber":7,"title":"Dream"},"languages":[{"name":"English"},{"name":"German"}],"quality":{"quality":{"name":"WEBDL-720p"}},"customFormats":[{"name":"x265"}],"customFormatScore":15,"data":{"indexer":"Demo","releaseGroup":"DEMO","ageMinutes":"130.4","downloadClientName":"SABnzbd","publishedDate":"2026-11-21T10:00:00Z","downloadUrl":"http://x/dl","nzbInfoUrl":"http://x/info","droppedPath":"/in/a.mkv","importedPath":"/out/a.mkv","reason":"Manual","message":"boom"}}`

func TestHistorySonarrRowCarriesTheNewFields(t *testing.T) {
	it, _ := historyFieldsOf(t, "sonarr", `{"records":[`+historySimpsons+`]}`)
	if it.EpisodeTitle != "Dream" || !slices.Equal(it.Languages, []string{"English", "German"}) || !slices.Equal(it.Formats, []string{"x265"}) || it.Score != 15 {
		t.Errorf("episodeTitle/languages/formats/score = %q/%v/%v/%d", it.EpisodeTitle, it.Languages, it.Formats, it.Score)
	}
	if it.Client != "SABnzbd" || it.Indexer != "Demo" || it.Group != "DEMO" || it.AgeMinutes != 130 {
		t.Errorf("client/indexer/group/age = %q/%q/%q/%d", it.Client, it.Indexer, it.Group, it.AgeMinutes)
	}
	if it.Published != "2026-11-21T10:00:00Z" || it.DownloadURL != "http://x/dl" || it.InfoURL != "http://x/info" {
		t.Errorf("published/downloadUrl/infoUrl = %q/%q/%q", it.Published, it.DownloadURL, it.InfoURL)
	}
	if it.Source != "/in/a.mkv" || it.Destination != "/out/a.mkv" || it.Reason != "Manual" || it.Message != "boom" {
		t.Errorf("source/destination/reason/message = %q/%q/%q/%q", it.Source, it.Destination, it.Reason, it.Message)
	}
}

func TestHistoryRadarrRowCarriesTheNewFields(t *testing.T) {
	it, raw := historyFieldsOf(t, "radarr", `{"records":[{"id":31,"eventType":"grabbed","date":"2026-11-20T10:00:00Z","sourceTitle":"Film.2024-GRP","movieId":8,"movie":{"title":"Film"},"languages":[{"name":"German"}],"quality":{"quality":{"name":"WEBDL-2160p"}},"customFormats":[{"name":"HDR"},{"name":"Atmos"}],"customFormatScore":-5,"data":{"indexer":"Idx","downloadClient":"qbit","releaseGroup":"GRP"}}]}`)
	if !slices.Equal(it.Languages, []string{"German"}) || !slices.Equal(it.Formats, []string{"HDR", "Atmos"}) || it.Score != -5 {
		t.Errorf("languages/formats/score = %v/%v/%d", it.Languages, it.Formats, it.Score)
	}
	if it.Client != "qbit" || it.Indexer != "Idx" || it.Group != "GRP" {
		t.Errorf("client/indexer/group = %q/%q/%q", it.Client, it.Indexer, it.Group)
	}
	if _, ok := raw["episodeTitle"]; ok {
		t.Errorf("movie row has episodeTitle: %s", raw["episodeTitle"])
	}
}

func TestHistoryClientPrefersDownloadClientName(t *testing.T) {
	it, _ := historyFieldsOf(t, "sonarr", historyRec("", `{"downloadClientName":"Name","downloadClient":"Other"}`))
	if it.Client != "Name" {
		t.Errorf("client = %q, want Name", it.Client)
	}
}

func TestHistoryAgeMinutesFallbacks(t *testing.T) {
	for name, tc := range map[string]struct {
		data string
		want int
	}{
		"minutes rounded up":  {`{"ageMinutes":"130.6"}`, 131},
		"hours when no min":   {`{"ageHours":"3"}`, 180},
		"hours when 0 min":    {`{"ageMinutes":"0","ageHours":"3"}`, 180},
		"days":                {`{"age":"2"}`, 2880},
		"days when 0 min/hrs": {`{"ageMinutes":"0","ageHours":"0","age":"2"}`, 2880},
	} {
		t.Run(name, func(t *testing.T) {
			it, _ := historyFieldsOf(t, "sonarr", historyRec("", tc.data))
			if it.AgeMinutes != tc.want {
				t.Errorf("ageMinutes = %d, want %d", it.AgeMinutes, tc.want)
			}
		})
	}
}

func TestHistoryMissingFieldsAreOmittedExceptScore(t *testing.T) {
	_, raw := historyFieldsOf(t, "sonarr", historyRec("", `{}`))
	for _, k := range []string{"episodeTitle", "languages", "formats", "client", "indexer", "group", "ageMinutes", "published", "downloadUrl", "infoUrl", "source", "destination", "reason"} {
		if _, ok := raw[k]; ok {
			t.Errorf("%s present: %s", k, raw[k])
		}
	}
	if string(raw["score"]) != "0" {
		t.Errorf("score = %s, want 0", raw["score"])
	}
}

func TestHistoryRedactsSecretsInTheNewTextFields(t *testing.T) {
	const secret = "SECRETSECRETSECRETSECRET1234"
	url := "http://prowlarr:9696/1/download?apikey=" + secret + "&link=abc&file=x"
	data := `{"downloadUrl":"` + url + `","nzbInfoUrl":"` + url + `","reason":"` + url + `","indexer":"` + url + `","droppedPath":"` + url + `"}`
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(historyRec("", data)))
	addInstance(t, e, "a", "sonarr", "App", up.URL, sonarrKey)
	rec := e.do(http.MethodGet, "/api/activity/history", "")
	e.want(rec, http.StatusOK)
	if strings.Contains(rec.Body.String(), secret) {
		t.Errorf("body contains the key: %s", rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "apikey=(hidden)") {
		t.Errorf("no apikey=(hidden): %s", rec.Body.String())
	}
}

func TestHistoryIgnoredEventAndFilter(t *testing.T) {
	e := newEnv(t)
	body := historyArrBody(2,
		historySonarrRec(1, "downloadIgnored", historyBase(20, 10, 0), "A.S01E01", 1),
		historySonarrRec(2, "grabbed", historyBase(20, 11, 0), "B.S01E02", 2))
	up := newUpstream(t, jsonHandler(body))
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	r := getHistory(t, e, "")
	if len(r.Items) != 2 || historyFind(t, r, "tv", "ignored").HistoryID != 1 {
		t.Errorf("items = %v", historyTitles(r.Items))
	}
	r = getHistory(t, e, "type=ignored")
	if len(r.Items) != 1 || r.Total != 1 || r.Items[0].Event != "ignored" {
		t.Errorf("ignored = %v, total %d", historyTitles(r.Items), r.Total)
	}
	rec := e.do(http.MethodGet, "/api/activity/history?type=bogus", "")
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "ignored") {
		t.Errorf("status %d body %s", rec.Code, rec.Body.String())
	}
}

func TestHistorySabRowHasOnlyScoreZero(t *testing.T) {
	_, raw := historyFieldsOf(t, "sabnzbd", historySabBody(1, historySabSlot("n1", "Show.S01E02", "Completed", historyUnix(20, 13, 0), "")))
	for _, k := range []string{"episodeTitle", "languages", "formats", "client", "indexer", "group", "ageMinutes", "published", "downloadUrl", "infoUrl", "source", "destination", "reason"} {
		if _, ok := raw[k]; ok {
			t.Errorf("%s present: %s", k, raw[k])
		}
	}
	if string(raw["score"]) != "0" {
		t.Errorf("score = %s, want 0", raw["score"])
	}
}

func TestOpenAPIHistoryKnowsIgnoredAndTheFields(t *testing.T) {
	raw, err := os.ReadFile("openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Paths map[string]struct {
			Get struct {
				Parameters []struct {
					Name   string `json:"name"`
					Schema struct {
						Enum []string `json:"enum"`
					} `json:"schema"`
				} `json:"parameters"`
			} `json:"get"`
		} `json:"paths"`
		Components struct {
			Schemas map[string]struct {
				Properties map[string]struct {
					Type  string   `json:"type"`
					Enum  []string `json:"enum"`
					Items struct {
						Type string `json:"type"`
					} `json:"items"`
				} `json:"properties"`
			} `json:"schemas"`
		} `json:"components"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, p := range doc.Paths["/api/activity/history"].Get.Parameters {
		if p.Name == "type" {
			found = true
			if !slices.Contains(p.Schema.Enum, "ignored") {
				t.Errorf("type enum = %v, want ignored", p.Schema.Enum)
			}
		}
	}
	if !found {
		t.Error("no type parameter")
	}
	props := doc.Components.Schemas["HistoryItem"].Properties
	if !slices.Contains(props["event"].Enum, "ignored") {
		t.Errorf("event enum = %v, want ignored", props["event"].Enum)
	}
	for name, typ := range map[string]string{
		"episodeTitle": "string", "languages": "array", "formats": "array", "score": "integer",
		"client": "string", "indexer": "string", "group": "string", "ageMinutes": "integer",
		"published": "string", "downloadUrl": "string", "infoUrl": "string", "source": "string",
		"destination": "string", "reason": "string",
	} {
		p, ok := props[name]
		if !ok || p.Type != typ {
			t.Errorf("HistoryItem.%s = %+v (present %v), want type %s", name, p, ok, typ)
		}
		if typ == "array" && p.Items.Type != "string" {
			t.Errorf("HistoryItem.%s items = %q, want string", name, p.Items.Type)
		}
	}
}

func TestHistoryRedactsSecretsInEveryOtherNewTextField(t *testing.T) {
	const secret = "SECRETSECRETSECRETSECRET1234"
	url := "http://prowlarr:9696/1/download?apikey=" + secret + "&link=abc"
	rec := `{"id":9,"eventType":"grabbed","date":"2026-11-21T13:50:23Z","sourceTitle":"X","seriesId":2,"series":{"title":"S"},"episode":{"seasonNumber":1,"episodeNumber":1,"title":"` + url + `"},"languages":[{"name":"` + url + `"}],"customFormats":[{"name":"` + url + `"}],"data":{"importedPath":"` + url + `","publishedDate":"` + url + `","releaseGroup":"` + url + `","downloadClientName":"` + url + `"}}`
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(`{"records":[`+rec+`]}`))
	addInstance(t, e, "a", "sonarr", "App", up.URL, sonarrKey)
	out := e.do(http.MethodGet, "/api/activity/history", "")
	e.want(out, http.StatusOK)
	if strings.Contains(out.Body.String(), secret) {
		t.Errorf("body contains the key: %s", out.Body.String())
	}
	if n := strings.Count(out.Body.String(), "apikey=(hidden)"); n < 6 {
		t.Errorf("%d fields hidden, want 6: %s", n, out.Body.String())
	}
}
