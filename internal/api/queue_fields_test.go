package api_test

import (
	"encoding/json"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
)

type queueFieldsItem struct {
	EpisodeID         int      `json:"episodeId"`
	Title             string   `json:"title"`
	EpisodeTitles     []string `json:"episodeTitles"`
	Languages         []string `json:"languages"`
	Formats           []string `json:"formats"`
	Score             int      `json:"score"`
	Protocol          string   `json:"protocol"`
	Indexer           string   `json:"indexer"`
	Client            string   `json:"client"`
	OutputPath        string   `json:"outputPath"`
	Added             string   `json:"added"`
	CanChangeCategory bool     `json:"canChangeCategory"`
}

type queueFieldsReply struct {
	Items []queueFieldsItem `json:"items"`
}

func fieldsOf(t *testing.T, instType, body string) (queueFieldsItem, map[string]json.RawMessage) {
	t.Helper()
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(body))
	key := sonarrKey
	if instType == "radarr" {
		key = radarrKey
	}
	addInstance(t, e, "a", instType, "App", up.URL, key)
	rec := e.do(http.MethodGet, "/api/activity/queue", "")
	e.want(rec, http.StatusOK)
	var typed queueFieldsReply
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

const simpsonsRecord = `{"id":5,"seriesId":2,"episodeId":962,"seasonNumber":38,"series":{"title":"The Simpsons"},"episode":{"seasonNumber":38,"episodeNumber":7,"title":"Dream Scenari-Moe"},"languages":[{"id":1,"name":"English"}],"quality":{"quality":{"name":"WEBDL-720p"}},"customFormats":[{"name":"x265"}],"customFormatScore":15,"size":2097152,"title":"The.Simpsons.S38E07.720p.WEB.h264-DEMO","added":"2026-11-21T13:50:23Z","status":"downloading","downloadId":"abc","protocol":"usenet","downloadClient":"SABnzbd","downloadClientHasPostImportCategory":true,"indexer":"Demo","outputPath":"/downloads/x","sizeleft":1,"timeleft":"00:00:00"}`

func TestQueueSonarrRowCarriesTheNewFields(t *testing.T) {
	it, _ := fieldsOf(t, "sonarr", `{"records":[`+simpsonsRecord+`]}`)
	if it.EpisodeID != 962 {
		t.Errorf("episodeId = %d, want 962", it.EpisodeID)
	}
	if !slices.Equal(it.EpisodeTitles, []string{"Dream Scenari-Moe"}) || !slices.Equal(it.Languages, []string{"English"}) || !slices.Equal(it.Formats, []string{"x265"}) {
		t.Errorf("episodeTitles/languages/formats = %v/%v/%v", it.EpisodeTitles, it.Languages, it.Formats)
	}
	if it.Score != 15 || it.Protocol != "usenet" || it.Indexer != "Demo" || it.Client != "SABnzbd" || it.OutputPath != "/downloads/x" || it.Added != "2026-11-21T13:50:23Z" || !it.CanChangeCategory {
		t.Errorf("row = %+v", it)
	}
}

func TestQueueRadarrRowCarriesTheNewFields(t *testing.T) {
	it, raw := fieldsOf(t, "radarr", `{"records":[{"id":31,"movieId":8,"movie":{"title":"Film"},"languages":[{"name":"German"},{"name":"English"}],"quality":{"quality":{"name":"WEBDL-2160p"}},"customFormats":[{"name":"HDR"},{"name":"Atmos"}],"customFormatScore":-5,"title":"Film.2024-GRP","added":"2026-11-20T10:00:00Z","status":"downloading","downloadId":"m1","protocol":"torrent","downloadClient":"qbit","downloadClientHasPostImportCategory":false,"indexer":"Idx","outputPath":"/dl/film","size":10,"sizeleft":5}]}`)
	if !slices.Equal(it.Languages, []string{"German", "English"}) || !slices.Equal(it.Formats, []string{"HDR", "Atmos"}) {
		t.Errorf("languages/formats = %v/%v", it.Languages, it.Formats)
	}
	if it.Score != -5 || it.Protocol != "torrent" || it.Indexer != "Idx" || it.Client != "qbit" || it.OutputPath != "/dl/film" || it.CanChangeCategory {
		t.Errorf("row = %+v", it)
	}
	if _, ok := raw["episodeTitles"]; ok {
		t.Errorf("movie row has episodeTitles: %s", raw["episodeTitles"])
	}
}

func packRecord(id int, ep string, lang string, format string, score int, changeCat bool) string {
	cat := "false"
	if changeCat {
		cat = "true"
	}
	return `{"id":` + string(rune('0'+id)) + `,"seriesId":7,"series":{"title":"Pack"},"episode":{"seasonNumber":1,"episodeNumber":` + string(rune('0'+id)) + `,"title":"` + ep + `"},"languages":[{"name":"` + lang + `"}],"customFormats":[{"name":"` + format + `"}],"customFormatScore":` + string(rune('0'+score)) + `,"title":"Pack.S01","size":10,"sizeleft":5,"status":"downloading","downloadId":"pk","downloadClientHasPostImportCategory":` + cat + `}`
}

