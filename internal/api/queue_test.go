package api_test

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

type queueSab struct {
	Instance string `json:"instance"`
	NzoID    string `json:"nzoId"`
	Category string `json:"category"`
	Priority string `json:"priority"`
	Status   string `json:"status"`
}

type queueItem struct {
	Key        string    `json:"key"`
	Instance   string    `json:"instance"`
	Type       string    `json:"type"`
	Title      string    `json:"title"`
	Release    string    `json:"release"`
	Episodes   []string  `json:"episodes"`
	EpTitles   []string  `json:"episodeTitles"`
	QueueIDs   []int     `json:"queueIds"`
	SeriesID   int       `json:"seriesId"`
	MovieID    int       `json:"movieId"`
	DownloadID string    `json:"downloadId"`
	Quality    string    `json:"quality"`
	Size       int64     `json:"size"`
	Left       int64     `json:"left"`
	Progress   float64   `json:"progress"`
	TimeLeft   int64     `json:"timeLeft"`
	Status     string    `json:"status"`
	State      string    `json:"state"`
	Tracked    *string   `json:"trackedStatus"`
	Warnings   []string  `json:"warnings"`
	Sab        *queueSab `json:"sab"`
}

type queueDownloader struct {
	Instance          string `json:"instance"`
	Paused            bool   `json:"paused"`
	Speed             int64  `json:"speed"`
	SpeedLimit        int64  `json:"speedLimit"`
	SpeedLimitPercent int    `json:"speedLimitPercent"`
}

type queueError struct {
	Instance string `json:"instance"`
	Error    string `json:"error"`
}

type queueReply struct {
	Items       []queueItem       `json:"items"`
	Downloaders []queueDownloader `json:"downloaders"`
	Errors      []queueError      `json:"errors"`
}

const sonarrTVQueue = `{"page":1,"pageSize":1000,"totalRecords":1,"records":[
{"id":1,"seriesId":5,"episodeId":9,"series":{"title":"Show"},"episode":{"seasonNumber":1,"episodeNumber":2,"title":"Ep"},
"title":"Show.S01E02.1080p-GRP","quality":{"quality":{"name":"WEBDL-1080p"}},"size":1000,"sizeleft":250,"timeleft":"00:10:00",
"status":"downloading","trackedDownloadState":"downloading","statusMessages":[{"title":"x","messages":["warn text"]}],
"errorMessage":"","downloadId":"SABnzbd_nzo_abc","protocol":"usenet","downloadClient":"SABnzbd"}]}`

const sonarrAnimeQueue = `{"page":1,"pageSize":1000,"totalRecords":2,"records":[
{"id":11,"seriesId":7,"episodeId":21,"series":{"title":"Anime Show"},"episode":{"seasonNumber":2,"episodeNumber":1,"title":"A"},
"title":"Anime.Show.S02.1080p-GRP","quality":{"quality":{"name":"Bluray-1080p"}},"size":4000,"sizeleft":2000,"timeleft":"01:00:00",
"status":"downloading","trackedDownloadState":"downloading","statusMessages":[],"errorMessage":"","downloadId":"pack-id-1","protocol":"torrent","downloadClient":"qbit"},
{"id":12,"seriesId":7,"episodeId":22,"series":{"title":"Anime Show"},"episode":{"seasonNumber":2,"episodeNumber":2,"title":"B"},
"title":"Anime.Show.S02.1080p-GRP","quality":{"quality":{"name":"Bluray-1080p"}},"size":4000,"sizeleft":2000,"timeleft":"01:00:00",
"status":"downloading","trackedDownloadState":"downloading","statusMessages":[],"errorMessage":"","downloadId":"pack-id-1","protocol":"torrent","downloadClient":"qbit"}]}`

const radarrQueue = `{"page":1,"pageSize":1000,"totalRecords":1,"records":[
{"id":31,"movieId":8,"movie":{"title":"Film"},"title":"Film.2024.2160p-GRP","quality":{"quality":{"name":"WEBDL-2160p"}},
"size":2000,"sizeleft":500,"timeleft":"00:01:30","status":"downloading","trackedDownloadState":"downloading",
"statusMessages":[],"errorMessage":"disk almost full","downloadId":"SABNZBD_NZO_MOV","protocol":"usenet","downloadClient":"SABnzbd"}]}`

