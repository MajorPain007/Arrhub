package api_test

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const formatsPath = "/api/settings/formats"

type appFormats struct {
	Instance  string `json:"instance"`
	Date      string `json:"date"`
	Time      string `json:"time"`
	WeekStart string `json:"weekStart"`
}

type formatsReply struct {
	Date      string      `json:"date"`
	Time      string      `json:"time"`
	Decimal   string      `json:"decimal"`
	WeekStart string      `json:"weekStart"`
	App       *appFormats `json:"app"`
}

func (e *env) getFormats() formatsReply {
	e.t.Helper()
	rec := e.do(http.MethodGet, formatsPath, "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		e.t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var out formatsReply
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		e.t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	return out
}

func uiHandler(body string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v3/config/ui" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, body)
	}
}

func TestFormatsDefaultToEmptyWithoutAnInstance(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, formatsPath, "")
	e.want(rec, http.StatusOK)
	got := e.getFormats()
	if got.Date != "" || got.Time != "" || got.Decimal != "" || got.WeekStart != "" {
		t.Errorf("formats = %+v, want all empty", got)
	}
	if got.App != nil {
		t.Errorf("app = %+v, want none without a Sonarr or Radarr instance", got.App)
	}
	for _, key := range []string{`"date"`, `"time"`, `"decimal"`, `"weekStart"`} {
		if !strings.Contains(rec.Body.String(), key) {
			t.Errorf("body %s lacks %s", rec.Body.String(), key)
		}
	}
	if _, ok := e.layoutFile(); ok {
		t.Error("GET created arrhub.json")
	}
}

func TestFormatsPutThenGetReturnsTheChoiceForEveryone(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodPut, formatsPath, `{"date":"DD.MM.YYYY","time":"24h","decimal":"comma","weekStart":"monday"}`)
	e.want(rec, http.StatusNoContent)
	if rec.Body.Len() != 0 {
		t.Errorf("PUT body = %q, want empty", rec.Body.String())
	}
	for range 2 {
		got := e.getFormats()
		if got.Date != "DD.MM.YYYY" || got.Time != "24h" || got.Decimal != "comma" || got.WeekStart != "monday" {
			t.Errorf("GET = %+v", got)
		}
	}
	file, ok := e.layoutFile()
	if !ok || !strings.Contains(file, `"formats"`) {
		t.Errorf("file = %q, want a formats key", file)
	}
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + e.dir})
	if err != nil {
		t.Fatal(err)
	}
	if got := cfg.Formats(); got != (config.Formats{Date: "DD.MM.YYYY", Time: "24h", Decimal: "comma", WeekStart: "monday"}) {
		t.Errorf("reloaded formats = %+v", got)
	}
}

func TestFormatsPutWithEmptyValuesResetsToFollowSonarr(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPut, formatsPath, `{"date":"YYYY-MM-DD","time":"12h","decimal":"point","weekStart":"sunday"}`), http.StatusNoContent)
	e.want(e.do(http.MethodPut, formatsPath, `{"date":"","time":"","decimal":"","weekStart":""}`), http.StatusNoContent)
	got := e.getFormats()
	if got.Date != "" || got.Time != "" || got.Decimal != "" || got.WeekStart != "" {
		t.Errorf("formats = %+v, want all empty", got)
	}
}

func TestFormatsPutRejectsInvalidBodiesAndStoresNothing(t *testing.T) {
	bodies := map[string]string{
		"unknown date":      `{"date":"YY/MM/DD"}`,
		"unknown time":      `{"time":"36h"}`,
		"unknown decimal":   `{"decimal":"dot"}`,
		"unknown weekStart": `{"weekStart":"friday"}`,
		"not JSON":          `{"date":`,
		"wrong type":        `{"date":5}`,
	}
	for name, body := range bodies {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.wantError(e.do(http.MethodPut, formatsPath, body), http.StatusBadRequest)
			if got := e.getFormats(); got.Date != "" || got.Time != "" || got.Decimal != "" || got.WeekStart != "" {
				t.Errorf("formats = %+v after a refused PUT", got)
			}
			if _, ok := e.layoutFile(); ok {
				t.Error("a refused PUT created arrhub.json")
			}
		})
	}
}

