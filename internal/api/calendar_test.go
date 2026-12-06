package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

type calendarItem struct {
	Key          string `json:"key"`
	Instance     string `json:"instance"`
	Type         string `json:"type"`
	Kind         string `json:"kind"`
	Title        string `json:"title"`
	Episode      string `json:"episode"`
	EpisodeTitle string `json:"episodeTitle"`
	Date         string `json:"date"`
	Status       string `json:"status"`
	SeriesID     int    `json:"seriesId"`
	MovieID      int    `json:"movieId"`
	ID           int    `json:"id"`
	Runtime      int    `json:"runtime"`
	Finale       string `json:"finale"`
	Special      bool   `json:"special"`
	CutoffUnmet  bool   `json:"cutoffUnmet"`
}

type calendarReply struct {
	Items  []calendarItem `json:"items"`
	Errors []queueError   `json:"errors"`
}

const calendarNovember = "start=2026-11-01&end=2026-11-30"

func calendarEpisode(id, seriesID, season, episode int, title, series, date string, hasFile, monitored bool) string {
	return fmt.Sprintf(`{"id":%d,"seriesId":%d,"seasonNumber":%d,"episodeNumber":%d,"title":%q,"airDateUtc":%q,"hasFile":%v,"monitored":%v,"series":{"title":%q}}`,
		id, seriesID, season, episode, title, date, hasFile, monitored, series)
}

func calendarMovie(id int, title, cinema, digital, physical string, hasFile, monitored bool) string {
	var dates []string
	for k, v := range map[string]string{"inCinemas": cinema, "digitalRelease": digital, "physicalRelease": physical} {
		if v != "" {
			dates = append(dates, fmt.Sprintf(`%q:%q`, k, v))
		}
	}
	slices.Sort(dates)
	extra := ""
	if len(dates) > 0 {
		extra = "," + strings.Join(dates, ",")
	}
	return fmt.Sprintf(`{"id":%d,"title":%q,"hasFile":%v,"monitored":%v%s}`, id, title, hasFile, monitored, extra)
}

func calendarArray(items ...string) string {
	return "[" + strings.Join(items, ",") + "]"
}

func getCalendar(t *testing.T, e *env, query string) calendarReply {
	t.Helper()
	rec := e.do(http.MethodGet, "/api/calendar?"+query, "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var out calendarReply
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	return out
}

func calendarLabels(items []calendarItem) []string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.Instance + "/" + it.Title + "/" + it.Episode + "/" + it.Kind + "/" + it.Date
	}
	return out
}

func calendarFind(t *testing.T, r calendarReply, instance string, id int, kind string) calendarItem {
	t.Helper()
	for _, it := range r.Items {
		if it.Instance == instance && it.ID == id && (kind == "" || it.Kind == kind) {
			return it
		}
	}
	t.Fatalf("no item %s/%d/%s in %v", instance, id, kind, calendarLabels(r.Items))
	return calendarItem{}
}

type calendarSetup struct {
	e                              *env
	tv, anime, movies, sab, prowlr *upstream
}

func newCalendarSetup(t *testing.T) calendarSetup {
	t.Helper()
	s := calendarSetup{e: newEnv(t)}
	s.tv = newUpstream(t, jsonHandler(calendarArray(
		calendarEpisode(1, 5, 1, 2, "Ep Two", "Zeta", "2026-11-20T01:00:00Z", false, true),
		calendarEpisode(2, 5, 1, 1, "Ep One", "Zeta", "2026-11-13T01:00:00Z", true, true))))
	s.anime = newUpstream(t, jsonHandler(calendarArray(
		calendarEpisode(11, 7, 2, 4, "Cour", "Alpha", "2026-11-20T01:00:00Z", false, true))))
	s.movies = newUpstream(t, jsonHandler(calendarArray(
		calendarMovie(8, "Film", "", "2026-11-25T00:00:00Z", "", false, true))))
	s.sab = newUpstream(t, jsonHandler(`{"queue":{"slots":[]}}`))
	s.prowlr = newUpstream(t, jsonHandler(`[]`))
	addInstance(t, s.e, "tv", "sonarr", "TV", s.tv.URL, sonarrKey)
	addInstance(t, s.e, "anime", "sonarr", "Anime", s.anime.URL, sonarrKey)
	addInstance(t, s.e, "movies", "radarr", "Movies", s.movies.URL, radarrKey)
	addInstance(t, s.e, "sab", "sabnzbd", "SABnzbd", s.sab.URL, sabKey)
	addInstance(t, s.e, "idx", "prowlarr", "Prowlarr", s.prowlr.URL, prowlarrKey)
	return s
}

