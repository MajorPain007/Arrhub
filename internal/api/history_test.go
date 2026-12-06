package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

type historyItem struct {
	Key       string `json:"key"`
	Instance  string `json:"instance"`
	Type      string `json:"type"`
	Event     string `json:"event"`
	Title     string `json:"title"`
	Release   string `json:"release"`
	Episode   string `json:"episode"`
	Quality   string `json:"quality"`
	Time      string `json:"time"`
	SeriesID  int    `json:"seriesId"`
	EpisodeID int    `json:"episodeId"`
	MovieID   int    `json:"movieId"`
	HistoryID int    `json:"historyId"`
	NzoID     string `json:"nzoId"`
	Category  string `json:"category"`
	Message   string `json:"message"`
}

type historyReply struct {
	Items     []historyItem `json:"items"`
	Page      int           `json:"page"`
	PageSize  int           `json:"pageSize"`
	Total     int           `json:"total"`
	Truncated bool          `json:"truncated"`
	Errors    []queueError  `json:"errors"`
}

func historyBase(day, hh, mm int) string {
	return time.Date(2026, 11, day, hh, mm, 0, 0, time.UTC).Format(time.RFC3339)
}

func historySonarrRec(id int, event, date, source string, ep int) string {
	return fmt.Sprintf(`{"id":%d,"eventType":%q,"date":%q,"sourceTitle":%q,"quality":{"quality":{"name":"WEBDL-1080p"}},"seriesId":5,"series":{"title":"Show"},"episode":{"seasonNumber":1,"episodeNumber":%d},"downloadId":"x","data":{"message":""}}`, id, event, date, source, ep)
}

func historyRadarrRec(id int, event, date, source string) string {
	return fmt.Sprintf(`{"id":%d,"eventType":%q,"date":%q,"sourceTitle":%q,"quality":{"quality":{"name":"WEBDL-2160p"}},"movieId":8,"movie":{"title":"Film"},"downloadId":"y","data":{"message":""}}`, id, event, date, source)
}

func historyArrBody(total int, recs ...string) string {
	return fmt.Sprintf(`{"page":1,"pageSize":500,"totalRecords":%d,"records":[%s]}`, total, strings.Join(recs, ","))
}

func historySabSlot(nzo, name, status string, completed int64, fail string) string {
	return fmt.Sprintf(`{"nzo_id":%q,"name":%q,"status":%q,"completed":%d,"category":"tv","bytes":1048576,"fail_message":%q}`, nzo, name, status, completed, fail)
}

func historySabBody(total int, slots ...string) string {
	return fmt.Sprintf(`{"history":{"noofslots":%d,"slots":[%s]}}`, total, strings.Join(slots, ","))
}

func historyUnix(day, hh, mm int) int64 {
	return time.Date(2026, 11, day, hh, mm, 0, 0, time.UTC).Unix()
}

type historySetup struct {
	e                              *env
	tv, anime, movies, sab, prowlr *upstream
}

func newHistorySetup(t *testing.T) historySetup {
	t.Helper()
	s := historySetup{e: newEnv(t)}
	s.tv = newUpstream(t, jsonHandler(historyArrBody(2,
		historySonarrRec(101, "grabbed", historyBase(20, 10, 0), "Show.S01E02.1080p-GRP", 2),
		historySonarrRec(102, "downloadFolderImported", historyBase(20, 12, 0), "Show.S01E02.1080p-GRP", 2))))
	s.anime = newUpstream(t, jsonHandler(historyArrBody(1,
		historySonarrRec(201, "downloadFailed", historyBase(20, 11, 0), "Anime.S02E01.1080p-GRP", 1))))
	s.movies = newUpstream(t, jsonHandler(historyArrBody(1,
		historyRadarrRec(301, "movieFileDeleted", historyBase(20, 9, 0), "Film.2024.2160p-GRP"))))
	s.sab = newUpstream(t, jsonHandler(historySabBody(1,
		historySabSlot("SABnzbd_nzo_1", "Show.S01E02", "Completed", historyUnix(20, 13, 0), ""))))
	s.prowlr = newUpstream(t, jsonHandler(`[]`))
	addInstance(t, s.e, "tv", "sonarr", "TV", s.tv.URL, sonarrKey)
	addInstance(t, s.e, "anime", "sonarr", "Anime", s.anime.URL, sonarrKey)
	addInstance(t, s.e, "movies", "radarr", "Movies", s.movies.URL, radarrKey)
	addInstance(t, s.e, "sab", "sabnzbd", "SABnzbd", s.sab.URL, sabKey)
	addInstance(t, s.e, "idx", "prowlarr", "Prowlarr", s.prowlr.URL, prowlarrKey)
	return s
}