const sabQueue = `{"queue":{"paused":true,"kbpersec":"1024.0","speedlimit":"50","speedlimit_abs":"5242880","slots":[
{"nzo_id":"SABnzbd_nzo_abc","filename":"Show.S01E02","cat":"tv","mb":"1000.0","mbleft":"250.0","percentage":"75","timeleft":"0:10:00","status":"Downloading","priority":"Normal"},
{"nzo_id":"SABnzbd_nzo_mov","filename":"Film.2024","cat":"movies","mb":"2000.0","mbleft":"500.0","percentage":"75","timeleft":"0:01:30","status":"Downloading","priority":"High"},
{"nzo_id":"SABnzbd_nzo_orphan","filename":"Manual.Download","cat":"*","mb":"100.0","mbleft":"40.0","percentage":"60","timeleft":"0:00:20","status":"Queued","priority":"Low"}]}}`

func jsonHandler(body string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, body)
	}
}

func addInstance(t *testing.T, e *env, id, typ, name, url, key string) {
	t.Helper()
	if err := e.cfg.Add(config.Instance{ID: id, Type: typ, Name: name, URL: url, APIKey: key}); err != nil {
		t.Fatal(err)
	}
}

func getQueue(t *testing.T, e *env) queueReply {
	t.Helper()
	rec := e.do(http.MethodGet, "/api/activity/queue", "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var out queueReply
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	return out
}

func itemFor(t *testing.T, r queueReply, instance, title string) queueItem {
	t.Helper()
	for _, it := range r.Items {
		if it.Instance == instance && it.Title == title {
			return it
		}
	}
	t.Fatalf("no item with instance %q and title %q in %+v", instance, title, r.Items)
	return queueItem{}
}

type queueSetup struct {
	e                              *env
	tv, anime, movies, sab, prowlr *upstream
}

func newQueueSetup(t *testing.T) queueSetup {
	t.Helper()
	s := queueSetup{e: newEnv(t)}
	s.tv = newUpstream(t, jsonHandler(sonarrTVQueue))
	s.anime = newUpstream(t, jsonHandler(sonarrAnimeQueue))
	s.movies = newUpstream(t, jsonHandler(radarrQueue))
	s.sab = newUpstream(t, jsonHandler(sabQueue))
	s.prowlr = newUpstream(t, jsonHandler(`[]`))
	addInstance(t, s.e, "tv", "sonarr", "TV", s.tv.URL, sonarrKey)
	addInstance(t, s.e, "anime", "sonarr", "Anime", s.anime.URL, sonarrKey)
	addInstance(t, s.e, "movies", "radarr", "Movies", s.movies.URL, radarrKey)
	addInstance(t, s.e, "sab", "sabnzbd", "SABnzbd", s.sab.URL, sabKey)
	addInstance(t, s.e, "idx", "prowlarr", "Prowlarr", s.prowlr.URL, prowlarrKey)
	return s
}

func TestQueueMergesAllInstancesIntoOneListWithArrAndSabAsOneRow(t *testing.T) {
	s := newQueueSetup(t)
	r := getQueue(t, s.e)
	if len(r.Items) != 4 {
		t.Fatalf("items = %d, want 4 (tv, anime pack, movie, sab only): %+v", len(r.Items), r.Items)
	}
	if len(r.Errors) != 0 {
		t.Errorf("errors = %+v, want none", r.Errors)
	}
	keys := map[string]bool{}
	for _, it := range r.Items {
		if it.Key == "" || keys[it.Key] {
			t.Errorf("key %q is empty or not unique", it.Key)
		}
		keys[it.Key] = true
	}

	tv := itemFor(t, r, "tv", "Show")
	if tv.Type != "sonarr" || tv.Release != "Show.S01E02.1080p-GRP" || tv.SeriesID != 5 || tv.DownloadID != "SABnzbd_nzo_abc" {
		t.Errorf("tv row = %+v", tv)
	}
	if !slices.Equal(tv.Episodes, []string{"S01E02"}) || !slices.Equal(tv.QueueIDs, []int{1}) {
		t.Errorf("tv episodes/queueIds = %v/%v", tv.Episodes, tv.QueueIDs)
	}
	if tv.Quality != "WEBDL-1080p" || tv.Status != "downloading" || tv.State != "downloading" {
		t.Errorf("tv quality/status/state = %q/%q/%q", tv.Quality, tv.Status, tv.State)
	}
	if tv.Size != 1000<<20 || tv.Left != 250<<20 || tv.Progress != 75 || tv.TimeLeft != 600 {
		t.Errorf("tv size/left/progress/timeLeft = %d/%d/%v/%d, want SAB values 1000 MiB/250 MiB/75/600", tv.Size, tv.Left, tv.Progress, tv.TimeLeft)
	}
	if !slices.Equal(tv.Warnings, []string{"warn text"}) {
		t.Errorf("tv warnings = %v", tv.Warnings)
	}
	if tv.Sab == nil || tv.Sab.Instance != "sab" || tv.Sab.NzoID != "SABnzbd_nzo_abc" || tv.Sab.Category != "tv" || tv.Sab.Priority != "Normal" || tv.Sab.Status != "Downloading" {
		t.Errorf("tv sab = %+v", tv.Sab)
	}

	film := itemFor(t, r, "movies", "Film")
	if film.Type != "radarr" || film.MovieID != 8 || film.Release != "Film.2024.2160p-GRP" || film.Quality != "WEBDL-2160p" {
		t.Errorf("film row = %+v", film)
	}
	if film.Size != 2000<<20 || film.Left != 500<<20 || film.Progress != 75 || film.TimeLeft != 90 {
		t.Errorf("film size/left/progress/timeLeft = %d/%d/%v/%d, want SAB values 2000 MiB/500 MiB/75/90", film.Size, film.Left, film.Progress, film.TimeLeft)
	}
	if !slices.Equal(film.Warnings, []string{"disk almost full"}) {
		t.Errorf("film warnings = %v", film.Warnings)
	}
	if film.Sab == nil || film.Sab.Instance != "sab" || film.Sab.NzoID != "SABnzbd_nzo_mov" || film.Sab.Priority != "High" {
		t.Errorf("film sab (case-insensitive match of downloadId and nzo_id) = %+v", film.Sab)
	}

	for _, it := range r.Items {
		if it.Title == "Show.S01E02" || it.Title == "Film.2024" {
			t.Errorf("sab slot %q appears as its own row although an arr record owns it", it.Title)
		}
	}

	orphan := itemFor(t, r, "sab", "Manual.Download")
	if orphan.Type != "sabnzbd" || orphan.Release != "" || orphan.Sab == nil || orphan.Sab.NzoID != "SABnzbd_nzo_orphan" || orphan.Sab.Instance != "sab" || orphan.Sab.Category != "*" {
		t.Errorf("orphan row = %+v", orphan)
	}
	if orphan.Size != 100*1024*1024 || orphan.Left != 40*1024*1024 || orphan.Progress != 60 || orphan.TimeLeft != 20 {
		t.Errorf("orphan size/left/progress/timeLeft = %d/%d/%v/%d, want %d/%d/60/20", orphan.Size, orphan.Left, orphan.Progress, orphan.TimeLeft, 100*1024*1024, 40*1024*1024)
	}
}

func TestQueueSeasonPackBecomesOneRowWithAllEpisodes(t *testing.T) {
	s := newQueueSetup(t)
	r := getQueue(t, s.e)
	var rows []queueItem
	for _, it := range r.Items {
		if it.Instance == "anime" {
			rows = append(rows, it)
		}
	}
	if len(rows) != 1 {
		t.Fatalf("anime rows = %d, want 1: %+v", len(rows), rows)
	}
	p := rows[0]
	if p.Title != "Anime Show" || p.SeriesID != 7 || p.DownloadID != "pack-id-1" || p.Type != "sonarr" {
		t.Errorf("pack row = %+v", p)
	}
	if !slices.Equal(p.Episodes, []string{"S02E02", "S02E01"}) {
		t.Errorf("episodes = %v, want [S02E02 S02E01]", p.Episodes)
	}
	ids := slices.Clone(p.QueueIDs)
	slices.Sort(ids)
	if !slices.Equal(ids, []int{11, 12}) {
		t.Errorf("queueIds = %v, want [11 12]", ids)
	}
	if p.Sab != nil {
		t.Errorf("pack has no sab slot, sab = %+v", p.Sab)
	}
}

func TestQueueReportsDownloaders(t *testing.T) {
	s := newQueueSetup(t)
	r := getQueue(t, s.e)
	if len(r.Downloaders) != 1 {
		t.Fatalf("downloaders = %+v, want one", r.Downloaders)
	}
	d := r.Downloaders[0]
	if d.Instance != "sab" || !d.Paused || d.Speed != 1024*1024 || d.SpeedLimit != 5242880 || d.SpeedLimitPercent != 50 {
		t.Errorf("downloader = %+v, want sab/paused/1048576/5242880/50", d)
	}
}

func TestQueueDoesNotLeakAPIKeys(t *testing.T) {
	s := newQueueSetup(t)
	rec := s.e.do(http.MethodGet, "/api/activity/queue", "")
	s.e.want(rec, http.StatusOK)
	for _, k := range allKeys {
		if strings.Contains(rec.Body.String(), k) {
			t.Errorf("body contains an API key")
		}
	}
	if strings.Contains(strings.ToLower(rec.Body.String()), "apikey") {
		t.Errorf("body has an apiKey field: %s", rec.Body.String())
	}
}

func TestQueueAsksAppsWithTheDocumentedRequests(t *testing.T) {
	s := newQueueSetup(t)
	getQueue(t, s.e)

	son := s.tv.last(t)
	if son.method != http.MethodGet || son.path != "/api/v3/queue" {
		t.Errorf("sonarr request = %s %s", son.method, son.path)
	}
	for k, v := range map[string]string{"pageSize": "1000", "includeSeries": "true", "includeEpisode": "true", "includeUnknownSeriesItems": "true"} {
		if got := son.query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("sonarr query %s = %v, want %s", k, got, v)
		}
	}
	if son.header.Get("X-Api-Key") != sonarrKey {
		t.Errorf("sonarr X-Api-Key is not the configured key")
	}

	rad := s.movies.last(t)
	if rad.method != http.MethodGet || rad.path != "/api/v3/queue" {
		t.Errorf("radarr request = %s %s", rad.method, rad.path)
	}
	for k, v := range map[string]string{"pageSize": "1000", "includeMovie": "true", "includeUnknownMovieItems": "true"} {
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
	for k, v := range map[string]string{"mode": "queue", "output": "json", "apikey": sabKey} {
		if got := sab.query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("sab query %s has the wrong value", k)
		}
	}
}

