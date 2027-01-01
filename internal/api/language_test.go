package api_test

import (
	"net/http"
	"os"
	"strings"
	"testing"
)

const languagePath = "/api/language"

func TestLanguageAcceptsOnlyWhatArrhubOffers(t *testing.T) {
	e := newEnv(t)
	for _, body := range []string{`{"language":"fr"}`, `{"language":""}`, `{}`, `{"language":"DE"}`} {
		e.wantError(e.do(http.MethodPut, languagePath, body), http.StatusBadRequest)
	}
	if _, err := os.Stat(e.cfg.Path()); err == nil {
		t.Error("a refused language created arrhub.json")
	}
}

func TestLanguageIsSavedAndSetInEveryApp(t *testing.T) {
	arr := answers(map[string]string{
		"GET /api/v3/config/ui":   `{"id":1,"theme":"dark","uiLanguage":1}`,
		"GET /api/v3/language":    `[{"id":1,"name":"English"},{"id":4,"name":"German"}]`,
		"PUT /api/v3/config/ui/1": `{}`,
	})
	sonarr := newUpstream(t, arr)
	prowlarr := newUpstream(t, answers(map[string]string{"GET /api/v1/config/ui": `{"id":1,"uiLanguage":"en"}`, "PUT /api/v1/config/ui/1": `{}`}))
	sab := newUpstream(t, answers(map[string]string{"GET /api": `{"config":{}}`}))
	kv := append(envInstance("tv", "sonarr", sonarr.URL, sonarrKey), envInstance("idx", "prowlarr", prowlarr.URL, prowlarrKey)...)
	kv = append(kv, envInstance("sab", "sabnzbd", sab.URL, sabKey)...)
	kv = append(kv, envInstance("dead", "radarr", closedURL(t), radarrKey)...)
	e := newEnv(t, kv...)

	rec := e.do(http.MethodPut, languagePath, `{"language":"de"}`)
	e.want(rec, http.StatusOK)
	if got := strings.TrimSpace(rec.Body.String()); !strings.HasPrefix(got, `{"failed":[{"name":"dead","error":"connection refused`) || strings.Count(got, `"name"`) != 1 {
		t.Errorf("answer = %s, want only the dead instance", got)
	}
	if e.cfg.Language() != "de" {
		t.Errorf("saved language = %q", e.cfg.Language())
	}
	if got := sonarr.reqs[len(sonarr.reqs)-1]; got.method != http.MethodPut || got.body != `{"id":1,"theme":"dark","uiLanguage":4}` {
		t.Errorf("sonarr got %s %s", got.method, got.body)
	}
	if got := prowlarr.reqs[len(prowlarr.reqs)-1]; got.method != http.MethodPut || got.body != `{"id":1,"uiLanguage":"de"}` {
		t.Errorf("prowlarr got %s %s", got.method, got.body)
	}
	if q := sab.reqs[0].query; q.Get("mode") != "set_config" || q.Get("keyword") != "language" || q.Get("value") != "de" {
		t.Errorf("sabnzbd got mode %q, keyword %q, value %q", q.Get("mode"), q.Get("keyword"), q.Get("value"))
	}

	before := len(sonarr.reqs)
	e.want(e.do(http.MethodPut, languagePath, `{"language":"en"}`), http.StatusOK)
	for _, r := range sonarr.reqs[before:] {
		if r.method != http.MethodGet {
			t.Error("an app that already has the language was written to")
		}
	}
}