func getHistory(t *testing.T, e *env, query string) historyReply {
	t.Helper()
	target := "/api/activity/history"
	if query != "" {
		target += "?" + query
	}
	rec := e.do(http.MethodGet, target, "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var out historyReply
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	return out
}

func historyTitles(items []historyItem) []string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.Instance + "/" + it.Event
	}
	return out
}

func historyFind(t *testing.T, r historyReply, instance, event string) historyItem {
	t.Helper()
	for _, it := range r.Items {
		if it.Instance == instance && it.Event == event {
			return it
		}
	}
	t.Fatalf("no item %s/%s in %v", instance, event, historyTitles(r.Items))
	return historyItem{}
}

func TestHistoryMergesAllSourcesNewestFirst(t *testing.T) {
	s := newHistorySetup(t)
	r := getHistory(t, s.e, "")
	want := []string{"sab/completed", "tv/imported", "anime/failed", "tv/grabbed", "movies/deleted"}
	got := historyTitles(r.Items)
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("order = %v, want %v", got, want)
	}
	if r.Total != 5 || r.Page != 1 || r.PageSize != 50 || r.Truncated || len(r.Errors) != 0 {
		t.Errorf("total/page/pageSize/truncated/errors = %d/%d/%d/%v/%+v", r.Total, r.Page, r.PageSize, r.Truncated, r.Errors)
	}
	keys := map[string]bool{}
	for _, it := range r.Items {
		if it.Key == "" || keys[it.Key] {
			t.Errorf("key %q is empty or not unique", it.Key)
		}
		keys[it.Key] = true
	}
}

func TestHistoryMapsEventsAndCopiesFields(t *testing.T) {
	s := newHistorySetup(t)
	r := getHistory(t, s.e, "")

	g := historyFind(t, r, "tv", "grabbed")
	if g.Type != "sonarr" || g.Title != "Show" || g.Release != "Show.S01E02.1080p-GRP" || g.Episode != "S01E02" || g.Quality != "WEBDL-1080p" {
		t.Errorf("grabbed = %+v", g)
	}
	if g.SeriesID != 5 || g.HistoryID != 101 || g.Time != "2026-11-20T10:00:00Z" {
		t.Errorf("grabbed ids/time = %d/%d/%q", g.SeriesID, g.HistoryID, g.Time)
	}

	f := historyFind(t, r, "anime", "failed")
	if f.HistoryID != 201 || f.Episode != "S01E01" || f.Time != "2026-11-20T11:00:00Z" {
		t.Errorf("failed = %+v", f)
	}

	d := historyFind(t, r, "movies", "deleted")
	if d.Type != "radarr" || d.Title != "Film" || d.MovieID != 8 || d.Episode != "" || d.Quality != "WEBDL-2160p" || d.HistoryID != 301 {
		t.Errorf("deleted = %+v", d)
	}

	c := historyFind(t, r, "sab", "completed")
	if c.Type != "sabnzbd" || c.Title != "Show.S01E02" || c.NzoID != "SABnzbd_nzo_1" || c.Category != "tv" || c.Time != "2026-11-20T13:00:00Z" {
		t.Errorf("completed = %+v", c)
	}
}

