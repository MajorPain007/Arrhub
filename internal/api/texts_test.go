package api_test

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

type textApp struct {
	language string
	texts    string
}

func (s *textApp) serve(t *testing.T) string {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v3/config/ui", "/api/v1/config/ui":
			_, _ = w.Write([]byte(`{"id":1,"uiLanguage":` + s.language + `}`))
		case "/api/v3/localization", "/api/v1/localization":
			_, _ = w.Write([]byte(s.texts))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return srv.URL
}

func (e *env) texts() map[string]map[string]string {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/language/texts", "")
	e.want(rec, http.StatusOK)
	var out map[string]map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		e.t.Fatalf("texts: %v (%q)", err, rec.Body.String())
	}
	return out
}

func TestTextsStayInTheChosenLanguageWhenAnAppChangesItsOwn(t *testing.T) {
	sonarr := &textApp{language: "4", texts: `{"strings":{"Calendar":"Kalender"}}`}
	prowlarr := &textApp{language: `"de"`, texts: `{"Search":"Suche"}`}
	e := newEnv(t,
		"ARRHUB_SONARR_URL="+sonarr.serve(t), "ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_APIKEY="+allKeys[0],
		"ARRHUB_PROWLARR_URL="+prowlarr.serve(t), "ARRHUB_PROWLARR_TYPE=prowlarr", "ARRHUB_PROWLARR_APIKEY="+allKeys[1])
	if got := e.texts(); len(got) != 0 {
		t.Errorf("texts without a language = %v, want none", got)
	}
	e.want(e.do(http.MethodPut, languagePath, `{"language":"de"}`), http.StatusNoContent)
	german := map[string]string{"Calendar": "Kalender"}
	got := e.texts()
	if !maps.Equal(got["sonarr"], german) || got["prowlarr"]["Search"] != "Suche" {
		t.Fatalf("texts = %v, want both apps in German", got)
	}
	file := filepath.Join(e.dir, "texts.json")
	before, err := os.Stat(file)
	if err != nil {
		t.Fatal(err)
	}

	sonarr.language, sonarr.texts = "2", `{"strings":{"Calendar":"Calendrier"}}`
	if got := e.texts(); !maps.Equal(got["sonarr"], german) {
		t.Errorf("sonarr = %v after it changed to French, want it to stay German", got["sonarr"])
	}
	if after, err := os.Stat(file); err != nil || !os.SameFile(before, after) {
		t.Errorf("unchanged texts were written again (%v)", err)
	}

	sonarr.language, sonarr.texts = "4", `{"strings":{"Calendar":"Kalender","New":"Neu"}}`
	if got := e.texts(); got["sonarr"]["New"] != "Neu" {
		t.Errorf("sonarr = %v, want the text the app has added", got["sonarr"])
	}
}

func TestTextsOfABrokenFileAreFetchedAgain(t *testing.T) {
	sonarr := &textApp{language: "1", texts: `{"strings":{"Calendar":"Calendar"}}`}
	e := newEnv(t, "ARRHUB_SONARR_URL="+sonarr.serve(t), "ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_APIKEY="+allKeys[0])
	if err := os.WriteFile(filepath.Join(e.dir, "texts.json"), []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	e.want(e.do(http.MethodPut, languagePath, `{"language":"en"}`), http.StatusNoContent)
	if got := e.texts(); got["sonarr"]["Calendar"] != "Calendar" {
		t.Errorf("texts = %v", got)
	}
}