func TestCalendarMergesInstancesSortedByDateTitleKey(t *testing.T) {
	s := newCalendarSetup(t)
	r := getCalendar(t, s.e, calendarNovember)
	want := []string{"tv/2", "anime/11", "tv/1", "movies/8"}
	var got []string
	for _, it := range r.Items {
		got = append(got, fmt.Sprintf("%s/%d", it.Instance, it.ID))
	}
	if strings.Join(got, ",") != "tv/2,anime/11,tv/1,movies/8" {
		t.Fatalf("order = %v, want %v (labels %v)", got, want, calendarLabels(r.Items))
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
}

func TestCalendarSortsByTitleThenKeyWhenDatesAreEqual(t *testing.T) {
	e := newEnv(t)
	same := "2026-11-20T01:00:00Z"
	a := newUpstream(t, jsonHandler(calendarArray(
		calendarEpisode(30, 1, 1, 2, "B", "Same", same, false, true),
		calendarEpisode(31, 1, 1, 1, "A", "Same", same, false, true),
		calendarEpisode(32, 2, 1, 1, "C", "Before", same, false, true))))
	addInstance(t, e, "tv", "sonarr", "TV", a.URL, sonarrKey)
	r := getCalendar(t, e, calendarNovember)
	if len(r.Items) != 3 {
		t.Fatalf("items = %v", calendarLabels(r.Items))
	}
	if r.Items[0].Title != "Before" || r.Items[1].Title != "Same" || r.Items[2].Title != "Same" {
		t.Errorf("titles = %v", calendarLabels(r.Items))
	}
	if r.Items[1].Key >= r.Items[2].Key {
		t.Errorf("keys %q, %q are not ascending for equal date and title", r.Items[1].Key, r.Items[2].Key)
	}
}

func TestCalendarCopiesFields(t *testing.T) {
	s := newCalendarSetup(t)
	r := getCalendar(t, s.e, calendarNovember)

	ep := calendarFind(t, r, "tv", 1, "")
	if ep.Type != "sonarr" || ep.Kind != "episode" || ep.Title != "Zeta" || ep.Episode != "S01E02" || ep.EpisodeTitle != "Ep Two" {
		t.Errorf("episode = %+v", ep)
	}
	if ep.SeriesID != 5 || ep.MovieID != 0 || ep.ID != 1 || ep.Date != "2026-11-20T01:00:00Z" {
		t.Errorf("episode ids/date = %d/%d/%d/%q", ep.SeriesID, ep.MovieID, ep.ID, ep.Date)
	}

	an := calendarFind(t, r, "anime", 11, "")
	if an.Title != "Alpha" || an.Episode != "S02E04" || an.EpisodeTitle != "Cour" || an.SeriesID != 7 {
		t.Errorf("anime episode = %+v", an)
	}

	m := calendarFind(t, r, "movies", 8, "")
	if m.Type != "radarr" || m.Kind != "digital" || m.Title != "Film" || m.Episode != "" || m.EpisodeTitle != "" {
		t.Errorf("movie = %+v", m)
	}
	if m.MovieID != 8 || m.SeriesID != 0 || m.ID != 8 || m.Date != "2026-11-25T00:00:00Z" {
		t.Errorf("movie ids/date = %d/%d/%d/%q", m.MovieID, m.SeriesID, m.ID, m.Date)
	}
}

func TestCalendarNormalizesDateToUTC(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(calendarArray(
		calendarEpisode(1, 5, 1, 1, "E", "Show", "2026-11-20T03:00:00+02:00", false, true))))
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	r := getCalendar(t, e, calendarNovember)
	if len(r.Items) != 1 || r.Items[0].Date != "2026-11-20T01:00:00Z" {
		t.Errorf("items = %+v", r.Items)
	}
}

