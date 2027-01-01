package main

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	adminPassword = "correct horse battery staple"
	modeLocal     = "local"
	setupBody     = `{"mode":"local","username":"admin","password":"` + adminPassword + `"}`
)

type loginEnv struct {
	*app
	admin []string
}

func newLoginEnv(t *testing.T, up *upstream, mode string) *loginEnv {
	t.Helper()
	dir := t.TempDir()
	if mode == config.ModeNone {
		if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(modeNone), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	cfg, err := config.Load([]string{
		"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + dir,
		"ARRHUB_SONARR_TYPE=sonarr",
		"ARRHUB_SONARR_URL=" + up.URL,
		"ARRHUB_SONARR_APIKEY=" + sonarrKey,
	})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	logs := &bytes.Buffer{}
	log := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e := &loginEnv{app: &app{t: t, h: routes(cfg, log), logs: logs}, admin: []string{"X-Arrhub", "1"}}
	if mode == modeLocal {
		rec := e.do(http.MethodPost, "/api/auth/setup", setupBody, "X-Arrhub", "1")
		if rec.Code != http.StatusNoContent {
			t.Fatalf("setup = %d, want 204 (body %q)", rec.Code, rec.Body.String())
		}
		for _, c := range rec.Result().Cookies() {
			if c.Name == "arrhub_session" {
				e.admin = append(e.admin, "Cookie", c.Name+"="+c.Value)
			}
		}
		if len(e.admin) != 4 {
			t.Fatal("setup did not set the session cookie")
		}
	}
	return e
}

func errorMessage(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	var e struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &e); err != nil || e.Error == "" {
		t.Fatalf("body %q is not a JSON error", rec.Body.String())
	}
	return e.Error
}
