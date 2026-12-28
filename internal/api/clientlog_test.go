package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/api"
)

const (
	clientLogPath = "/api/diagnostics/clientlog"
	clientLogFile = "clientlog.json"
	chromeAgent   = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

type clientEntry struct {
	Kind    string `json:"kind"`
	Page    string `json:"page"`
	Message string `json:"message"`
	Stack   string `json:"stack"`
	Version string `json:"version"`
	Browser string `json:"browser"`
	Count   int    `json:"count"`
	First   string `json:"first"`
	Last    string `json:"last"`
}

func (e *env) post(body, agent string) *httptest.ResponseRecorder {
	e.t.Helper()
	r := httptest.NewRequest(http.MethodPost, clientLogPath, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	if agent != "" {
		r.Header.Set("User-Agent", agent)
	}
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, r)
	e.bodies = append(e.bodies, rec.Body.String())
	return rec
}

func (e *env) clientLog() []clientEntry {
	e.t.Helper()
	rec := e.do(http.MethodGet, clientLogPath, "")
	e.want(rec, http.StatusOK)
	var out struct {
		Entries []clientEntry `json:"entries"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		e.t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	if out.Entries == nil {
		e.t.Fatalf("entries is null, want a list (%q)", rec.Body.String())
	}
	return out.Entries
}

func entryBody(kind, page, message, stack string) string {
	b, _ := json.Marshal(map[string]string{"kind": kind, "page": page, "message": message, "stack": stack})
	return string(b)
}

func TestClientLogStoresAnEntryWithVersionBrowserAndTimes(t *testing.T) {
	e := newEnv(t)
	if got := e.clientLog(); len(got) != 0 {
		t.Fatalf("fresh log = %v, want empty", got)
	}
	rec := e.post(entryBody("guard", "#/app/sonarr/library", "x is undefined", "at f (index.js:1:2)"), chromeAgent)
	e.want(rec, http.StatusNoContent)
	got := e.clientLog()
	if len(got) != 1 {
		t.Fatalf("entries = %v, want 1", got)
	}
	g := got[0]
	if g.Kind != "guard" || g.Page != "#/app/sonarr/library" || g.Message != "x is undefined" || g.Stack != "at f (index.js:1:2)" {
		t.Errorf("entry = %+v", g)
	}
	if g.Version != version {
		t.Errorf("version = %q, want %q", g.Version, version)
	}
	if !strings.Contains(g.Browser, "Chrome 131") || !strings.Contains(g.Browser, "macOS") || len(g.Browser) > 40 {
		t.Errorf("browser = %q, want a short form with Chrome 131 and macOS", g.Browser)
	}
	if g.Count != 1 || g.First == "" || g.Last == "" {
		t.Errorf("count/first/last = %d %q %q", g.Count, g.First, g.Last)
	}
}

func TestClientLogMergesIdenticalEntries(t *testing.T) {
	e := newEnv(t)
	body := entryBody("error", "#/", "boom", "stack")
	for range 3 {
		e.want(e.post(body, chromeAgent), http.StatusNoContent)
	}
	e.want(e.post(entryBody("error", "#/", "other", "stack"), chromeAgent), http.StatusNoContent)
	got := e.clientLog()
	if len(got) != 2 {
		t.Fatalf("entries = %+v, want 2", got)
	}
	counts := map[string]int{}
	for _, g := range got {
		counts[g.Message] = g.Count
	}
	if counts["boom"] != 3 || counts["other"] != 1 {
		t.Errorf("counts = %v, want boom 3, other 1", counts)
	}
	if got[0].Message != "other" {
		t.Errorf("first entry = %q, want the newest (other)", got[0].Message)
	}
}

func TestClientLogKeepsTheNewest200(t *testing.T) {
	api.SetClientLogRate(t, 1000)
	e := newEnv(t)
	for i := range 205 {
		e.want(e.post(entryBody("error", "#/", fmt.Sprintf("error %d", i), ""), ""), http.StatusNoContent)
	}
	got := e.clientLog()
	if len(got) != 200 {
		t.Fatalf("entries = %d, want 200", len(got))
	}
	for _, g := range got {
		if g.Message == "error 0" || g.Message == "error 4" {
			t.Errorf("oldest entry %q is still there", g.Message)
		}
	}
	if got[0].Message != "error 204" {
		t.Errorf("first entry = %q, want error 204", got[0].Message)
	}
}

func TestClientLogSurvivesARestartAndWritesOnlyOnEntries(t *testing.T) {
	dir := t.TempDir()
	e := newEnvIn(t, dir)
	e.clientLog()
	if _, err := os.Stat(filepath.Join(dir, clientLogFile)); !os.IsNotExist(err) {
		t.Fatalf("GET created %s (err %v)", clientLogFile, err)
	}
	e.want(e.post(entryBody("crash", "#/calendar", "tab probably crashed", "memory 300 MB"), chromeAgent), http.StatusNoContent)
	if _, err := os.Stat(filepath.Join(dir, clientLogFile)); err != nil {
		t.Fatalf("%s missing after an entry: %v", clientLogFile, err)
	}
	files, _ := os.ReadDir(dir)
	for _, f := range files {
		if strings.Contains(f.Name(), ".tmp") {
			t.Errorf("temporary file %s left behind", f.Name())
		}
	}
	again := newEnvIn(t, dir)
	got := again.clientLog()
	if len(got) != 1 || got[0].Kind != "crash" || got[0].Page != "#/calendar" || got[0].Count != 1 {
		t.Errorf("after restart = %+v", got)
	}
}

func TestClientLogBrokenFileStartsEmpty(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, clientLogFile), []byte("{not json"), 0o600); err != nil {
		t.Fatal(err)
	}
	e := newEnvIn(t, dir)
	if got := e.clientLog(); len(got) != 0 {
		t.Errorf("entries = %v, want empty", got)
	}
	e.want(e.post(entryBody("error", "#/", "after", ""), ""), http.StatusNoContent)
	if got := e.clientLog(); len(got) != 1 {
		t.Errorf("entries = %v, want 1", got)
	}
}

func TestClientLogClearEmptiesListAndFile(t *testing.T) {
	dir := t.TempDir()
	e := newEnvIn(t, dir)
	e.want(e.post(entryBody("error", "#/", "boom", ""), ""), http.StatusNoContent)
	e.want(e.do(http.MethodDelete, clientLogPath, ""), http.StatusNoContent)
	if got := e.clientLog(); len(got) != 0 {
		t.Errorf("entries after clear = %v", got)
	}
	if got := newEnvIn(t, dir).clientLog(); len(got) != 0 {
		t.Errorf("entries after clear and restart = %v", got)
	}
}

func TestClientLogRedactsSecrets(t *testing.T) {
	dir := t.TempDir()
	e := newEnvIn(t, dir, "ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=http://192.0.2.10:8989", "ARRHUB_SONARR_APIKEY="+sonarrKey)
	token := "ah_" + strings.Repeat("Zx9", 14)
	secrets := []string{sonarrKey, "hunter2pass", "s3cr3tuser", "queryKey123", token, "abcdef0123456789abcdef0123456789"}
	msg := "failed: http://s3cruser:s3cr3tuser@192.0.2.10/api?apikey=queryKey123&x=1 password=hunter2pass key " + sonarrKey
	stack := "Bearer " + token + "\n at /api/abcdef0123456789abcdef0123456789/feed"
	e.want(e.post(entryBody("request", "#/app/sonarr?token=queryKey123", msg, stack), ""), http.StatusNoContent)
	rec := e.do(http.MethodGet, clientLogPath, "")
	file, _ := os.ReadFile(filepath.Join(dir, clientLogFile))
	for _, s := range secrets {
		for where, text := range map[string]string{"answer": rec.Body.String(), "file": string(file), "log": e.logs.String()} {
			if strings.Contains(text, s) {
				t.Errorf("%s contains %q", where, s)
			}
		}
	}
	if !strings.Contains(rec.Body.String(), "(hidden)") {
		t.Errorf("answer %q shows no (hidden) marker", rec.Body.String())
	}
}

func TestClientLogLogsEachEntryOnce(t *testing.T) {
	e := newEnv(t)
	e.want(e.post(entryBody("guard", "#/logs", "render failed", "deep stack line"), chromeAgent), http.StatusNoContent)
	log := e.logs.String()
	if n := strings.Count(log, "render failed"); n != 1 {
		t.Errorf("log mentions the entry %d times, want once:\n%s", n, log)
	}
	if !strings.Contains(log, "level=WARN") || !strings.Contains(log, "#/logs") {
		t.Errorf("log line lacks level or page:\n%s", log)
	}
}

func TestClientLogRejectsBadInput(t *testing.T) {
	cases := map[string]string{
		"not json":       "{",
		"number message": `{"kind":"error","page":"#/","message":5,"stack":""}`,
		"array page":     `{"kind":"error","page":["#/"],"message":"m","stack":""}`,
		"unknown kind":   entryBody("virus", "#/", "m", ""),
		"empty kind":     entryBody("", "#/", "m", ""),
		"empty message":  entryBody("error", "#/", "", ""),
		"long message":   entryBody("error", "#/", strings.Repeat("m", 2001), ""),
		"long page":      entryBody("error", "#/"+strings.Repeat("p", 300), "m", ""),
		"long stack":     entryBody("error", "#/", "m", strings.Repeat("s", 8001)),
		"huge body":      `{"kind":"error","page":"#/","message":"m","stack":"","pad":"` + strings.Repeat("x", 17000) + `"}`,
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			rec := e.post(body, "")
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400 (body %q)", rec.Code, rec.Body.String())
			}
			if got := e.clientLog(); len(got) != 0 {
				t.Errorf("entries = %v, want none", got)
			}
		})
	}
}

func TestClientLogAcceptsTheLimits(t *testing.T) {
	e := newEnv(t)
	body := entryBody("error", "#/"+strings.Repeat("p", 298), strings.Repeat("m", 2000), strings.Repeat("s", 8000))
	e.want(e.post(body, ""), http.StatusNoContent)
}

func TestClientLogLimitsEntriesPerMinute(t *testing.T) {
	e := newEnv(t)
	if now := time.Now(); now.Second() >= 50 {
		time.Sleep(time.Until(now.Truncate(time.Minute).Add(time.Minute)))
	}
	for i := range 30 {
		e.want(e.post(entryBody("error", "#/", fmt.Sprintf("loop %d", i), ""), ""), http.StatusNoContent)
	}
	rec := e.post(entryBody("error", "#/", "one too many", ""), "")
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("31st entry = %d, want 429", rec.Code)
	}
	for _, g := range e.clientLog() {
		if g.Message == "one too many" {
			t.Error("the refused entry was stored")
		}
	}
	if !strings.Contains(e.logs.String(), "level=WARN") {
		t.Error("no warning in the log")
	}
}