func TestQueueIgnoresProwlarrAndSeerr(t *testing.T) {
	s := newQueueSetup(t)
	seerr := newUpstream(t, jsonHandler(`{}`))
	addInstance(t, s.e, "req", "seerr", "Seerr", seerr.URL, seerrKey)
	getQueue(t, s.e)
	if n := len(s.prowlr.reqs); n != 0 {
		t.Errorf("prowlarr received %d requests, want 0", n)
	}
	if n := len(seerr.reqs); n != 0 {
		t.Errorf("seerr received %d requests, want 0", n)
	}
}

func TestQueueOfflineInstanceIsReportedAndOthersRemain(t *testing.T) {
	s := newQueueSetup(t)
	addInstance(t, s.e, "dead", "sonarr", "Dead Sonarr", closedURL(t), sonarrKey)
	r := getQueue(t, s.e)
	if len(r.Items) != 4 {
		t.Errorf("items = %d, want 4 from the reachable instances", len(r.Items))
	}
	if len(r.Errors) != 1 {
		t.Fatalf("errors = %+v, want exactly one", r.Errors)
	}
	if r.Errors[0].Instance != "dead" || !strings.HasPrefix(r.Errors[0].Error, "Dead Sonarr unreachable") {
		t.Errorf("error = %+v, want instance dead and text starting with \"Dead Sonarr unreachable\"", r.Errors[0])
	}
	itemFor(t, r, "tv", "Show")
	itemFor(t, r, "sab", "Manual.Download")
}

