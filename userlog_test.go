package main

import (
	"net/http"
	"regexp"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestChangesNameTheUserInTheLog(t *testing.T) {
	for mode, user := range map[string]string{modeLocal: "local", config.ModeNone: "anonymous"} {
		e := newLoginEnv(t, newUpstream(t), mode)
		own := append([]string{"Sec-Fetch-Site", "same-origin"}, e.admin...)
		for _, c := range []struct {
			method, target, body string
			want                 int
		}{
			{http.MethodPost, "/api/instances", `{"id":"radarr","type":"radarr","url":"http://radarr.invalid","apiKey":"` + newKey + `"}`, http.StatusNoContent},
			{http.MethodPost, "/app/sonarr/api/v3/command", `{"name":"RefreshSeries"}`, http.StatusOK},
			{http.MethodGet, "/app/sonarr/api/v3/queue", "", http.StatusOK},
			{http.MethodDelete, "/api/instances/radarr", "", http.StatusNoContent},
		} {
			if rec := e.do(c.method, c.target, c.body, own...); rec.Code != c.want {
				t.Fatalf("%s %s = %d, want %d (body %q)", c.method, c.target, rec.Code, c.want, rec.Body.String())
			}
		}
		for _, line := range []string{
			`msg="instance added" instance=radarr user=` + user,
			`level=INFO msg="app request" method=POST instance=sonarr path=/api/v3/command status=200 user=` + user,
			`level=DEBUG msg="app request" method=GET instance=sonarr path=/api/v3/queue`,
			`msg="instance deleted" instance=radarr user=` + user,
		} {
			if !regexp.MustCompile(line).MatchString(e.logs.String()) {
				t.Errorf("no log line matches %q:\n%s", line, e.logs.String())
			}
		}
	}
}
