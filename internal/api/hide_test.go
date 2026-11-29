package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func hideBody(id, typ, url string, hideCalendar, hideDashboard bool) string {
	m := map[string]any{"type": typ, "name": "N", "url": url, "apiKey": newKey, "hideCalendar": hideCalendar, "hideDashboard": hideDashboard}
	if id != "" {
		m["id"] = id
	}
	b, _ := json.Marshal(m)
	return string(b)
}

func TestListAlwaysHasBothHideFlagsAsBooleans(t *testing.T) {
	e := newEnv(t, envInstance("envx", "sonarr", "http://envx:8989", sonarrKey)...)
	if err := e.cfg.Add(config.Instance{ID: "file", Type: "radarr", Name: "File", URL: "http://f:7878", APIKey: radarrKey, HideCalendar: true}); err != nil {
		t.Fatal(err)
	}
	for _, in := range e.list() {
		for _, k := range []string{"hideCalendar", "hideDashboard"} {
			if _, ok := in[k].(bool); !ok {
				t.Errorf("%v: %s = %v, want a boolean", in["id"], k, in[k])
			}
		}
	}
	file, _ := e.find("file")
	if file["hideCalendar"] != true || file["hideDashboard"] != false {
		t.Errorf("file = %v, want hideCalendar true and hideDashboard false", file)
	}
	envx, _ := e.find("envx")
	if envx["hideCalendar"] != false || envx["hideDashboard"] != false {
		t.Errorf("envx = %v, want both false", envx)
	}
}

func TestListShowsHideFlagsOfEnvInstances(t *testing.T) {
	e := newEnv(t, append(envInstance("envx", "sonarr", "http://envx:8989", sonarrKey), "ARRHUB_ENVX_CALENDAR=false", "ARRHUB_ENVX_DASHBOARD=0")...)
	in, _ := e.find("envx")
	if in["hideCalendar"] != true || in["hideDashboard"] != true {
		t.Errorf("envx = %v, want both true", in)
	}
}

func TestCreateAndUpdateStoreHideFlags(t *testing.T) {
	dir := t.TempDir()
	e := newEnvIn(t, dir)
	e.want(e.do(http.MethodPost, "/api/instances", hideBody("tv", "sonarr", "http://tv:8989", true, false)), http.StatusNoContent)
	if in, ok := stored(t, dir, "tv"); !ok || !in.HideCalendar || in.HideDashboard {
		t.Fatalf("stored after POST = %+v, want HideCalendar only", in)
	}
	got, _ := e.find("tv")
	if got["hideCalendar"] != true || got["hideDashboard"] != false {
		t.Errorf("listed after POST = %v", got)
	}

	e.want(e.do(http.MethodPut, "/api/instances/tv", hideBody("", "sonarr", "http://tv:8989", false, true)), http.StatusNoContent)
	if in, _ := stored(t, dir, "tv"); in.HideCalendar || !in.HideDashboard {
		t.Errorf("stored after PUT = %+v, want HideDashboard only", in)
	}
	got, _ = e.find("tv")
	if got["hideCalendar"] != false || got["hideDashboard"] != true {
		t.Errorf("listed after PUT = %v", got)
	}
}

func TestCreateWithoutHideFieldsShowsEverything(t *testing.T) {
	dir := t.TempDir()
	e := newEnvIn(t, dir)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("tv", "sonarr", "TV", "http://tv:8989", newKey)), http.StatusNoContent)
	if in, _ := stored(t, dir, "tv"); in.HideCalendar || in.HideDashboard {
		t.Errorf("stored = %+v, want nothing hidden", in)
	}
}

func TestUpdateOfAnEnvInstanceWithHideFlagsIsForbidden(t *testing.T) {
	e := newEnv(t, envInstance("envx", "sonarr", "http://envx:8989", sonarrKey)...)
	e.want(e.do(http.MethodPut, "/api/instances/envx", hideBody("", "sonarr", "http://envx:8989", true, true)), http.StatusForbidden)
	if in, _ := e.find("envx"); in["hideCalendar"] != false {
		t.Errorf("envx = %v, want it unchanged", in)
	}
}

func hiddenCalendarSetup(t *testing.T) calendarSetup {
	t.Helper()
	s := newCalendarSetup(t)
	if err := s.e.cfg.Update(config.Instance{ID: "anime", Type: "sonarr", Name: "Anime", URL: s.anime.URL, HideCalendar: true}); err != nil {
		t.Fatal(err)
	}
	return s
}

func calendarInstances(r calendarReply) []string {
	var out []string
	for _, it := range r.Items {
		out = append(out, it.Instance)
	}
	slices.Sort(out)
	return slices.Compact(out)
}

func TestCalendarSkipsInstancesWithHideCalendarByDefault(t *testing.T) {
	s := hiddenCalendarSetup(t)
	r := getCalendar(t, s.e, calendarNovember)
	if want := []string{"movies", "tv"}; !slices.Equal(calendarInstances(r), want) {
		t.Errorf("instances in calendar = %v, want %v", calendarInstances(r), want)
	}
	if n := len(s.anime.reqs); n != 0 {
		t.Errorf("hidden instance was asked %d times, want 0", n)
	}
}