func TestHistoryEventMappingTable(t *testing.T) {
	e := newEnv(t)
	types := map[string]string{
		"grabbed":                "grabbed",
		"downloadFolderImported": "imported",
		"seriesFolderImported":   "imported",
		"downloadFailed":         "failed",
		"episodeFileDeleted":     "deleted",
		"episodeFileRenamed":     "renamed",
		"downloadIgnored":        "ignored",
	}
	var recs []string
	want := map[int]string{}
	id := 1
	for in, out := range types {
		recs = append(recs, historySonarrRec(id, in, historyBase(20, 10, id), "Show.S01E01", 1))
		want[id] = out
		id++
	}
	sonarr := newUpstream(t, jsonHandler(historyArrBody(len(recs), recs...)))
	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)

	radarrTypes := map[string]string{
		"movieFolderImported": "imported",
		"movieFileDeleted":    "deleted",
		"movieFileRenamed":    "renamed",
		"grabbed":             "grabbed",
	}
	var rrecs []string
	rwant := map[int]string{}
	rid := 100
	for in, out := range radarrTypes {
		rrecs = append(rrecs, historyRadarrRec(rid, in, historyBase(20, 8, rid-100), "Film"))
		rwant[rid] = out
		rid++
	}
	radarr := newUpstream(t, jsonHandler(historyArrBody(len(rrecs), rrecs...)))
	addInstance(t, e, "movies", "radarr", "Movies", radarr.URL, radarrKey)

	sab := newUpstream(t, jsonHandler(historySabBody(3,
		historySabSlot("n1", "A", "Completed", historyUnix(20, 7, 0), ""),
		historySabSlot("n2", "B", "Failed", historyUnix(20, 7, 1), "Unpacking failed"),
		historySabSlot("n3", "C", "Extracting", historyUnix(20, 7, 2), ""))))
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)

	r := getHistory(t, e, "")
	if len(r.Items) != len(recs)+len(rrecs)+3 {
		t.Fatalf("items = %d: %v", len(r.Items), historyTitles(r.Items))
	}
	for _, it := range r.Items {
		switch it.Instance {
		case "tv":
			if want[it.HistoryID] != it.Event {
				t.Errorf("sonarr record %d event = %q, want %q", it.HistoryID, it.Event, want[it.HistoryID])
			}
		case "movies":
			if rwant[it.HistoryID] != it.Event {
				t.Errorf("radarr record %d event = %q, want %q", it.HistoryID, it.Event, rwant[it.HistoryID])
			}
		case "sab":
			exp := map[string]string{"n1": "completed", "n2": "failed", "n3": "other"}[it.NzoID]
			if it.Event != exp {
				t.Errorf("sab %s event = %q, want %q", it.NzoID, it.Event, exp)
			}
			if it.NzoID == "n2" && it.Message != "Unpacking failed" {
				t.Errorf("sab failed message = %q", it.Message)
			}
		}
	}
}

func TestHistoryArrMessageComesFromData(t *testing.T) {
	e := newEnv(t)
	rec := `{"id":1,"eventType":"downloadFailed","date":"2026-11-20T10:00:00Z","sourceTitle":"Show.S01E01","quality":{"quality":{"name":"HDTV-720p"}},"seriesId":5,"series":{"title":"Show"},"episode":{"seasonNumber":1,"episodeNumber":1},"data":{"message":"Disk full"}}`
	sonarr := newUpstream(t, jsonHandler(historyArrBody(1, rec)))
	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)
	r := getHistory(t, e, "")
	if len(r.Items) != 1 || r.Items[0].Message != "Disk full" {
		t.Errorf("items = %+v", r.Items)
	}
}

func TestHistorySonarrCarriesTheEpisodeID(t *testing.T) {
	e := newEnv(t)
	with := `{"id":1,"eventType":"grabbed","date":"2026-11-20T10:00:00Z","sourceTitle":"Show.S01E01","quality":{"quality":{"name":"HDTV-720p"}},"seriesId":5,"episodeId":77,"series":{"title":"Show"},"episode":{"seasonNumber":1,"episodeNumber":1},"data":{}}`
	without := `{"id":2,"eventType":"grabbed","date":"2026-11-20T09:00:00Z","sourceTitle":"Show.S01E02","quality":{"quality":{"name":"HDTV-720p"}},"seriesId":5,"series":{"title":"Show"},"data":{}}`
	sonarr := newUpstream(t, jsonHandler(historyArrBody(2, with, without)))
	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)
	r := getHistory(t, e, "")
	if len(r.Items) != 2 || r.Items[0].EpisodeID != 77 || r.Items[1].EpisodeID != 0 {
		t.Errorf("items = %+v", r.Items)
	}
	if body := strings.Count(e.do(http.MethodGet, "/api/activity/history", "").Body.String(), `"episodeId"`); body != 1 {
		t.Errorf("episodeId appears %d times in the JSON, want once (omitted when unknown)", body)
	}
}

