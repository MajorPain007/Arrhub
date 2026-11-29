package api_test

import (
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

type wgReply struct {
	DownloadsActive  int    `json:"downloadsActive"`
	DownloadsTotal   int    `json:"downloadsTotal"`
	DownloadSpeed    int64  `json:"downloadSpeed"`
	DownloadTimeLeft int    `json:"downloadTimeLeft"`
	Series           int    `json:"series"`
	Episodes         int    `json:"episodes"`
	EpisodesMissing  int    `json:"episodesMissing"`
	Movies           int    `json:"movies"`
	MoviesMissing    int    `json:"moviesMissing"`
	HealthWarnings   int    `json:"healthWarnings"`
	HealthErrors     int    `json:"healthErrors"`
	InstancesOnline  int    `json:"instancesOnline"`
	InstancesTotal   int    `json:"instancesTotal"`
	NextTitle        string `json:"nextTitle"`
	NextDate         string `json:"nextDate"`
}

var wgKeys = []string{
	"downloadSpeed", "downloadTimeLeft", "downloadsActive", "downloadsTotal", "episodes", "episodesMissing",
	"healthErrors", "healthWarnings", "instancesOnline", "instancesTotal", "movies", "moviesMissing",
	"nextDate", "nextTitle", "series",
}

func wgGet(t *testing.T, e *env) wgReply {
	t.Helper()
	rec := e.do(http.MethodGet, "/api/widget", "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var keys map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &keys); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	got := make([]string, 0, len(keys))
	for k := range keys {
		got = append(got, k)
	}
	slices.Sort(got)
	if !slices.Equal(got, wgKeys) {
		t.Errorf("keys = %v, want %v", got, wgKeys)
	}
	var out wgReply
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func wgStamp(d time.Duration) string {
	return time.Now().Add(d).UTC().Truncate(time.Second).Format(time.RFC3339)
}

func wgSonarr(t *testing.T, series string, health string, missing int, calendar string) *upstream {
	return newUpstream(t, ovRoutes(map[string]string{
		"/api/v3/system/status":  `{"version":"4.0.1"}`,
		"/api/v3/health":         health,
		"/api/v3/queue/status":   `{"totalCount":1}`,
		"/api/v3/rootfolder":     `[{"path":"/tv","freeSpace":1}]`,
		"/api/v3/series":         series,
		"/api/v3/wanted/missing": `{"page":1,"pageSize":1,"totalRecords":` + itoa(missing) + `,"records":[]}`,
		"/api/v3/calendar":       calendar,
	}))
}

func wgRadarr(t *testing.T, health string, missing int, calendar string) *upstream {
	return newUpstream(t, ovRoutes(map[string]string{
		"/api/v3/system/status":  `{"version":"5.1.0"}`,
		"/api/v3/health":         health,
		"/api/v3/queue/status":   `{"totalCount":1}`,
		"/api/v3/rootfolder":     `[{"path":"/movies","freeSpace":1}]`,
		"/api/v3/movie":          ovRadarrMovies,
		"/api/v3/wanted/missing": `{"page":1,"pageSize":1,"totalRecords":` + itoa(missing) + `,"records":[]}`,
		"/api/v3/calendar":       calendar,
	}))
}

func itoa(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

func wgSab(t *testing.T, kbps string, total int, timeleft string, statuses ...string) *upstream {
	var slots []string
	for _, s := range statuses {
		slots = append(slots, `{"status":"`+s+`"}`)
	}
	return newUpstream(t, ovRoutes(map[string]string{
		"/api": `{"queue":{"version":"4.3.1","paused":false,"kbpersec":"` + kbps + `","noofslots_total":` + itoa(total) + `,"timeleft":"` + timeleft + `","slots":[` + strings.Join(slots, ",") + `]}}`,
	}))
}

const (
	wgWarning = `{"source":"A","type":"warning","message":"w","wikiUrl":""}`
	wgError   = `{"source":"B","type":"error","message":"e","wikiUrl":""}`
	wgNotice  = `{"source":"C","type":"notice","message":"n","wikiUrl":""}`
	wgOneShow = `[{"id":9,"title":"H","statistics":{"episodeFileCount":1,"sizeOnDisk":1}}]`
)

type wgSetup struct {
	e                                         *env
	tv, anime, quiet, movies, sab, sab2, sabX *upstream
	idx, seerr                                *upstream
}

func newWidgetSetup(t *testing.T) wgSetup {
	t.Helper()
	s := wgSetup{e: newEnv(t)}
	s.tv = wgSonarr(t, ovSonarrSeries, "["+wgWarning+","+wgError+","+wgNotice+"]", 7,
		calendarArray(
			calendarEpisode(1, 5, 1, 2, "Ep Two", "Zeta", wgStamp(72*time.Hour), false, true),
			calendarEpisode(2, 5, 1, 3, "Ep Three", "Zeta", wgStamp(100*time.Hour), false, true),
			calendarEpisode(3, 5, 1, 1, "Ep One", "Zeta", wgStamp(-24*time.Hour), true, true),
			calendarEpisode(4, 5, 9, 9, "Far", "Zeta", wgStamp(40*24*time.Hour), false, true)))
	s.anime = wgSonarr(t, ovSonarrSeries, "["+wgError+","+wgError+","+wgError+","+wgError+","+wgError+"]", 100,
		calendarArray(calendarEpisode(11, 7, 2, 4, "Cour", "Alpha", wgStamp(48*time.Hour), false, true)))
	s.quiet = wgSonarr(t, wgOneShow, `[]`, 2,
		calendarArray(calendarEpisode(21, 8, 1, 1, "Early", "Hidden", wgStamp(24*time.Hour), false, true)))
	s.movies = wgRadarr(t, "["+wgWarning+"]", 4,
		calendarArray(calendarMovie(8, "Film", "", wgStamp(60*time.Hour), "", false, true)))
	s.sab = wgSab(t, "1024.0", 5, "0:10:05", "Downloading", "Downloading", "Paused")
	s.sab2 = wgSab(t, "512.0", 3, "1:00:00", "Downloading")
	s.sabX = wgSab(t, "99999.0", 50, "9:00:00", "Downloading", "Downloading", "Downloading")
	s.idx = newUpstream(t, ovRoutes(map[string]string{
		"/api/v1/system/status": `{"version":"1.0"}`,
		"/api/v1/health":        "[" + wgWarning + "]",
	}))
	s.seerr = newUpstream(t, ovRoutes(map[string]string{"/api/v1/status": `{"version":"2.0"}`}))

	add := func(in config.Instance) {
		t.Helper()
		in.APIKey = sonarrKey
		if err := s.e.cfg.Add(in); err != nil {
			t.Fatal(err)
		}
	}
	add(config.Instance{ID: "tv", Type: "sonarr", Name: "TV", URL: s.tv.URL})
	add(config.Instance{ID: "anime", Type: "sonarr", Name: "Anime", URL: s.anime.URL, HideDashboard: true})
	add(config.Instance{ID: "quiet", Type: "sonarr", Name: "Quiet", URL: s.quiet.URL, HideCalendar: true})
	add(config.Instance{ID: "movies", Type: "radarr", Name: "Movies", URL: s.movies.URL})
	add(config.Instance{ID: "sab", Type: "sabnzbd", Name: "SAB", URL: s.sab.URL})
	add(config.Instance{ID: "sab2", Type: "sabnzbd", Name: "SAB2", URL: s.sab2.URL})
	add(config.Instance{ID: "sabx", Type: "sabnzbd", Name: "SABX", URL: s.sabX.URL, HideDashboard: true})
	add(config.Instance{ID: "idx", Type: "prowlarr", Name: "Prowlarr", URL: s.idx.URL})
	add(config.Instance{ID: "req", Type: "seerr", Name: "Seerr", URL: s.seerr.URL})
	add(config.Instance{ID: "dead", Type: "sonarr", Name: "Dead", URL: closedURL(t)})
	return s
}

func TestWidgetSumsOnlyInstancesThatAreShownOnTheDashboard(t *testing.T) {
	s := newWidgetSetup(t)
	got := wgGet(t, s.e)
	want := wgReply{
		DownloadsActive: 3, DownloadsTotal: 8, DownloadSpeed: 1572864, DownloadTimeLeft: 3600,
		Series: 5, Episodes: 121, EpisodesMissing: 9, Movies: 2, MoviesMissing: 4,
		HealthWarnings: 3, HealthErrors: 1, InstancesOnline: 7, InstancesTotal: 8,
	}
	got.NextTitle, got.NextDate = "", ""
	if got != want {
		t.Errorf("widget = %+v, want %+v", got, want)
	}
}

func TestWidgetNextAppointmentIgnoresDashboardHidingButHonoursCalendarHiding(t *testing.T) {
	s := newWidgetSetup(t)
	got := wgGet(t, s.e)
	if got.NextTitle != "Alpha S02E04" {
		t.Errorf("nextTitle = %q, want %q (anime is hidden on the dashboard only, quiet is hidden in the calendar)", got.NextTitle, "Alpha S02E04")
	}
	at, err := time.Parse(time.RFC3339, got.NextDate)
	if err != nil {
		t.Fatalf("nextDate %q is not RFC 3339: %v", got.NextDate, err)
	}
	if want, _ := time.Parse(time.RFC3339, wgStamp(48*time.Hour)); at.Sub(want).Abs() > 5*time.Second {
		t.Errorf("nextDate = %v, want about %v", at, want)
	}
}

func TestWidgetNextAppointmentCanBeAMovie(t *testing.T) {
	e := newEnv(t)
	rad := wgRadarr(t, `[]`, 0, calendarArray(
		calendarMovie(1, "Late Film", "", wgStamp(10*24*time.Hour), "", false, true),
		calendarMovie(2, "Soon Film", "", wgStamp(5*time.Hour), "", false, true),
		calendarMovie(3, "Old Film", "", wgStamp(-5*time.Hour), "", false, true)))
	son := wgSonarr(t, ovSonarrSeries, `[]`, 0, calendarArray(calendarEpisode(1, 5, 1, 2, "Ep", "Zeta", wgStamp(24*time.Hour), false, true)))
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", rad.URL, radarrKey)
	got := wgGet(t, e)
	if got.NextTitle != "Soon Film" {
		t.Errorf("nextTitle = %q, want Soon Film", got.NextTitle)
	}
}

func TestWidgetWithoutAppointmentHasEmptyNextFields(t *testing.T) {
	e := newEnv(t)
	son := wgSonarr(t, ovSonarrSeries, `[]`, 0, calendarArray(
		calendarEpisode(1, 5, 1, 1, "Old", "Zeta", wgStamp(-48*time.Hour), true, true),
		calendarEpisode(2, 5, 1, 2, "Far", "Zeta", wgStamp(45*24*time.Hour), false, true)))
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)
	got := wgGet(t, e)
	if got.NextTitle != "" || got.NextDate != "" {
		t.Errorf("next = %q/%q, want both empty", got.NextTitle, got.NextDate)
	}
	if got.Series != 4 || got.InstancesOnline != 1 || got.InstancesTotal != 1 {
		t.Errorf("widget = %+v", got)
	}
}

func TestWidgetWithoutInstancesIsAllZeroWithAllKeys(t *testing.T) {
	e := newEnv(t)
	if got := wgGet(t, e); got != (wgReply{}) {
		t.Errorf("widget = %+v, want all zero", got)
	}
}

func TestWidgetCountsOnlyDownloadingSlotsAndTakesTheLongestTimeLeft(t *testing.T) {
	e := newEnv(t)
	idle := wgSab(t, "0.0", 0, "0:00:00")
	busy := wgSab(t, "2048.0", 4, "0:42:07", "Downloading", "Queued", "Paused", "Downloading")
	addInstance(t, e, "idle", "sabnzbd", "Idle", idle.URL, sabKey)
	addInstance(t, e, "busy", "sabnzbd", "Busy", busy.URL, sabKey)
	got := wgGet(t, e)
	if got.DownloadsActive != 2 || got.DownloadsTotal != 4 || got.DownloadSpeed != 2097152 || got.DownloadTimeLeft != 2527 {
		t.Errorf("widget = %+v, want active 2, total 4, speed 2097152, timeLeft 2527", got)
	}
}

func TestWidgetWithoutDownloadsHasZeroTimeLeft(t *testing.T) {
	e := newEnv(t)
	addInstance(t, e, "idle", "sabnzbd", "Idle", wgSab(t, "0.0", 0, "0:00:00").URL, sabKey)
	if got := wgGet(t, e); got.DownloadTimeLeft != 0 || got.DownloadsActive != 0 {
		t.Errorf("widget = %+v", got)
	}
}

func TestWidgetAsksForTheMissingCountWithAOneRecordPage(t *testing.T) {
	s := newWidgetSetup(t)
	wgGet(t, s.e)
	for name, u := range map[string]*upstream{"sonarr": s.tv, "radarr": s.movies} {
		var found bool
		u.mu.Lock()
		for _, r := range u.reqs {
			if r.path != "/api/v3/wanted/missing" {
				continue
			}
			found = true
			for k, v := range map[string]string{"page": "1", "pageSize": "1", "monitored": "true"} {
				if g := r.query[k]; len(g) != 1 || g[0] != v {
					t.Errorf("%s wanted/missing query %s = %v, want %s", name, k, g, v)
				}
			}
		}
		u.mu.Unlock()
		if !found {
			t.Errorf("%s was not asked for wanted/missing", name)
		}
	}
	for name, u := range map[string]*upstream{"sabx": s.sabX} {
		if n := ovCount(u, "/api/v3/wanted/missing"); n != 0 {
			t.Errorf("%s (not a Sonarr or Radarr) was asked for wanted/missing %d times, want 0", name, n)
		}
	}
}

func TestWidgetSecondCallsAndOverviewShareTheCachedLibraryAndMissingNumbers(t *testing.T) {
	e := newEnv(t)
	son := wgSonarr(t, ovSonarrSeries, `[]`, 7, `[]`)
	rad := wgRadarr(t, `[]`, 4, `[]`)
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", rad.URL, radarrKey)

	first := wgGet(t, e)
	second := wgGet(t, e)
	ovGet(t, e)
	if first != second {
		t.Errorf("second answer differs: %+v vs %+v", first, second)
	}
	if first.EpisodesMissing != 7 || first.MoviesMissing != 4 {
		t.Errorf("missing = %d/%d, want 7/4", first.EpisodesMissing, first.MoviesMissing)
	}
	for _, c := range []struct {
		u    *upstream
		name string
		lib  string
	}{{son, "sonarr", "/api/v3/series"}, {rad, "radarr", "/api/v3/movie"}} {
		for _, p := range []string{c.lib, "/api/v3/rootfolder", "/api/v3/wanted/missing"} {
			if n := ovCount(c.u, p); n != 1 {
				t.Errorf("%s %s requested %d times, want 1", c.name, p, n)
			}
		}
	}
}

func TestWidgetAndOverviewUseOneCacheWhicheverComesFirst(t *testing.T) {
	e := newEnv(t)
	son := wgSonarr(t, ovSonarrSeries, `[]`, 7, `[]`)
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)
	ovGet(t, e)
	if got := wgGet(t, e); got.EpisodesMissing != 7 || got.Episodes != 120 {
		t.Errorf("widget = %+v", got)
	}
	for _, p := range []string{"/api/v3/series", "/api/v3/rootfolder", "/api/v3/wanted/missing"} {
		if n := ovCount(son, p); n != 1 {
			t.Errorf("%s requested %d times, want 1", p, n)
		}
	}
}

func TestWidgetSurvivesFailingInstances(t *testing.T) {
	e := newEnv(t)
	broken := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusInternalServerError) })
	son := wgSonarr(t, ovSonarrSeries, `[]`, 3, `[]`)
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)
	addInstance(t, e, "broken", "sonarr", "Broken", broken.URL, sonarrKey)
	addInstance(t, e, "gone", "radarr", "Gone", closedURL(t), radarrKey)
	addInstance(t, e, "badsab", "sabnzbd", "BadSab", broken.URL, sabKey)
	got := wgGet(t, e)
	if got.InstancesTotal != 4 || got.InstancesOnline != 1 {
		t.Errorf("online/total = %d/%d, want 1/4", got.InstancesOnline, got.InstancesTotal)
	}
	if got.Series != 4 || got.EpisodesMissing != 3 {
		t.Errorf("widget = %+v, want the numbers of the working instance", got)
	}
}