func TestQueueOfflineSabKeepsArrRowsAndNamesTheInstance(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(sonarrTVQueue))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", closedURL(t), sabKey)
	r := getQueue(t, e)
	if len(r.Items) != 1 || r.Items[0].Title != "Show" || r.Items[0].Sab != nil {
		t.Errorf("items = %+v, want the sonarr row without sab", r.Items)
	}
	if len(r.Errors) != 1 || r.Errors[0].Instance != "sab" || !strings.HasPrefix(r.Errors[0].Error, "SABnzbd unreachable") {
		t.Errorf("errors = %+v", r.Errors)
	}
	if len(r.Downloaders) != 0 {
		t.Errorf("downloaders = %+v, want none", r.Downloaders)
	}
}

func TestQueueHTTPErrorOfAnAppIsReportedWithTheInstanceName(t *testing.T) {
	s := newQueueSetup(t)
	denied := newUpstream(t, unauthorizedHandler)
	addInstance(t, s.e, "locked", "radarr", "Locked Radarr", denied.URL, radarrKey)
	r := getQueue(t, s.e)
	if len(r.Items) != 4 {
		t.Errorf("items = %d, want 4", len(r.Items))
	}
	if len(r.Errors) != 1 || r.Errors[0].Instance != "locked" || !strings.HasPrefix(r.Errors[0].Error, "Locked Radarr") {
		t.Errorf("errors = %+v, want one entry for locked starting with the name", r.Errors)
	}
}