func historyBigSetup(t *testing.T, n int) *env {
	t.Helper()
	e := newEnv(t)
	recs := make([]string, n)
	base := time.Date(2026, 11, 20, 12, 0, 0, 0, time.UTC)
	for i := 0; i < n; i++ {
		recs[i] = historySonarrRec(i+1, "grabbed", base.Add(-time.Duration(i)*time.Minute).Format(time.RFC3339), fmt.Sprintf("Show.S01E%02d", i%99+1), i%99+1)
	}
	sonarr := newUpstream(t, jsonHandler(historyArrBody(n, recs...)))
	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)
	return e
}

func TestHistoryPagesHaveFiftyEntries(t *testing.T) {
	e := historyBigSetup(t, 120)
	p1 := getHistory(t, e, "")
	if len(p1.Items) != 50 || p1.Page != 1 || p1.PageSize != 50 || p1.Total != 120 {
		t.Fatalf("page 1 = %d items, page %d, size %d, total %d", len(p1.Items), p1.Page, p1.PageSize, p1.Total)
	}
	if p1.Items[0].HistoryID != 1 {
		t.Errorf("first item id = %d, want 1 (newest)", p1.Items[0].HistoryID)
	}
	p2 := getHistory(t, e, "page=2")
	if len(p2.Items) != 50 || p2.Page != 2 || p2.Items[0].HistoryID != 51 {
		t.Errorf("page 2 = %d items, page %d, first id %d", len(p2.Items), p2.Page, p2.Items[0].HistoryID)
	}
	p3 := getHistory(t, e, "page=3")
	if len(p3.Items) != 20 || p3.Page != 3 || p3.Total != 120 || p3.Items[0].HistoryID != 101 {
		t.Errorf("page 3 = %d items, page %d, total %d, first id %d", len(p3.Items), p3.Page, p3.Total, p3.Items[0].HistoryID)
	}
	p4 := getHistory(t, e, "page=4")
	if p4.Page != 4 || p4.Total != 120 {
		t.Errorf("page 4 page/total = %d/%d", p4.Page, p4.Total)
	}
	rec := e.do(http.MethodGet, "/api/activity/history?page=4", "")
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	if got := strings.TrimSpace(string(raw["items"])); got != "[]" {
		t.Errorf("page 4 items = %q, want []", got)
	}
}

func TestHistoryFilterByInstance(t *testing.T) {
	s := newHistorySetup(t)
	r := getHistory(t, s.e, "instance=tv")
	if len(r.Items) != 2 || r.Total != 2 {
		t.Fatalf("items = %v, total %d", historyTitles(r.Items), r.Total)
	}
	for _, it := range r.Items {
		if it.Instance != "tv" {
			t.Errorf("item from %q", it.Instance)
		}
	}
	r = getHistory(t, s.e, "instance=sab")
	if len(r.Items) != 1 || r.Items[0].Event != "completed" {
		t.Errorf("sab items = %v", historyTitles(r.Items))
	}
}

func TestHistoryFilterByType(t *testing.T) {
	s := newHistorySetup(t)
	r := getHistory(t, s.e, "type=failed")
	if len(r.Items) != 1 || r.Total != 1 || r.Items[0].Instance != "anime" {
		t.Errorf("failed = %v, total %d", historyTitles(r.Items), r.Total)
	}
	r = getHistory(t, s.e, "type=completed")
	if len(r.Items) != 1 || r.Items[0].Instance != "sab" {
		t.Errorf("completed = %v", historyTitles(r.Items))
	}
	r = getHistory(t, s.e, "type=renamed")
	if len(r.Items) != 0 || r.Total != 0 {
		t.Errorf("renamed = %v, total %d", historyTitles(r.Items), r.Total)
	}
}