func TestFormatsRefusedPutKeepsEarlierChoice(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPut, formatsPath, `{"date":"YYYY-MM-DD","time":"24h","decimal":"point","weekStart":"monday"}`), http.StatusNoContent)
	e.wantError(e.do(http.MethodPut, formatsPath, `{"date":"nope"}`), http.StatusBadRequest)
	if got := e.getFormats(); got.Date != "YYYY-MM-DD" || got.Time != "24h" || got.Decimal != "point" || got.WeekStart != "monday" {
		t.Errorf("formats = %+v", got)
	}
}

func TestFormatsAppValuesComeFromTheFirstSonarrOrRadarrInstance(t *testing.T) {
	e := newEnv(t)
	sab := newUpstream(t, jsonHandler(`{"queue":{"slots":[]}}`))
	prowlr := newUpstream(t, uiHandler(`{"shortDateFormat":"YYYY-MM-DD","timeFormat":"HH:mm","firstDayOfWeek":1}`))
	first := newUpstream(t, uiHandler(`{"shortDateFormat":"MMM D YYYY","timeFormat":"h(:mm)a","firstDayOfWeek":0}`))
	second := newUpstream(t, uiHandler(`{"shortDateFormat":"DD.MM.YYYY","timeFormat":"HH:mm","firstDayOfWeek":1}`))
	addInstance(t, e, "a-sab", "sabnzbd", "SAB", sab.URL, sabKey)
	addInstance(t, e, "b-prowlarr", "prowlarr", "Prowlarr", prowlr.URL, prowlarrKey)
	addInstance(t, e, "c-sonarr", "sonarr", "Sonarr", first.URL, sonarrKey)
	addInstance(t, e, "d-radarr", "radarr", "Radarr", second.URL, radarrKey)

	got := e.getFormats()
	if got.App == nil {
		t.Fatal("app is missing")
	}
	if got.App.Instance != "c-sonarr" || got.App.Date != "MMM D YYYY" || got.App.Time != "12h" || got.App.WeekStart != "sunday" {
		t.Errorf("app = %+v", *got.App)
	}
	if first.last(t).path != "/api/v3/config/ui" {
		t.Errorf("asked %s, want /api/v3/config/ui", first.last(t).path)
	}
	if first.last(t).header.Get("X-Api-Key") != sonarrKey {
		t.Error("the app was asked without its API key")
	}
}

func TestFormatsAppMapsRadarrValues(t *testing.T) {
	e := newEnv(t)
	radarr := newUpstream(t, uiHandler(`{"shortDateFormat":"DD.MM.YYYY","timeFormat":"HH:mm","firstDayOfWeek":1}`))
	addInstance(t, e, "movies", "radarr", "Movies", radarr.URL, radarrKey)
	got := e.getFormats()
	if got.App == nil || got.App.Instance != "movies" || got.App.Date != "DD.MM.YYYY" || got.App.Time != "24h" || got.App.WeekStart != "monday" {
		t.Errorf("app = %+v", got.App)
	}
}