func TestCalendarRadarrListsOnlyDatesInsideTheRange(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(calendarArray(
		calendarMovie(8, "Film", "2026-11-10T00:00:00Z", "2026-11-25T00:00:00Z", "2026-12-20T00:00:00Z", false, true))))
	addInstance(t, e, "movies", "radarr", "Movies", up.URL, radarrKey)

	r := getCalendar(t, e, calendarNovember)
	if len(r.Items) != 2 {
		t.Fatalf("items = %v, want cinema and digital only", calendarLabels(r.Items))
	}
	c := calendarFind(t, r, "movies", 8, "cinema")
	d := calendarFind(t, r, "movies", 8, "digital")
	if c.Date != "2026-11-10T00:00:00Z" || d.Date != "2026-11-25T00:00:00Z" {
		t.Errorf("dates = %q, %q", c.Date, d.Date)
	}
	if c.Key == d.Key || c.Key == "" || d.Key == "" {
		t.Errorf("keys %q and %q must be set and differ", c.Key, d.Key)
	}
	if r.Items[0].Kind != "cinema" || r.Items[1].Kind != "digital" {
		t.Errorf("order = %v", calendarLabels(r.Items))
	}

	r = getCalendar(t, e, "start=2026-12-01&end=2026-12-31")
	if len(r.Items) != 1 || r.Items[0].Kind != "physical" || r.Items[0].Date != "2026-12-20T00:00:00Z" {
		t.Errorf("december items = %v", calendarLabels(r.Items))
	}

	r = getCalendar(t, e, "start=2026-01-01&end=2026-01-31")
	if len(r.Items) != 0 {
		t.Errorf("january items = %v, want none", calendarLabels(r.Items))
	}
}

func TestCalendarStatusValues(t *testing.T) {
	past := func(id int, hasFile, monitored bool) string {
		return calendarEpisode(id, 5, 1, id, "E", "Show", "2020-03-04T10:00:00Z", hasFile, monitored)
	}
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(calendarArray(
		past(1, true, true),
		past(2, true, false),
		past(3, false, true),
		past(4, false, false))))
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	r := getCalendar(t, e, "start=2020-03-01&end=2020-03-31")
	want := map[int]string{1: "downloaded", 2: "downloaded", 3: "missing", 4: "unmonitored"}
	if len(r.Items) != 4 {
		t.Fatalf("items = %v", calendarLabels(r.Items))
	}
	for _, it := range r.Items {
		if it.Status != want[it.ID] {
			t.Errorf("episode %d status = %q, want %q", it.ID, it.Status, want[it.ID])
		}
	}

	e2 := newEnv(t)
	future := newUpstream(t, jsonHandler(calendarArray(
		calendarEpisode(1, 5, 1, 1, "E", "Show", "2099-03-04T10:00:00Z", false, true),
		calendarEpisode(2, 5, 1, 2, "E", "Show", "2099-03-05T10:00:00Z", false, false),
		calendarEpisode(3, 5, 1, 3, "E", "Show", "2099-03-06T10:00:00Z", true, true))))
	addInstance(t, e2, "tv", "sonarr", "TV", future.URL, sonarrKey)
	r = getCalendar(t, e2, "start=2099-03-01&end=2099-03-31")
	want = map[int]string{1: "upcoming", 2: "unmonitored", 3: "downloaded"}
	if len(r.Items) != 3 {
		t.Fatalf("items = %v", calendarLabels(r.Items))
	}
	for _, it := range r.Items {
		if it.Status != want[it.ID] {
			t.Errorf("future episode %d status = %q, want %q", it.ID, it.Status, want[it.ID])
		}
	}
}