func TestHistoryFilterCombinesInstanceAndType(t *testing.T) {
	s := newHistorySetup(t)
	r := getHistory(t, s.e, "instance=tv&type=imported")
	if len(r.Items) != 1 || r.Items[0].HistoryID != 102 || r.Total != 1 {
		t.Errorf("items = %+v, total %d", r.Items, r.Total)
	}
	r = getHistory(t, s.e, "instance=tv&type=failed")
	if len(r.Items) != 0 {
		t.Errorf("items = %v, want none", historyTitles(r.Items))
	}
}

func TestHistoryTotalCountsAfterFilter(t *testing.T) {
	e := historyBigSetup(t, 120)
	r := getHistory(t, e, "type=grabbed&page=3")
	if r.Total != 120 || len(r.Items) != 20 {
		t.Errorf("total/items = %d/%d", r.Total, len(r.Items))
	}
	r = getHistory(t, e, "type=failed")
	if r.Total != 0 || len(r.Items) != 0 {
		t.Errorf("total/items = %d/%d", r.Total, len(r.Items))
	}
}

func TestHistoryOfflineInstanceIsReportedAndOthersRemain(t *testing.T) {
	s := newHistorySetup(t)
	addInstance(t, s.e, "dead", "sonarr", "Dead Sonarr", closedURL(t), sonarrKey)
	denied := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusInternalServerError) })
	addInstance(t, s.e, "broken", "radarr", "Broken Radarr", denied.URL, radarrKey)
	r := getHistory(t, s.e, "")
	if len(r.Items) != 5 || r.Total != 5 {
		t.Errorf("items = %d, total %d, want 5 from the reachable instances", len(r.Items), r.Total)
	}
	if len(r.Errors) != 2 {
		t.Fatalf("errors = %+v, want two", r.Errors)
	}
	byInst := map[string]string{}
	for _, er := range r.Errors {
		byInst[er.Instance] = er.Error
	}
	if !strings.HasPrefix(byInst["dead"], "Dead Sonarr") || !strings.HasPrefix(byInst["broken"], "Broken Radarr") {
		t.Errorf("errors = %+v", r.Errors)
	}
}

func TestHistoryWithoutSourcesHasEmptyArraysNotNull(t *testing.T) {
	for name, setup := range map[string]func(t *testing.T, e *env){
		"no instances": func(*testing.T, *env) {},
		"empty sources": func(t *testing.T, e *env) {
			tv := newUpstream(t, jsonHandler(historyArrBody(0)))
			sab := newUpstream(t, jsonHandler(historySabBody(0)))
			addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
			addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
		},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			setup(t, e)
			rec := e.do(http.MethodGet, "/api/activity/history", "")
			e.want(rec, http.StatusOK)
			var raw map[string]json.RawMessage
			if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
				t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
			}
			for _, k := range []string{"items", "errors"} {
				if got := strings.TrimSpace(string(raw[k])); got != "[]" {
					t.Errorf("%s = %q, want []", k, got)
				}
			}
			if got := strings.TrimSpace(string(raw["total"])); got != "0" {
				t.Errorf("total = %q, want 0", got)
			}
		})
	}
}

func TestHistoryAcceptsTheFirstAndTheLastPageNumber(t *testing.T) {
	s := newHistorySetup(t)
	for _, page := range []int{1, 500} {
		if got := getHistory(t, s.e, fmt.Sprintf("page=%d", page)); got.Page != page {
			t.Errorf("page=%d answered page %d", page, got.Page)
		}
	}
}

