package api_test

import (
	"net/http"
	"strings"
	"testing"
)

const languagePath = "/api/language"

func TestLanguageIsSavedForEveryBrowser(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPut, languagePath, `{"language":"de"}`), http.StatusNoContent)
	if file, _ := e.layoutFile(); !strings.Contains(file, `"language": "de"`) {
		t.Errorf("arrhub.json = %s, want language de", file)
	}
	e.want(e.do(http.MethodPut, languagePath, `{"language":"en"}`), http.StatusNoContent)
	if file, _ := e.layoutFile(); !strings.Contains(file, `"language": "en"`) {
		t.Errorf("arrhub.json = %s, want language en", file)
	}
}

func TestLanguageAcceptsOnlyWhatArrhubOffers(t *testing.T) {
	e := newEnv(t)
	for _, body := range []string{`{"language":"fr"}`, `{"language":""}`, `{}`, `{"language":"DE"}`} {
		e.want(e.do(http.MethodPut, languagePath, body), http.StatusBadRequest)
	}
	if _, ok := e.layoutFile(); ok {
		t.Error("a refused language created arrhub.json")
	}
}