func TestCalendarRadarrStatus(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(calendarArray(
		calendarMovie(1, "Got", "2020-03-04T00:00:00Z", "", "", true, true),
		calendarMovie(2, "Lost", "2020-03-05T00:00:00Z", "", "", false, true),
		calendarMovie(3, "Ignored", "2020-03-06T00:00:00Z", "", "", false, false))))
	addInstance(t, e, "movies", "radarr", "Movies", up.URL, radarrKey)
	r := getCalendar(t, e, "start=2020-03-01&end=2020-03-31")
	for id, want := range map[int]string{1: "downloaded", 2: "missing", 3: "unmonitored"} {
		if got := calendarFind(t, r, "movies", id, "").Status; got != want {
			t.Errorf("movie %d status = %q, want %q", id, got, want)
		}
	}
}

func TestCalendarOfflineInstanceIsReportedAndOthersRemain(t *testing.T) {
	s := newCalendarSetup(t)
	addInstance(t, s.e, "dead", "sonarr", "Dead Sonarr", closedURL(t), sonarrKey)
	broken := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusInternalServerError) })
	addInstance(t, s.e, "broken", "radarr", "Broken Radarr", broken.URL, radarrKey)
	r := getCalendar(t, s.e, calendarNovember)
	if len(r.Items) != 4 {
		t.Errorf("items = %v, want 4 from the reachable instances", calendarLabels(r.Items))
	}
	if len(r.Errors) != 2 {
		t.Fatalf("errors = %+v, want two", r.Errors)
	}
	byInst := map[string]string{}
	for _, er := range r.Errors {
		byInst[er.Instance] = er.Error
	}
	if byInst["dead"] == "" || byInst["broken"] == "" {
		t.Errorf("errors = %+v", r.Errors)
	}
}

func TestCalendarEmptyResultsHaveEmptyArraysNotNull(t *testing.T) {
	for name, setup := range map[string]func(t *testing.T, e *env){
		"no instances": func(*testing.T, *env) {},
		"empty sources": func(t *testing.T, e *env) {
			tv := newUpstream(t, jsonHandler(`[]`))
			mv := newUpstream(t, jsonHandler(`[]`))
			addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
			addInstance(t, e, "movies", "radarr", "Movies", mv.URL, radarrKey)
		},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			setup(t, e)
			rec := e.do(http.MethodGet, "/api/calendar?"+calendarNovember, "")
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
		})
	}
}