func TestHistoryRejectsInvalidParameters(t *testing.T) {
	s := newHistorySetup(t)
	for _, q := range []string{
		"page=abc",
		"page=0",
		"page=-1",
		"page=1.5",
		"page=501",
		"page=184467440737095518",
		"type=bogus",
		"instance=nope",
	} {
		t.Run(q, func(t *testing.T) {
			rec := s.e.do(http.MethodGet, "/api/activity/history?"+q, "")
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400 (body %q)", rec.Code, rec.Body.String())
			}
			var out struct {
				Error string `json:"error"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || out.Error == "" {
				t.Errorf("body is not a JSON error: %q", rec.Body.String())
			}
		})
	}
}

func TestHistoryIgnoresProwlarrAndSeerr(t *testing.T) {
	s := newHistorySetup(t)
	seerr := newUpstream(t, jsonHandler(`{}`))
	addInstance(t, s.e, "req", "seerr", "Seerr", seerr.URL, seerrKey)
	getHistory(t, s.e, "")
	if n := len(s.prowlr.reqs); n != 0 {
		t.Errorf("prowlarr received %d requests, want 0", n)
	}
	if n := len(seerr.reqs); n != 0 {
		t.Errorf("seerr received %d requests, want 0", n)
	}
}

func TestHistoryAsksAppsWithTheDocumentedRequests(t *testing.T) {
	s := newHistorySetup(t)
	getHistory(t, s.e, "")

	son := s.tv.last(t)
	if son.method != http.MethodGet || son.path != "/api/v3/history" {
		t.Errorf("sonarr request = %s %s", son.method, son.path)
	}
	for k, v := range map[string]string{"page": "1", "pageSize": "50", "sortKey": "date", "sortDirection": "descending", "includeSeries": "true", "includeEpisode": "true"} {
		if got := son.query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("sonarr query %s = %v, want %s", k, got, v)
		}
	}
	if son.header.Get("X-Api-Key") != sonarrKey {
		t.Errorf("sonarr X-Api-Key is not the configured key")
	}

	rad := s.movies.last(t)
	if rad.method != http.MethodGet || rad.path != "/api/v3/history" {
		t.Errorf("radarr request = %s %s", rad.method, rad.path)
	}
	for k, v := range map[string]string{"page": "1", "pageSize": "50", "sortKey": "date", "sortDirection": "descending", "includeMovie": "true"} {
		if got := rad.query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("radarr query %s = %v, want %s", k, got, v)
		}
	}
	if rad.header.Get("X-Api-Key") != radarrKey {
		t.Errorf("radarr X-Api-Key is not the configured key")
	}

	sab := s.sab.last(t)
	if sab.method != http.MethodGet || sab.path != "/api" {
		t.Errorf("sab request = %s %s", sab.method, sab.path)
	}
	for k, v := range map[string]string{"mode": "history", "output": "json", "limit": "50", "apikey": sabKey} {
		if got := sab.query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("sab query %s has the wrong value", k)
		}
	}
}

func TestHistoryTruncatedWhenASourceReportsMoreThanFetched(t *testing.T) {
	cases := map[string]func(t *testing.T, e *env){
		"arr": func(t *testing.T, e *env) {
			tv := newUpstream(t, jsonHandler(historyArrBody(900, historySonarrRec(1, "grabbed", historyBase(20, 10, 0), "S", 1))))
			addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
		},
		"sab": func(t *testing.T, e *env) {
			sab := newUpstream(t, jsonHandler(historySabBody(777, historySabSlot("n", "A", "Completed", historyUnix(20, 7, 0), ""))))
			addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
		},
	}
	for name, setup := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			setup(t, e)
			if r := getHistory(t, e, ""); !r.Truncated {
				t.Errorf("truncated = false, want true (%+v)", r)
			}
		})
	}
}

func TestHistoryNotTruncatedWhenEverythingWasFetched(t *testing.T) {
	s := newHistorySetup(t)
	if r := getHistory(t, s.e, ""); r.Truncated {
		t.Errorf("truncated = true, want false")
	}
}

func TestHistoryTitleFallsBackToTheSourceTitleWithoutSeriesOrMovie(t *testing.T) {
	e := newEnv(t)
	rec := `{"id":1,"eventType":"grabbed","date":"2026-11-20T10:00:00Z","sourceTitle":"Unknown.Release-GRP","quality":{"quality":{"name":"HDTV-720p"}},"data":{"message":""}}`
	sonarr := newUpstream(t, jsonHandler(historyArrBody(1, rec)))
	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)
	r := getHistory(t, e, "")
	if len(r.Items) != 1 || r.Items[0].Title != "Unknown.Release-GRP" || r.Items[0].Release != "Unknown.Release-GRP" {
		t.Errorf("items = %+v, want title = release = source title", r.Items)
	}
}
