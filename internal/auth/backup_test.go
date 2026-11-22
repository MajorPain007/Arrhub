package auth_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestReadTokenCannotDownloadBackups(t *testing.T) {
	p := newProxyEnv(t, config.ModeNone)
	_, read := p.createToken("viewer", config.ScopeRead)
	for _, id := range []string{"sonarr", "radarr", "prowlarr"} {
		version := "v3"
		if id == "prowlarr" {
			version = "v1"
		}
		for _, rest := range []string{
			"backup/manual/x.zip",
			"backup/scheduled/x.zip",
			"backup/update/x.zip",
			"Backup/manual/x.zip",
			"BACKUP/Manual/x.zip",
			"backup//manual/x.zip",
			"backup/manual/./x.zip",
			"api/" + version + "/system/backup",
			"api/" + version + "/system/backup/1",
			"api/" + version + "/queue/../../../backup/manual/x.zip",
			"MediaCover/../backup/manual/x.zip",
		} {
			for _, method := range []string{http.MethodGet, http.MethodHead} {
				t.Run(fmt.Sprintf("%s %s %s", id, method, rest), func(t *testing.T) {
					p.t = t
					code, body, reached := p.withToken(method, "/api/i/"+id+"/"+rest, read)
					if code != http.StatusForbidden || !strings.Contains(body, "read token") || reached {
						t.Errorf("= %d %s, reached %v, want 403 read token", code, body, reached)
					}
				})
			}
		}
	}
}

func TestFullTokenAndSessionCanDownloadBackups(t *testing.T) {
	p := newProxyEnv(t, config.ModeLocal)
	_, full := p.createToken("ci", config.ScopeFull)
	for _, id := range []string{"sonarr", "radarr", "prowlarr"} {
		for _, method := range []string{http.MethodGet, http.MethodHead} {
			for _, rest := range []string{"backup/manual/x.zip", "backup/scheduled/x.zip", "backup/update/x.zip"} {
				t.Run(fmt.Sprintf("%s %s %s", id, method, rest), func(t *testing.T) {
					p.t = t
					path := "/api/i/" + id + "/" + rest
					if code, body, reached := p.withToken(method, path, full); code != http.StatusOK || !reached {
						t.Errorf("full token = %d %s, reached %v, want 200", code, body, reached)
					}
					rec, reached := p.send(method, path, hdr("X-Arrhub", "1"), true)
					if rec.Code != http.StatusOK || !reached {
						t.Errorf("session = %d %s, reached %v, want 200", rec.Code, rec.Body.String(), reached)
					}
				})
			}
		}
	}
}
