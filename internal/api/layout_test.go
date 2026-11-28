package api_test

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const layoutPath = "/api/overview/layout"

const defaultLayoutJSON = `{"order":["recent","coming","needs","stats","apps"],"hidden":[]}`

func (e *env) layoutFile() (string, bool) {
	e.t.Helper()
	b, err := os.ReadFile(filepath.Join(e.dir, config.FileName))
	if os.IsNotExist(err) {
		return "", false
	}
	if err != nil {
		e.t.Fatal(err)
	}
	return string(b), true
}

func (e *env) getLayout() (order, hidden []string) {
	e.t.Helper()
	rec := e.do(http.MethodGet, layoutPath, "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		e.t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var out struct {
		Order  []string `json:"order"`
		Hidden []string `json:"hidden"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		e.t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	if out.Hidden == nil || out.Order == nil {
		e.t.Errorf("order or hidden is null in %q", rec.Body.String())
	}
	return out.Order, out.Hidden
}

func TestLayoutDefaultsAndLeavesNoFile(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, layoutPath, "")
	e.want(rec, http.StatusOK)
	if got := strings.TrimSpace(rec.Body.String()); got != defaultLayoutJSON {
		t.Errorf("body = %s, want %s", got, defaultLayoutJSON)
	}
	if _, ok := e.layoutFile(); ok {
		t.Error("GET created arrhub.json")
	}
}

func TestLayoutGetDoesNotChangeAnExistingFile(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("mysonarr", "sonarr", "My Sonarr", "http://sonarr:8989", newKey)), http.StatusNoContent)
	before, ok := e.layoutFile()
	if !ok {
		t.Fatal("no file after adding an instance")
	}
	e.getLayout()
	e.getLayout()
	if after, _ := e.layoutFile(); after != before {
		t.Errorf("GET changed the file: %q", after)
	}
}

func TestLayoutPutThenGet(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodPut, layoutPath, `{"order":["apps","stats","recent"],"hidden":["stats","needs"]}`)
	e.want(rec, http.StatusNoContent)
	if rec.Body.Len() != 0 {
		t.Errorf("PUT body = %q, want empty", rec.Body.String())
	}
	order, hidden := e.getLayout()
	if !slices.Equal(order, []string{"apps", "stats", "recent"}) || !slices.Equal(hidden, []string{"stats", "needs"}) {
		t.Errorf("GET = %v / %v", order, hidden)
	}
	file, ok := e.layoutFile()
	if !ok || !strings.Contains(file, `"layout"`) {
		t.Errorf("file = %q, want a layout key", file)
	}
}

func TestLayoutPutEmptyHiddenReadsBackAsEmptyList(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPut, layoutPath, `{"order":["stats","apps"],"hidden":[]}`), http.StatusNoContent)
	rec := e.do(http.MethodGet, layoutPath, "")
	e.want(rec, http.StatusOK)
	if !strings.Contains(rec.Body.String(), `"hidden":[]`) {
		t.Errorf("body = %s", rec.Body.String())
	}
	e.want(e.do(http.MethodPut, layoutPath, `{"order":["stats","apps"]}`), http.StatusNoContent)
	rec = e.do(http.MethodGet, layoutPath, "")
	e.want(rec, http.StatusOK)
	if !strings.Contains(rec.Body.String(), `"hidden":[]`) {
		t.Errorf("body without hidden = %s", rec.Body.String())
	}
}

func TestLayoutPutSurvivesReloadOfTheConfig(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPut, layoutPath, `{"order":["apps","recent"],"hidden":["coming"]}`), http.StatusNoContent)
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + e.dir})
	if err != nil {
		t.Fatal(err)
	}
	l := cfg.Layout()
	if !slices.Equal(l.Order, []string{"apps", "recent"}) || !slices.Equal(l.Hidden, []string{"coming"}) {
		t.Errorf("reloaded layout = %+v", l)
	}
}

func TestLayoutPutRejectsInvalidBodies(t *testing.T) {
	bodies := map[string]string{
		"unknown section":  `{"order":["recent","weather"],"hidden":[]}`,
		"unknown hidden":   `{"order":["recent"],"hidden":["weather"]}`,
		"duplicate order":  `{"order":["recent","recent"],"hidden":[]}`,
		"duplicate hidden": `{"order":["recent"],"hidden":["apps","apps"]}`,
		"capitalised":      `{"order":["Recent"],"hidden":[]}`,
		"empty name":       `{"order":[""],"hidden":[]}`,
		"broken json":      `{"order":["recent"`,
		"not json":         `order=recent`,
		"order is string":  `{"order":"recent","hidden":[]}`,
		"hidden is string": `{"order":["recent"],"hidden":"apps"}`,
		"numbers":          `{"order":[1,2],"hidden":[]}`,
		"array body":       `["recent"]`,
	}
	for name, body := range bodies {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.want(e.do(http.MethodPut, layoutPath, `{"order":["stats","apps"],"hidden":["needs"]}`), http.StatusNoContent)
			before, _ := e.layoutFile()
			e.wantError(e.do(http.MethodPut, layoutPath, body), http.StatusBadRequest)
			order, hidden := e.getLayout()
			if !slices.Equal(order, []string{"stats", "apps"}) || !slices.Equal(hidden, []string{"needs"}) {
				t.Errorf("stored layout changed to %v / %v", order, hidden)
			}
			if after, _ := e.layoutFile(); after != before {
				t.Errorf("file changed: %q", after)
			}
		})
	}
}

func TestLayoutRejectedPutOnFreshInstallWritesNothing(t *testing.T) {
	e := newEnv(t)
	e.wantError(e.do(http.MethodPut, layoutPath, `{"order":["nope"],"hidden":[]}`), http.StatusBadRequest)
	e.wantError(e.do(http.MethodPut, layoutPath, `{"order":"recent"}`), http.StatusBadRequest)
	if _, ok := e.layoutFile(); ok {
		t.Error("a rejected PUT created arrhub.json")
	}
	rec := e.do(http.MethodGet, layoutPath, "")
	e.want(rec, http.StatusOK)
	if got := strings.TrimSpace(rec.Body.String()); got != defaultLayoutJSON {
		t.Errorf("body = %s", got)
	}
}

func TestLayoutOtherMethodsAreNotAllowed(t *testing.T) {
	e := newEnv(t)
	for _, m := range []string{http.MethodPost, http.MethodDelete, http.MethodPatch} {
		rec := e.do(m, layoutPath, `{"order":["recent"],"hidden":[]}`)
		if rec.Code != http.StatusMethodNotAllowed {
			t.Errorf("%s = %d, want 405", m, rec.Code)
		}
	}
	if _, ok := e.layoutFile(); ok {
		t.Error("a refused method created arrhub.json")
	}
	order, _ := e.getLayout()
	if !slices.Equal(order, []string{"recent", "coming", "needs", "stats", "apps"}) {
		t.Errorf("order = %v", order)
	}
}