func TestCalendarRejectsInvalidParameters(t *testing.T) {
	s := newCalendarSetup(t)
	for name, q := range map[string]string{
		"no parameters":       "",
		"missing start":       "end=2026-11-30",
		"missing end":         "start=2026-11-01",
		"empty start":         "start=&end=2026-11-30",
		"text":                "start=abc&end=2026-11-30",
		"month only":          "start=2026-11&end=2026-11-30",
		"compact":             "start=20261101&end=20261130",
		"with time":           "start=2026-11-01T00:00:00Z&end=2026-11-30",
		"impossible month":    "start=2026-13-01&end=2026-11-30",
		"impossible day":      "start=2026-11-01&end=2026-11-31",
		"end before start":    "start=2026-11-30&end=2026-11-01",
		"span of 101 days":    "start=2026-11-01&end=2027-02-10",
		"span of one year":    "start=2026-01-01&end=2027-01-01",
		"two start parameter": "start=2026-11-01&start=2026-11-02&end=2026-11-30&end=x",
	} {
		t.Run(name, func(t *testing.T) {
			rec := s.e.do(http.MethodGet, "/api/calendar?"+q, "")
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
	for _, u := range []*upstream{s.tv, s.anime, s.movies} {
		if n := len(u.reqs); n != 0 {
			t.Errorf("upstream received %d requests for rejected input, want 0", n)
		}
	}
}

func TestCalendarAcceptsSingleDayRange(t *testing.T) {
	s := newCalendarSetup(t)
	r := getCalendar(t, s.e, "start=2026-11-20&end=2026-11-20")
	if r.Items == nil {
		t.Errorf("items is nil")
	}
}

func TestCalendarAsksAppsWithTheDocumentedRequests(t *testing.T) {
	s := newCalendarSetup(t)
	getCalendar(t, s.e, calendarNovember)

	son := s.tv.last(t)
	if son.method != http.MethodGet || son.path != "/api/v3/calendar" {
		t.Errorf("sonarr request = %s %s", son.method, son.path)
	}
	for k, v := range map[string]string{"start": "2026-11-01T00:00:00Z", "end": "2026-11-30T23:59:59Z", "unmonitored": "true", "includeSeries": "true", "includeEpisodeFile": "true"} {
		if got := son.query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("sonarr query %s = %v, want %s", k, got, v)
		}
	}
	if son.header.Get("X-Api-Key") != sonarrKey {
		t.Errorf("sonarr X-Api-Key is not the configured key")
	}

	rad := s.movies.last(t)
	if rad.method != http.MethodGet || rad.path != "/api/v3/calendar" {
		t.Errorf("radarr request = %s %s", rad.method, rad.path)
	}
	for k, v := range map[string]string{"start": "2026-11-01T00:00:00Z", "end": "2026-11-30T23:59:59Z", "unmonitored": "true"} {
		if got := rad.query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("radarr query %s = %v, want %s", k, got, v)
		}
	}
	if got := rad.query["includeSeries"]; len(got) != 0 {
		t.Errorf("radarr query includeSeries = %v, want none", got)
	}
	if got := rad.query["includeEpisodeFile"]; len(got) != 0 {
		t.Errorf("radarr query includeEpisodeFile = %v, want none", got)
	}
	if rad.header.Get("X-Api-Key") != radarrKey {
		t.Errorf("radarr X-Api-Key is not the configured key")
	}
}

func TestCalendarAsksOnlySonarrAndRadarr(t *testing.T) {
	s := newCalendarSetup(t)
	seerr := newUpstream(t, jsonHandler(`{}`))
	addInstance(t, s.e, "req", "seerr", "Seerr", seerr.URL, seerrKey)
	getCalendar(t, s.e, calendarNovember)
	for name, u := range map[string]*upstream{"prowlarr": s.prowlr, "sabnzbd": s.sab, "seerr": seerr} {
		if n := len(u.reqs); n != 0 {
			t.Errorf("%s received %d requests, want 0", name, n)
		}
	}
}

func TestCalendarAcceptsExactlyHundredDays(t *testing.T) {
	s := newCalendarSetup(t)
	if r := getCalendar(t, s.e, "start=2026-11-01&end=2027-02-09"); r.Items == nil {
		t.Errorf("items is nil")
	}
}

func TestCalendarCinemaReleaseBeforeTheDigitalReleaseIsUpcoming(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(calendarArray(
		calendarMovie(1, "Waiting", "2020-03-04T00:00:00Z", "2099-06-01T00:00:00Z", "", false, true),
		calendarMovie(2, "Ready", "2020-03-04T00:00:00Z", "2020-03-20T00:00:00Z", "", false, true))))
	addInstance(t, e, "movies", "radarr", "Movies", up.URL, radarrKey)
	r := getCalendar(t, e, "start=2020-03-01&end=2020-03-31")
	if got := calendarFind(t, r, "movies", 1, "cinema").Status; got != "upcoming" {
		t.Errorf("cinema status of a movie with a future digital release = %q, want upcoming", got)
	}
	if got := calendarFind(t, r, "movies", 2, "cinema").Status; got != "missing" {
		t.Errorf("cinema status of a movie with a past digital release = %q, want missing", got)
	}
}