func TestFormatsAppMapsEachFieldIndependently(t *testing.T) {
	cases := []struct {
		name string
		ui   string
		want appFormats
	}{
		{"24h from HH", `{"shortDateFormat":"DD/MM/YYYY","timeFormat":"HH:mm","firstDayOfWeek":1}`, appFormats{Date: "DD/MM/YYYY", Time: "24h", WeekStart: "monday"}},
		{"12h without HH", `{"shortDateFormat":"MM/DD/YYYY","timeFormat":"h(:mm)a","firstDayOfWeek":0}`, appFormats{Date: "MM/DD/YYYY", Time: "12h", WeekStart: "sunday"}},
		{"unsupported date is dropped", `{"shortDateFormat":"ddd D MMM","timeFormat":"HH:mm","firstDayOfWeek":0}`, appFormats{Time: "24h", WeekStart: "sunday"}},
		{"empty time is dropped", `{"shortDateFormat":"YYYY-MM-DD","timeFormat":"","firstDayOfWeek":1}`, appFormats{Date: "YYYY-MM-DD", WeekStart: "monday"}},
		{"other weekdays are dropped", `{"shortDateFormat":"YYYY-MM-DD","timeFormat":"HH:mm","firstDayOfWeek":3}`, appFormats{Date: "YYYY-MM-DD", Time: "24h"}},
		{"missing weekday is dropped", `{"shortDateFormat":"YYYY-MM-DD","timeFormat":"HH:mm"}`, appFormats{Date: "YYYY-MM-DD", Time: "24h"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			up := newUpstream(t, uiHandler(tc.ui))
			addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
			got := e.getFormats()
			if got.App == nil {
				t.Fatal("app is missing")
			}
			tc.want.Instance = "tv"
			if *got.App != tc.want {
				t.Errorf("app = %+v, want %+v", *got.App, tc.want)
			}
		})
	}
}

func TestFormatsAppIsAbsentWhenOnlySabOrProwlarrExist(t *testing.T) {
	e := newEnv(t)
	sab := newUpstream(t, uiHandler(`{"shortDateFormat":"YYYY-MM-DD","timeFormat":"HH:mm","firstDayOfWeek":1}`))
	prowlr := newUpstream(t, uiHandler(`{"shortDateFormat":"YYYY-MM-DD","timeFormat":"HH:mm","firstDayOfWeek":1}`))
	addInstance(t, e, "sab", "sabnzbd", "SAB", sab.URL, sabKey)
	addInstance(t, e, "idx", "prowlarr", "Prowlarr", prowlr.URL, prowlarrKey)
	if got := e.getFormats(); got.App != nil {
		t.Errorf("app = %+v, want none", got.App)
	}
}

func TestFormatsAppIsAbsentButStatusStays200WhenTheInstanceFails(t *testing.T) {
	e := newEnv(t)
	addInstance(t, e, "tv", "sonarr", "TV", closedURL(t), sonarrKey)
	got := e.getFormats()
	if got.App != nil {
		t.Errorf("app = %+v, want none for an unreachable instance", got.App)
	}

	bad := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	})
	e2 := newEnv(t)
	addInstance(t, e2, "tv", "sonarr", "TV", bad.URL, sonarrKey)
	if got := e2.getFormats(); got.App != nil {
		t.Errorf("app = %+v, want none for a failing instance", got.App)
	}

	junk := newUpstream(t, jsonHandler(`not json`))
	e3 := newEnv(t)
	addInstance(t, e3, "tv", "sonarr", "TV", junk.URL, sonarrKey)
	if got := e3.getFormats(); got.App != nil {
		t.Errorf("app = %+v, want none for an unreadable answer", got.App)
	}
}

func TestFormatsAppDoesNotLeakAnyKey(t *testing.T) {
	e := newEnv(t)
	up := newUpstream(t, uiHandler(`{"shortDateFormat":"YYYY-MM-DD","timeFormat":"HH:mm","firstDayOfWeek":1}`))
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	rec := e.do(http.MethodGet, formatsPath, "")
	e.want(rec, http.StatusOK)
	if strings.Contains(rec.Body.String(), sonarrKey) || strings.Contains(rec.Body.String(), up.URL) {
		t.Errorf("body leaks instance details: %s", rec.Body.String())
	}
}

func TestFormatsOtherMethodsAreNotAllowed(t *testing.T) {
	e := newEnv(t)
	for _, m := range []string{http.MethodPost, http.MethodDelete, http.MethodPatch} {
		rec := e.do(m, formatsPath, `{"date":"YYYY-MM-DD"}`)
		if rec.Code != http.StatusMethodNotAllowed && rec.Code != http.StatusNotFound {
			t.Errorf("%s = %d, want 405", m, rec.Code)
		}
	}
}
