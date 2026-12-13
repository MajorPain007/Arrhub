package main

import (
	"net/http"
	"regexp"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func wantLogLine(t *testing.T, logs, pattern string) {
	t.Helper()
	if !regexp.MustCompile(`(?m)` + pattern).MatchString(logs) {
		t.Errorf("no log line matches %q:\n%s", pattern, logs)
	}
}

func TestChangesNameTheUserInTheLog(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	e.addInstance("radarr", "radarr", "http://radarr.invalid")
	tok := e.create("ci", "full")
	if rec := e.do(http.MethodPost, "/api/i/sonarr/api/v3/command", `{"name":"RefreshSeries"}`, e.admin...); rec.Code != http.StatusOK {
		t.Fatalf("proxy POST = %d", rec.Code)
	}
	if rec := e.do(http.MethodPost, "/api/i/sonarr/api/v3/command", `{"name":"RefreshSeries"}`, bearer(tok.Token)...); rec.Code != http.StatusOK {
		t.Fatalf("proxy POST with token = %d", rec.Code)
	}
	if rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/queue", "", e.admin...); rec.Code != http.StatusOK {
		t.Fatalf("proxy GET = %d", rec.Code)
	}
	if rec := e.do(http.MethodPut, layoutURL, layoutBody, bearer(tok.Token)...); rec.Code != http.StatusNoContent {
		t.Fatalf("layout = %d", rec.Code)
	}
	if rec := e.do(http.MethodPut, "/api/auth/mode", `{"mode":"local"}`, e.admin...); rec.Code != http.StatusNoContent {
		t.Fatalf("mode = %d", rec.Code)
	}
	if rec := e.do(http.MethodDelete, "/api/instances/radarr", "", e.admin...); rec.Code != http.StatusNoContent {
		t.Fatalf("delete instance = %d", rec.Code)
	}
	if rec := e.do(http.MethodDelete, "/api/tokens/"+tok.ID, "", e.admin...); rec.Code != http.StatusNoContent {
		t.Fatalf("revoke token = %d", rec.Code)
	}
	logs := e.logs.String()
	wantLogLine(t, logs, `msg="instance added" instance=radarr user=local$`)
	wantLogLine(t, logs, `msg="API token created" .* user=local$`)
	wantLogLine(t, logs, `level=INFO msg=proxy method=POST instance=sonarr .* user=local$`)
	wantLogLine(t, logs, `level=INFO msg=proxy method=POST instance=sonarr .* user=token:ci$`)
	wantLogLine(t, logs, `msg="overview layout saved" .* user=token:ci$`)
	wantLogLine(t, logs, `msg="login enabled" mode=local user=local$`)
	wantLogLine(t, logs, `msg="instance deleted" instance=radarr user=local$`)
	wantLogLine(t, logs, `msg="API token revoked" .* user=local$`)
	if regexp.MustCompile(`method=GET .*user=`).MatchString(logs) {
		t.Error("a reading proxy call names the user")
	}
}

func TestChangesWithoutLoginNameAnonymous(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), config.ModeNone)
	e.addInstance("radarr", "radarr", "http://radarr.invalid")
	if rec := e.do(http.MethodPost, "/api/i/sonarr/api/v3/command", `{"name":"RefreshSeries"}`, e.admin...); rec.Code != http.StatusOK {
		t.Fatalf("proxy POST = %d", rec.Code)
	}
	logs := e.logs.String()
	wantLogLine(t, logs, `msg="instance added" instance=radarr user=anonymous$`)
	wantLogLine(t, logs, `level=INFO msg=proxy method=POST instance=sonarr .* user=anonymous$`)
}