func TestCalendarFutureDigitalReleaseChangesOnlyAMissingCinemaItem(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(calendarArray(
		calendarMovie(1, "Have", "2020-03-04T00:00:00Z", "2099-06-01T00:00:00Z", "", true, true),
		calendarMovie(2, "Disc", "", "2099-06-01T00:00:00Z", "2020-03-10T00:00:00Z", false, true))))
	addInstance(t, e, "movies", "radarr", "Movies", up.URL, radarrKey)
	r := getCalendar(t, e, "start=2020-03-01&end=2020-03-31")
	if got := calendarFind(t, r, "movies", 1, "cinema").Status; got != "downloaded" {
		t.Errorf("cinema status of a movie with a file = %q, want downloaded", got)
	}
	if got := calendarFind(t, r, "movies", 2, "physical").Status; got != "missing" {
		t.Errorf("physical status before a future digital release = %q, want missing", got)
	}
}

func calendarRawEpisode(id, season int, extra string) string {
	return fmt.Sprintf(`{"id":%d,"seriesId":5,"seasonNumber":%d,"episodeNumber":%d,"title":"E","airDateUtc":"2026-11-20T01:00:00Z","hasFile":true,"monitored":true,"series":{"title":"Show"}%s}`, id, season, id, extra)
}

func calendarRawMovie(id int, extra string) string {
	return fmt.Sprintf(`{"id":%d,"title":"Film","inCinemas":"2026-11-20T00:00:00Z","hasFile":true,"monitored":true%s}`, id, extra)
}

func TestCalendarSonarrCopiesRuntimeAndFinale(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(calendarArray(
		calendarRawEpisode(1, 1, `,"runtime":24,"finaleType":"season"`),
		calendarRawEpisode(2, 1, `,"runtime":60,"finaleType":"series"`),
		calendarRawEpisode(3, 1, `,"finaleType":"midseason"`))))
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	r := getCalendar(t, e, calendarNovember)
	if it := calendarFind(t, r, "tv", 1, ""); it.Runtime != 24 || it.Finale != "season" {
		t.Errorf("episode 1 = %+v", it)
	}
	if it := calendarFind(t, r, "tv", 2, ""); it.Runtime != 60 || it.Finale != "series" {
		t.Errorf("episode 2 = %+v", it)
	}
	if it := calendarFind(t, r, "tv", 3, ""); it.Runtime != 0 || it.Finale != "midseason" {
		t.Errorf("episode 3 = %+v", it)
	}
}

func TestCalendarSonarrRuntimeOfTheSeriesWinsOverTheEpisode(t *testing.T) {
	e := newEnv(t)
	withSeries := func(id, runtime int, extra string) string {
		return strings.Replace(calendarRawEpisode(id, 1, extra), `"series":{"title":"Show"}`, fmt.Sprintf(`"series":{"title":"Show","runtime":%d}`, runtime), 1)
	}
	up := newUpstream(t, jsonHandler(calendarArray(withSeries(1, 24, `,"runtime":23`), withSeries(2, 21, `,"runtime":0`))))
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	r := getCalendar(t, e, calendarNovember)
	if it := calendarFind(t, r, "tv", 1, ""); it.Runtime != 24 {
		t.Errorf("episode 1 runtime = %d", it.Runtime)
	}
	if it := calendarFind(t, r, "tv", 2, ""); it.Runtime != 21 {
		t.Errorf("episode 2 runtime = %d", it.Runtime)
	}
}

