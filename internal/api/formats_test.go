package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const formatsPath = "/api/settings/formats"

type formatsReply struct {
	Date      string `json:"date"`
	Time      string `json:"time"`
	Decimal   string `json:"decimal"`
	WeekStart string `json:"weekStart"`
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

func TestFormatsDefaultToEmptyWithoutAnInstance(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, formatsPath, "")
	e.want(rec, http.StatusOK)
	got := e.getFormats()
	if got.Date != "" || got.Time != "" || got.Decimal != "" || got.WeekStart != "" {
		t.Errorf("formats = %+v, want all empty", got)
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

func TestFormatsOtherMethodsAreNotAllowed(t *testing.T) {
	e := newEnv(t)
	for _, m := range []string{http.MethodPost, http.MethodDelete, http.MethodPatch} {
		rec := e.do(m, formatsPath, `{"date":"YYYY-MM-DD"}`)
		if rec.Code != http.StatusMethodNotAllowed && rec.Code != http.StatusNotFound {
			t.Errorf("%s = %d, want 405", m, rec.Code)
		}
	}
}

func TestFormatsDoNotAskAnyInstance(t *testing.T) {
	e := newEnv(t)
	var asked atomic.Int32
	up := newUpstream(t, func(w http.ResponseWriter, r *http.Request) { asked.Add(1) })
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	asked.Store(0)
	rec := e.do(http.MethodGet, formatsPath, "")
	e.want(rec, http.StatusOK)
	if n := asked.Load(); n != 0 {
		t.Errorf("GET %s asked the instance %d times, want none", formatsPath, n)
	}
	if strings.Contains(rec.Body.String(), `"app"`) {
		t.Errorf("body still carries app values: %s", rec.Body.String())
	}
}
