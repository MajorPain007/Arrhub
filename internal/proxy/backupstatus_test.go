package proxy_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestOnlyACompleteBackupAnswerIsNamedAndOtherMethodsStayRedacted(t *testing.T) {
	for _, status := range []int{http.StatusNotFound, http.StatusPartialContent} {
		u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) })
		e := newEnv(t, config.Instance{ID: "sonarr", Type: "sonarr", Name: "x", URL: u.URL, APIKey: sonarrKey})
		if got := e.raw(http.MethodGet, "/api/i/sonarr/backup/manual/x.zip").Header().Get("Content-Disposition"); got != "" {
			t.Errorf("status %d got Content-Disposition %q", status, got)
		}
	}
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("key " + prowlarrKey)) })
		e := newEnv(t, config.Instance{ID: "prowlarr", Type: "prowlarr", Name: "x", URL: u.URL, APIKey: prowlarrKey})
		if got := e.raw(method, "/api/i/prowlarr/backup/manual/x.zip").Body.String(); strings.Contains(got, prowlarrKey) {
			t.Errorf("%s shows the key: %s", method, got)
		}
	}
}