func TestQueueSeasonPackMergesEpisodeTitlesLanguagesAndFormats(t *testing.T) {
	it, _ := fieldsOf(t, "sonarr", `{"records":[`+packRecord(1, "One", "English", "x265", 4, true)+`,`+packRecord(2, "Two", "English", "HDR", 9, true)+`]}`)
	if !slices.Equal(it.EpisodeTitles, []string{"Two", "One"}) {
		t.Errorf("episodeTitles = %v", it.EpisodeTitles)
	}
	if !slices.Equal(it.Languages, []string{"English"}) {
		t.Errorf("languages = %v, want one English", it.Languages)
	}
	if !slices.Equal(it.Formats, []string{"x265", "HDR"}) {
		t.Errorf("formats = %v", it.Formats)
	}
	if it.Score != 4 {
		t.Errorf("score = %d, want 4 of the first record", it.Score)
	}
	if !it.CanChangeCategory {
		t.Error("canChangeCategory = false, want true when all records allow it")
	}
}

func TestQueueSeasonPackCanChangeCategoryNeedsAllRecords(t *testing.T) {
	it, _ := fieldsOf(t, "sonarr", `{"records":[`+packRecord(1, "One", "English", "x265", 4, true)+`,`+packRecord(2, "Two", "English", "x265", 4, false)+`]}`)
	if it.CanChangeCategory {
		t.Error("canChangeCategory = true, want false when one record disallows it")
	}
}

func TestQueueSeasonPackDeduplicatesEpisodeTitles(t *testing.T) {
	it, _ := fieldsOf(t, "sonarr", `{"records":[`+packRecord(1, "Same", "English", "x265", 1, true)+`,`+packRecord(2, "Same", "German", "x265", 1, true)+`]}`)
	if !slices.Equal(it.EpisodeTitles, []string{"Same"}) {
		t.Errorf("episodeTitles = %v, want [Same]", it.EpisodeTitles)
	}
	if !slices.Equal(it.Languages, []string{"English", "German"}) {
		t.Errorf("languages = %v", it.Languages)
	}
	if !slices.Equal(it.Formats, []string{"x265"}) {
		t.Errorf("formats = %v, want [x265]", it.Formats)
	}
}

func TestQueueRowWithoutFieldsOmitsListsButKeepsScoreZero(t *testing.T) {
	_, raw := fieldsOf(t, "sonarr", `{"records":[{"id":1,"seriesId":5,"series":{"title":"Show"},"episode":{"seasonNumber":1,"episodeNumber":2,"title":"Ep"},"languages":[],"customFormats":[],"title":"Show.S01E02","size":10,"sizeleft":5,"status":"downloading","downloadId":"d"}]}`)
	for _, k := range []string{"languages", "formats"} {
		if _, ok := raw[k]; ok {
			t.Errorf("%s present: %s", k, raw[k])
		}
	}
	for _, k := range []string{"protocol", "indexer", "client", "outputPath", "added", "canChangeCategory"} {
		if _, ok := raw[k]; ok {
			t.Errorf("%s present: %s", k, raw[k])
		}
	}
	if string(raw["score"]) != "0" {
		t.Errorf("score = %s, want 0", raw["score"])
	}
}

func TestQueueSabOnlyRowHasNoneOfTheNewFieldsExceptScore(t *testing.T) {
	e := newEnv(t)
	sab := newUpstream(t, jsonHandler(`{"queue":{"slots":[{"nzo_id":"a","filename":"Only","cat":"*","mb":"10.0","mbleft":"5.0","status":"Downloading"}]}}`))
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
	rec := e.do(http.MethodGet, "/api/activity/queue", "")
	e.want(rec, http.StatusOK)
	var raw struct {
		Items []map[string]json.RawMessage `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil || len(raw.Items) != 1 {
		t.Fatalf("body = %s (%v)", rec.Body.String(), err)
	}
	row := raw.Items[0]
	for _, k := range []string{"episodeTitles", "languages", "formats", "protocol", "indexer", "client", "outputPath", "added", "canChangeCategory"} {
		if _, ok := row[k]; ok {
			t.Errorf("%s present on a SAB-only row: %s", k, row[k])
		}
	}
	if string(row["score"]) != "0" {
		t.Errorf("score = %s, want 0", row["score"])
	}
}

func TestOpenAPIQueueItemSchemaKnowsTheActivityFields(t *testing.T) {
	raw, err := os.ReadFile("openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Components struct {
			Schemas map[string]struct {
				Properties map[string]struct {
					Type  string `json:"type"`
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
	props := doc.Components.Schemas["QueueItem"].Properties
	for name, typ := range map[string]string{
		"episodeTitles": "array", "languages": "array", "formats": "array", "score": "integer",
		"protocol": "string", "indexer": "string", "client": "string", "outputPath": "string",
		"added": "string", "canChangeCategory": "boolean",
	} {
		p, ok := props[name]
		if !ok || p.Type != typ {
			t.Errorf("QueueItem.%s = %+v (present %v), want type %s", name, p, ok, typ)
		}
		if typ == "array" && p.Items.Type != "string" {
			t.Errorf("QueueItem.%s items = %q, want string", name, p.Items.Type)
		}
	}
}

func TestQueueRowOfSeveralEpisodesHasNoEpisodeID(t *testing.T) {
	second := strings.NewReplacer(`"id":5`, `"id":6`, `"episodeId":962`, `"episodeId":963`, `"episodeNumber":7`, `"episodeNumber":8`).Replace(simpsonsRecord)
	it, raw := fieldsOf(t, "sonarr", `{"records":[`+simpsonsRecord+`,`+second+`]}`)
	if _, ok := raw["episodeId"]; ok || it.EpisodeID != 0 {
		t.Errorf("episodeId = %d, want none for two episodes", it.EpisodeID)
	}
}