func TestQueueWithoutInstancesHasEmptyArraysNotNull(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, "/api/activity/queue", "")
	e.want(rec, http.StatusOK)
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	for _, k := range []string{"items", "downloaders", "errors"} {
		if got := strings.TrimSpace(string(raw[k])); got != "[]" {
			t.Errorf("%s = %q, want []", k, got)
		}
	}
}

func TestQueueEmptyQueuesGiveEmptyItems(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(`{"page":1,"pageSize":1000,"totalRecords":0,"records":[]}`))
	sab := newUpstream(t, jsonHandler(`{"queue":{"paused":false,"kbpersec":"0.00","speedlimit":"","slots":[]}}`))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
	rec := e.do(http.MethodGet, "/api/activity/queue", "")
	e.want(rec, http.StatusOK)
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"items", "errors"} {
		if got := strings.TrimSpace(string(raw[k])); got != "[]" {
			t.Errorf("%s = %q, want []", k, got)
		}
	}
}

func TestActivityEndpointsGiveUpOnAHangingInstanceAfterAShortTimeout(t *testing.T) {
	for _, path := range []string{
		"/api/activity/queue",
		"/api/calendar?" + calendarNovember,
	} {
		t.Run(path, func(t *testing.T) {
			t.Parallel()
			s := newQueueSetup(t)
			addInstance(t, s.e, "hang", "sonarr", "Hanging Sonarr", hangingURL(t), sonarrKey)
			start := time.Now()
			rec := s.e.do(http.MethodGet, path, "")
			elapsed := time.Since(start)
			s.e.want(rec, http.StatusOK)
			if elapsed > 6*time.Second {
				t.Errorf("answer took %v, want a hanging instance to cost at most the 4 s timeout", elapsed)
			}
			var out struct {
				Errors []queueError `json:"errors"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
				t.Fatal(err)
			}
			found := false
			for _, e := range out.Errors {
				found = found || e.Instance == "hang" && strings.HasPrefix(e.Error, "Hanging Sonarr unreachable")
			}
			if !found {
				t.Errorf("errors = %+v, want one for the hanging instance", out.Errors)
			}
		})
	}
}

func fetchFailureLogs(e *env) []string {
	var out []string
	for _, l := range strings.Split(e.logs.String(), "\n") {
		if strings.Contains(l, "queue fetch failed") {
			out = append(out, l)
		}
	}
	return out
}

func TestQueueLogsTheRawErrorOfAnUnreachableInstance(t *testing.T) {
	e := newEnv(t)
	addInstance(t, e, "dead", "sonarr", "Dead Sonarr", closedURL(t), sonarrKey)
	getQueue(t, e)
	lines := fetchFailureLogs(e)
	if len(lines) != 1 || !strings.Contains(lines[0], "instance=dead") || !strings.Contains(lines[0], "detail=") || !strings.Contains(lines[0], "Dead Sonarr unreachable") {
		t.Errorf("log lines = %q, want one with the instance, the message and the raw error as detail", lines)
	}
}

func TestQueueLogsAnAnswerProblemWithoutADetail(t *testing.T) {
	e := newEnv(t)
	denied := newUpstream(t, unauthorizedHandler)
	addInstance(t, e, "locked", "radarr", "Locked Radarr", denied.URL, radarrKey)
	getQueue(t, e)
	lines := fetchFailureLogs(e)
	if len(lines) != 1 || !strings.Contains(lines[0], "instance=locked") || !strings.Contains(lines[0], "Locked Radarr:") {
		t.Fatalf("log lines = %q, want one naming the instance and the problem", lines)
	}
	if strings.Contains(lines[0], "detail=") {
		t.Errorf("log line %q has a detail although the instance answered", lines[0])
	}
}

func TestQueueLogsNothingWhenAllInstancesAnswer(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(sonarrTVQueue))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	getQueue(t, e)
	if lines := fetchFailureLogs(e); len(lines) != 0 {
		t.Errorf("log lines = %q, want none", lines)
	}
}

func queueWith(t *testing.T, instType, body string) queueReply {
	t.Helper()
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(body))
	key := sonarrKey
	if instType == "radarr" {
		key = radarrKey
	}
	addInstance(t, e, "a", instType, "App", up.URL, key)
	return getQueue(t, e)
}

func TestQueueRowCarriesImportStateAndTrackedStatusAndMessages(t *testing.T) {
	r := queueWith(t, "sonarr", `{"records":[
{"id":1,"seriesId":5,"episodeId":9,"series":{"title":"Show"},"episode":{"seasonNumber":1,"episodeNumber":2,"title":"Ep"},
"title":"Show.S01E02-GRP","size":1000,"sizeleft":0,"status":"completed","trackedDownloadState":"importBlocked","trackedDownloadStatus":"warning",
"statusMessages":[{"title":"x","messages":["No files found are eligible for import"]}],"downloadId":"d1"}]}`)
	it := itemFor(t, r, "a", "Show")
	if it.State != "importBlocked" || it.Tracked == nil || *it.Tracked != "warning" {
		t.Errorf("state/trackedStatus = %q/%v, want importBlocked/warning", it.State, it.Tracked)
	}
	if !slices.Equal(it.Warnings, []string{"No files found are eligible for import"}) {
		t.Errorf("warnings = %v", it.Warnings)
	}
}

func TestQueueRowWithoutTrackedStatusOmitsTheField(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(radarrQueue))
	addInstance(t, e, "a", "radarr", "App", up.URL, radarrKey)
	rec := e.do(http.MethodGet, "/api/activity/queue", "")
	e.want(rec, http.StatusOK)
	if strings.Contains(rec.Body.String(), "trackedStatus") {
		t.Errorf("body has trackedStatus although the record has none: %s", rec.Body.String())
	}
}

func TestQueueSeasonPackGetsTheWorstTrackedStatus(t *testing.T) {
	rec := func(id int, status string) string {
		return `{"id":` + strconv.Itoa(id) + `,"seriesId":7,"series":{"title":"Pack"},"episode":{"seasonNumber":1,"episodeNumber":` + strconv.Itoa(id) + `,"title":"E"},
"title":"Pack.S01","size":10,"sizeleft":5,"status":"completed","trackedDownloadState":"importPending","trackedDownloadStatus":"` + status + `","statusMessages":[],"downloadId":"pk"}`
	}
	for _, c := range []struct {
		name     string
		statuses []string
		want     string
	}{
		{"error beats warning and ok", []string{"ok", "warning", "error", "ok"}, "error"},
		{"warning beats ok", []string{"ok", "warning", "ok"}, "warning"},
		{"error first stays error", []string{"error", "ok"}, "error"},
		{"all ok", []string{"ok", "ok"}, "ok"},
	} {
		t.Run(c.name, func(t *testing.T) {
			var recs []string
			for i, s := range c.statuses {
				recs = append(recs, rec(i+1, s))
			}
			r := queueWith(t, "sonarr", `{"records":[`+strings.Join(recs, ",")+`]}`)
			if len(r.Items) != 1 {
				t.Fatalf("items = %d, want 1", len(r.Items))
			}
			if got := r.Items[0].Tracked; got == nil || *got != c.want {
				t.Errorf("trackedStatus = %v, want %s", got, c.want)
			}
		})
	}
}

func TestQueueRecordWithoutSeriesBecomesARowTitledWithTheRelease(t *testing.T) {
	r := queueWith(t, "sonarr", `{"records":[
{"id":40,"title":"Unknown.Show.S01E01-GRP","size":10,"sizeleft":0,"status":"completed","trackedDownloadState":"importBlocked","trackedDownloadStatus":"warning",
"statusMessages":[{"title":"x","messages":["Series title mismatch"]}],"downloadId":"u1"}]}`)
	if len(r.Items) != 1 {
		t.Fatalf("items = %d, want 1: %+v", len(r.Items), r.Items)
	}
	it := r.Items[0]
	if it.Title != "Unknown.Show.S01E01-GRP" || it.Release != it.Title || it.SeriesID != 0 {
		t.Errorf("row = %+v, want title and release = release title, no series", it)
	}
	if it.State != "importBlocked" || it.Tracked == nil || *it.Tracked != "warning" {
		t.Errorf("state/trackedStatus = %q/%v", it.State, it.Tracked)
	}
}

func TestOpenAPIQueueItemSchemaKnowsTrackedStatus(t *testing.T) {
	raw, err := os.ReadFile("openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Components struct {
			Schemas map[string]struct {
				Properties map[string]struct {
					Type string `json:"type"`
				} `json:"properties"`
			} `json:"schemas"`
		} `json:"components"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	p, ok := doc.Components.Schemas["QueueItem"].Properties["trackedStatus"]
	if !ok || p.Type != "string" {
		t.Errorf("QueueItem.trackedStatus = %+v (present %v), want a string property", p, ok)
	}
}

func TestQueueReportsAnAnswerThatIsNotAQueue(t *testing.T) {
	r := queueWith(t, "sonarr", `"hello"`)
	if len(r.Items) != 0 || len(r.Errors) != 1 || r.Errors[0].Instance != "a" || !strings.Contains(r.Errors[0].Error, "is not a queue") {
		t.Errorf("items = %+v, errors = %+v, want one error saying the answer is not a queue", r.Items, r.Errors)
	}
}

func TestQueueRoundsProgressToOneDecimal(t *testing.T) {
	e := newEnv(t)
	sab := newUpstream(t, jsonHandler(`{"queue":{"slots":[
{"nzo_id":"a","filename":"Low","cat":"*","mb":"1000.0","mbleft":"999.4","status":"Downloading"},
{"nzo_id":"b","filename":"Third","cat":"*","mb":"3.0","mbleft":"2.0","status":"Downloading"},
{"nzo_id":"c","filename":"Done","cat":"*","mb":"10.0","mbleft":"0","status":"Downloading"},
{"nzo_id":"e","filename":"Below","cat":"*","mb":"10000.0","mbleft":"9995.5","status":"Downloading"},
{"nzo_id":"f","filename":"Above","cat":"*","mb":"10000.0","mbleft":"9994.5","status":"Downloading"},
{"nzo_id":"d","filename":"Empty","cat":"*","mb":"0","mbleft":"0","status":"Queued"}]}}`))
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
	r := getQueue(t, e)
	for title, want := range map[string]float64{"Low": 0.1, "Third": 33.3, "Done": 100, "Empty": 0, "Below": 0, "Above": 0.1} {
		if got := itemFor(t, r, "sab", title).Progress; got != want {
			t.Errorf("%s progress = %v, want %v", title, got, want)
		}
	}
}

func TestQueueRowsOfSabOnlyDownloadsHaveAnEmptyWarningsListNotNull(t *testing.T) {
	e := newEnv(t)
	sab := newUpstream(t, jsonHandler(`{"queue":{"slots":[{"nzo_id":"a","filename":"Only","cat":"*","mb":"10.0","mbleft":"5.0","status":"Downloading"}]}}`))
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
	rec := e.do(http.MethodGet, "/api/activity/queue", "")
	e.want(rec, http.StatusOK)
	if body := rec.Body.String(); !strings.Contains(body, `"warnings":[]`) || strings.Contains(body, `"warnings":null`) {
		t.Errorf("body = %s, want warnings as an empty list", body)
	}
}