func TestCalendarSpecialIsSeasonZero(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, jsonHandler(calendarArray(
		calendarRawEpisode(1, 0, ``),
		calendarRawEpisode(2, 1, ``))))
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	r := getCalendar(t, e, calendarNovember)
	if !calendarFind(t, r, "tv", 1, "").Special {
		t.Errorf("season 0 episode is not special")
	}
	if calendarFind(t, r, "tv", 2, "").Special {
		t.Errorf("season 1 episode is special")
	}
}

func TestCalendarCutoffUnmetFromEpisodeFileAndMovieFile(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(calendarArray(
		calendarRawEpisode(1, 1, `,"episodeFile":{"qualityCutoffNotMet":true}`),
		calendarRawEpisode(2, 1, `,"episodeFile":{"qualityCutoffNotMet":false}`),
		calendarRawEpisode(3, 1, ``))))
	mv := newUpstream(t, jsonHandler(calendarArray(
		calendarRawMovie(11, `,"movieFile":{"qualityCutoffNotMet":true}`),
		calendarRawMovie(12, `,"movieFile":{"qualityCutoffNotMet":false}`),
		calendarRawMovie(13, ``))))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", mv.URL, radarrKey)
	r := getCalendar(t, e, calendarNovember)
	for _, c := range []struct {
		inst string
		id   int
		want bool
	}{{"tv", 1, true}, {"tv", 2, false}, {"tv", 3, false}, {"movies", 11, true}, {"movies", 12, false}, {"movies", 13, false}} {
		if got := calendarFind(t, r, c.inst, c.id, "").CutoffUnmet; got != c.want {
			t.Errorf("%s/%d cutoffUnmet = %v, want %v", c.inst, c.id, got, c.want)
		}
	}
}

func TestCalendarRadarrItemsCarryNoEpisodeOnlyFields(t *testing.T) {
	e := newEnv(t)
	mv := newUpstream(t, jsonHandler(calendarArray(calendarRawMovie(11, `,"runtime":120,"finaleType":"series"`))))
	addInstance(t, e, "movies", "radarr", "Movies", mv.URL, radarrKey)
	r := getCalendar(t, e, calendarNovember)
	it := calendarFind(t, r, "movies", 11, "")
	if it.Runtime != 0 || it.Finale != "" || it.Special {
		t.Errorf("movie = %+v", it)
	}
}

func TestCalendarOmitsEmptyNewFieldsFromTheJSON(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(calendarArray(calendarRawEpisode(1, 1, ``))))
	mv := newUpstream(t, jsonHandler(calendarArray(calendarRawMovie(11, ``))))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", mv.URL, radarrKey)
	rec := e.do(http.MethodGet, "/api/calendar?"+calendarNovember, "")
	e.want(rec, http.StatusOK)
	var raw struct {
		Items []map[string]json.RawMessage `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("body is not JSON: %v", err)
	}
	if len(raw.Items) != 2 {
		t.Fatalf("items = %d, want 2", len(raw.Items))
	}
	for _, it := range raw.Items {
		for _, k := range []string{"runtime", "finale", "special", "cutoffUnmet"} {
			if v, ok := it[k]; ok {
				t.Errorf("field %s present with %s, want omitted", k, v)
			}
		}
	}
}

func TestCalendarNewFieldsAppearInTheJSONWhenSet(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(calendarArray(
		calendarRawEpisode(1, 0, `,"runtime":24,"finaleType":"season","episodeFile":{"qualityCutoffNotMet":true}`))))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	rec := e.do(http.MethodGet, "/api/calendar?"+calendarNovember, "")
	e.want(rec, http.StatusOK)
	var raw struct {
		Items []map[string]json.RawMessage `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil || len(raw.Items) != 1 {
		t.Fatalf("body = %q (%v)", rec.Body.String(), err)
	}
	for k, want := range map[string]string{"runtime": "24", "finale": `"season"`, "special": "true", "cutoffUnmet": "true"} {
		if got := strings.TrimSpace(string(raw.Items[0][k])); got != want {
			t.Errorf("%s = %q, want %q", k, got, want)
		}
	}
}