func TestCalendarInstanceParameterShowsExactlyThatInstanceEvenWhenHidden(t *testing.T) {
	s := hiddenCalendarSetup(t)
	r := getCalendar(t, s.e, calendarNovember+"&instance=anime")
	if want := []string{"anime"}; !slices.Equal(calendarInstances(r), want) {
		t.Fatalf("instances in calendar = %v, want %v", calendarInstances(r), want)
	}
	if len(r.Items) != 1 || r.Items[0].ID != 11 {
		t.Errorf("items = %v, want the one anime episode", calendarLabels(r.Items))
	}
	for name, u := range map[string]*upstream{"tv": s.tv, "movies": s.movies} {
		if n := len(u.reqs); n != 0 {
			t.Errorf("%s was asked %d times, want 0", name, n)
		}
	}
	if n := len(s.anime.reqs); n != 1 {
		t.Errorf("anime was asked %d times, want 1", n)
	}
}

func TestCalendarInstanceParameterWorksForVisibleInstances(t *testing.T) {
	s := hiddenCalendarSetup(t)
	r := getCalendar(t, s.e, calendarNovember+"&instance=movies")
	if want := []string{"movies"}; !slices.Equal(calendarInstances(r), want) {
		t.Errorf("instances in calendar = %v, want %v", calendarInstances(r), want)
	}
}

func TestCalendarInstanceParameterRejectsUnknownAndNonCalendarInstances(t *testing.T) {
	s := hiddenCalendarSetup(t)
	if msg := s.e.wantError(s.e.do(http.MethodGet, "/api/calendar?"+calendarNovember+"&instance=nope", ""), http.StatusNotFound); strings.TrimSpace(msg) == "" {
		t.Error("empty error for unknown instance")
	}
	for _, id := range []string{"sab", "idx"} {
		s.e.wantError(s.e.do(http.MethodGet, "/api/calendar?"+calendarNovember+"&instance="+id, ""), http.StatusBadRequest)
	}
	for name, u := range map[string]*upstream{"tv": s.tv, "anime": s.anime, "movies": s.movies, "sab": s.sab, "idx": s.prowlr} {
		if n := len(u.reqs); n != 0 {
			t.Errorf("%s was asked %d times for a rejected request, want 0", name, n)
		}
	}
}

func TestOverviewMarksHiddenInstancesAndLeavesThemOutOfTotalsAndLatest(t *testing.T) {
	e := newEnv(t)
	son := ovSonarr(t, `[]`, `[{"path":"/tv","freeSpace":1}]`)
	rad := newUpstream(t, ovRoutes(map[string]string{
		"/api/v3/system/status": `{"version":"5.1.0"}`,
		"/api/v3/health":        `[]`,
		"/api/v3/queue/status":  `{"totalCount":2}`,
		"/api/v3/rootfolder":    `[{"path":"/movies","freeSpace":456}]`,
		"/api/v3/movie":         `[{"id":1,"title":"X","added":"2030-01-01T00:00:00Z","statistics":{"sizeOnDisk":1000}},{"id":2,"title":"Y","added":"2030-01-02T00:00:00Z","statistics":{"sizeOnDisk":2000}}]`,
	}))
	sab := ovSab(t)
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)
	if err := e.cfg.Add(config.Instance{ID: "movies", Type: "radarr", Name: "Movies", URL: rad.URL, APIKey: radarrKey, HideDashboard: true}); err != nil {
		t.Fatal(err)
	}
	if err := e.cfg.Add(config.Instance{ID: "sab", Type: "sabnzbd", Name: "SAB", URL: sab.URL, APIKey: sabKey, HideDashboard: true, HideCalendar: true}); err != nil {
		t.Fatal(err)
	}

	rec := e.do(http.MethodGet, "/api/overview", "")
	e.want(rec, http.StatusOK)
	var raw struct {
		Instances []map[string]any `json:"instances"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	flags := map[string]any{}
	for _, in := range raw.Instances {
		v, ok := in["hideDashboard"].(bool)
		if !ok {
			t.Errorf("%v: hideDashboard = %v, want a boolean", in["id"], in["hideDashboard"])
		}
		flags[in["id"].(string)] = v
	}
	if flags["tv"] != false || flags["movies"] != true || flags["sab"] != true {
		t.Errorf("hideDashboard per instance = %v", flags)
	}

	r, _ := ovGet(t, e)
	if want := (ovTotals{Series: 4, Episodes: 120, Size: 999, Queue: 3}); r.Totals != want {
		t.Errorf("totals = %+v, want %+v (only tv)", r.Totals, want)
	}
	for _, l := range r.Latest {
		if l.Instance != "tv" {
			t.Errorf("latest has an entry of %q, want only tv: %v", l.Instance, r.Latest)
		}
	}
	mv := ovFind(t, r, "movies")
	if mv.Movies != 2 || mv.Size != 3000 || mv.Queue != 2 || len(mv.Latest) != 2 || !mv.Reachable {
		t.Errorf("hidden movies keeps its own numbers, got %+v", mv)
	}
	if sb := ovFind(t, r, "sab"); sb.Queue != 5 || sb.Speed != 1048576 {
		t.Errorf("hidden sab keeps its own numbers, got %+v", sb)
	}
}