func TestWidgetNeverShowsUrlsOrKeys(t *testing.T) {
	s := newWidgetSetup(t)
	rec := s.e.do(http.MethodGet, "/api/widget", "")
	s.e.want(rec, http.StatusOK)
	body := rec.Body.String()
	for _, u := range []*upstream{s.tv, s.anime, s.quiet, s.movies, s.sab, s.sab2, s.sabX, s.idx, s.seerr} {
		parsed, _ := url.Parse(u.URL)
		for _, bad := range []string{u.URL, parsed.Host, "http://"} {
			if strings.Contains(body, bad) {
				t.Errorf("answer contains %q: %s", bad, body)
			}
		}
	}
	if strings.Contains(strings.ToLower(body), "apikey") {
		t.Errorf("answer mentions an API key: %s", body)
	}
}

func TestWidgetRejectsOtherMethods(t *testing.T) {
	e := newEnv(t)
	for _, m := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		e.want(e.do(m, "/api/widget", ""), http.StatusMethodNotAllowed)
	}
}

func TestOverviewInstancesCarryMissingDownloadingAndTimeLeft(t *testing.T) {
	s := newWidgetSetup(t)
	rec := s.e.do(http.MethodGet, "/api/overview", "")
	s.e.want(rec, http.StatusOK)
	var raw struct {
		Instances []map[string]any `json:"instances"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	want := map[string][3]float64{
		"tv":     {7, 0, 0},
		"anime":  {100, 0, 0},
		"quiet":  {2, 0, 0},
		"movies": {4, 0, 0},
		"sab":    {0, 2, 605},
		"sab2":   {0, 1, 3600},
		"sabx":   {0, 3, 32400},
		"idx":    {0, 0, 0},
		"req":    {0, 0, 0},
		"dead":   {0, 0, 0},
	}
	if len(raw.Instances) != len(want) {
		t.Fatalf("got %d instances, want %d", len(raw.Instances), len(want))
	}
	for _, in := range raw.Instances {
		id := in["id"].(string)
		for i, k := range []string{"missing", "downloading", "timeLeft"} {
			v, ok := in[k].(float64)
			if !ok {
				t.Errorf("%s: %s = %v, want a number", id, k, in[k])
				continue
			}
			if v != want[id][i] {
				t.Errorf("%s: %s = %v, want %v", id, k, v, want[id][i])
			}
		}
	}
}
