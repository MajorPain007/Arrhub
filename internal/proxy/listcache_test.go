package proxy_test

import (
	"bytes"
	"encoding/json"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

const (
	lcOld = `[{"id":1,"title":"old"}]`
	lcNew = `[{"id":2,"title":"new"}]`
)

type lcLog struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *lcLog) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.Write(p)
}

func (l *lcLog) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.String()
}

type lcEnv struct {
	t    *testing.T
	p    *proxy.Proxy
	logs *lcLog
}

func lcNewEnv(t *testing.T, instances ...config.Instance) *lcEnv {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	for _, in := range instances {
		if err := cfg.Add(in); err != nil {
			t.Fatalf("Add %s: %v", in.ID, err)
		}
	}
	return lcNewEnvCfg(t, cfg)
}

func lcNewEnvCfg(t *testing.T, cfg *config.Config) *lcEnv {
	t.Helper()
	logs := &lcLog{}
	e := &lcEnv{t: t, logs: logs, p: proxy.New(cfg, slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug})))}
	t.Cleanup(func() {
		for _, k := range []string{sonarrKey, radarrKey, prowlarrKey, sabKey} {
			if strings.Contains(logs.String(), k) {
				t.Errorf("log contains an API key (%d bytes)", len(k))
			}
		}
	})
	return e
}

func (e *lcEnv) do(method, target string, body io.Reader, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	e.t.Helper()
	r := httptest.NewRequest(method, target, body)
	for _, o := range opts {
		o(r)
	}
	rec := httptest.NewRecorder()
	e.p.ServeHTTP(rec, r)
	return rec
}

type lcState struct {
	mu          sync.Mutex
	body        string
	status      int
	ctype       string
	delay       time.Duration
	abort       bool
	writeStatus int
	stop        chan struct{}
}

func (s *lcState) set(f func(*lcState)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	f(s)
}

func lcApp(t *testing.T, body string) (*upstream, *lcState) {
	t.Helper()
	st := &lcState{body: body, ctype: "application/json", stop: make(chan struct{})}
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		st.mu.Lock()
		body, status, ctype, delay, abort, writeStatus := st.body, st.status, st.ctype, st.delay, st.abort, st.writeStatus
		st.mu.Unlock()
		if abort {
			panic(http.ErrAbortHandler)
		}
		if delay > 0 {
			select {
			case <-time.After(delay):
			case <-st.stop:
			}
		}
		w.Header().Set("Content-Type", ctype)
		if r.Method != http.MethodGet {
			if writeStatus != 0 {
				w.WriteHeader(writeStatus)
			}
			_, _ = io.WriteString(w, `{}`)
			return
		}
		if status != 0 {
			w.WriteHeader(status)
		}
		_, _ = io.WriteString(w, body)
	})
	t.Cleanup(func() { close(st.stop) })
	return u, st
}

func lcCount(u *upstream, method, path string) int {
	u.mu.Lock()
	defer u.mu.Unlock()
	n := 0
	for _, r := range u.reqs {
		if r.method == method && r.path == path {
			n++
		}
	}
	return n
}

func lcGet(e *lcEnv, id, path string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.do(http.MethodGet, "/api/i/"+id+"/"+path, nil, withHeader("X-Arrhub", "1"))
}

func lcTimedGet(e *lcEnv, id, path string) (*httptest.ResponseRecorder, time.Duration) {
	e.t.Helper()
	start := time.Now()
	rec := lcGet(e, id, path)
	return rec, time.Since(start)
}

func lcDecode(t *testing.T, rec *httptest.ResponseRecorder) any {
	t.Helper()
	var v any
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	return v
}

func lcWantBody(t *testing.T, rec *httptest.ResponseRecorder, want string) {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var w any
	if err := json.Unmarshal([]byte(want), &w); err != nil {
		t.Fatal(err)
	}
	got := lcDecode(t, rec)
	gb, _ := json.Marshal(got)
	wb, _ := json.Marshal(w)
	if string(gb) != string(wb) {
		t.Errorf("body = %s, want %s", gb, wb)
	}
}

func lcEventually(t *testing.T, what string, f func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if f() {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("not reached within 2s: %s", what)
}

var lcLists = []struct{ typ, key, path string }{
	{"sonarr", sonarrKey, "api/v3/series"},
	{"radarr", radarrKey, "api/v3/movie"},
}

func TestLibraryListComesFromMemoryOnTheSecondRequest(t *testing.T) {
	for _, c := range lcLists {
		t.Run(c.typ, func(t *testing.T) {
			u, st := lcApp(t, lcOld)
			e := lcNewEnv(t, instance(c.typ, c.typ, u.URL, c.key))
			lcWantBody(t, lcGet(e, c.typ, c.path), lcOld)
			st.set(func(s *lcState) { s.body = lcNew; s.delay = 2 * time.Second })
			rec, took := lcTimedGet(e, c.typ, c.path)
			lcWantBody(t, rec, lcOld)
			if took > 300*time.Millisecond {
				t.Errorf("second request took %v, want it answered from memory in under 300ms", took)
			}
		})
	}
}

func TestEveryHitFromMemoryTriggersAtMostOneBackgroundRefreshWhileOneIsRunning(t *testing.T) {
	u, st := lcApp(t, lcOld)
	e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	lcGet(e, "sonarr", "api/v3/series")
	st.set(func(s *lcState) { s.body = lcNew; s.delay = 800 * time.Millisecond })
	var wg sync.WaitGroup
	recs := make([]*httptest.ResponseRecorder, 10)
	for i := range recs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			recs[i] = lcGet(e, "sonarr", "api/v3/series")
		}()
	}
	wg.Wait()
	for _, rec := range recs {
		lcWantBody(t, rec, lcOld)
	}
	lcEventually(t, "a background refresh reached the app", func() bool { return lcCount(u, http.MethodGet, "/api/v3/series") >= 2 })
	time.Sleep(1200 * time.Millisecond)
	if n := lcCount(u, http.MethodGet, "/api/v3/series"); n != 2 {
		t.Errorf("app received %d list requests, want 2 (the first one and one refresh for 10 parallel hits)", n)
	}
}

func TestAfterTheBackgroundRefreshALaterRequestShowsTheNewState(t *testing.T) {
	for _, c := range lcLists {
		t.Run(c.typ, func(t *testing.T) {
			u, st := lcApp(t, lcOld)
			e := lcNewEnv(t, instance(c.typ, c.typ, u.URL, c.key))
			lcGet(e, c.typ, c.path)
			st.set(func(s *lcState) { s.body = lcNew })
			lcWantBody(t, lcGet(e, c.typ, c.path), lcOld)
			lcEventually(t, "the new state is delivered", func() bool {
				return strings.Contains(lcGet(e, c.typ, c.path).Body.String(), "new")
			})
		})
	}
}

func TestErrorResponsesOfTheAppAreNotStored(t *testing.T) {
	cases := map[string]func(*lcState){
		"status 500":         func(s *lcState) { s.status = http.StatusInternalServerError },
		"status 404":         func(s *lcState) { s.status = http.StatusNotFound },
		"status 400":         func(s *lcState) { s.status = http.StatusBadRequest },
		"connection aborted": func(s *lcState) { s.abort = true },
		"no JSON type":       func(s *lcState) { s.ctype = "text/html" },
	}
	for name, broken := range cases {
		t.Run(name, func(t *testing.T) {
			u, st := lcApp(t, lcOld)
			st.set(broken)
			e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
			lcGet(e, "sonarr", "api/v3/series")
			st.set(func(s *lcState) {
				s.status = 0
				s.abort = false
				s.ctype = "application/json"
				s.body = lcNew
				s.delay = 300 * time.Millisecond
			})
			rec, took := lcTimedGet(e, "sonarr", "api/v3/series")
			lcWantBody(t, rec, lcNew)
			if took < 250*time.Millisecond {
				t.Errorf("second request took %v, want it to wait for the app (300ms)", took)
			}
			if n := lcCount(u, http.MethodGet, "/api/v3/series"); n != 2 {
				t.Errorf("app received %d list requests, want 2", n)
			}
		})
	}
}

func TestUnreachableAppIsNotStoredEither(t *testing.T) {
	u, _ := lcApp(t, lcNew)
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if err := cfg.Add(instance("sonarr", "sonarr", closedURL(t), sonarrKey)); err != nil {
		t.Fatal(err)
	}
	e := lcNewEnvCfg(t, cfg)
	if rec := lcGet(e, "sonarr", "api/v3/series"); rec.Code < 400 {
		t.Fatalf("status = %d, want an error for the unreachable app", rec.Code)
	}
	if err := cfg.Update(instance("sonarr", "sonarr", u.URL, sonarrKey)); err != nil {
		t.Fatal(err)
	}
	lcWantBody(t, lcGet(e, "sonarr", "api/v3/series"), lcNew)
}

func TestFailedBackgroundRefreshKeepsTheOldStateAndKeepsDeliveringIt(t *testing.T) {
	u, st := lcApp(t, lcOld)
	e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	lcGet(e, "sonarr", "api/v3/series")
	st.set(func(s *lcState) { s.status = http.StatusInternalServerError; s.body = `{"error":"boom"}` })
	lcWantBody(t, lcGet(e, "sonarr", "api/v3/series"), lcOld)
	lcEventually(t, "the refresh reached the app", func() bool { return lcCount(u, http.MethodGet, "/api/v3/series") >= 2 })
	time.Sleep(300 * time.Millisecond)
	for range 3 {
		lcWantBody(t, lcGet(e, "sonarr", "api/v3/series"), lcOld)
	}
}

func TestChangedUrlOfAnInstanceDropsTheOldEntry(t *testing.T) {
	u1, _ := lcApp(t, lcOld)
	u2, _ := lcApp(t, lcNew)
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if err := cfg.Add(instance("sonarr", "sonarr", u1.URL, sonarrKey)); err != nil {
		t.Fatal(err)
	}
	e := lcNewEnvCfg(t, cfg)
	lcWantBody(t, lcGet(e, "sonarr", "api/v3/series"), lcOld)
	lcWantBody(t, lcGet(e, "sonarr", "api/v3/series"), lcOld)
	if err := cfg.Update(instance("sonarr", "sonarr", u2.URL, sonarrKey)); err != nil {
		t.Fatal(err)
	}
	lcWantBody(t, lcGet(e, "sonarr", "api/v3/series"), lcNew)
	if n := lcCount(u2, http.MethodGet, "/api/v3/series"); n < 1 {
		t.Errorf("the new app received %d list requests, want at least 1", n)
	}
}

func TestInstancesWithDifferentIdsHaveSeparateEntries(t *testing.T) {
	u1, _ := lcApp(t, lcOld)
	u2, _ := lcApp(t, lcNew)
	e := lcNewEnv(t, instance("tv1", "sonarr", u1.URL, sonarrKey), instance("tv2", "sonarr", u2.URL, sonarrKey))
	for range 3 {
		lcWantBody(t, lcGet(e, "tv1", "api/v3/series"), lcOld)
		lcWantBody(t, lcGet(e, "tv2", "api/v3/series"), lcNew)
	}
}

func TestSuccessfulWriteMakesTheNextListRequestWaitForTheApp(t *testing.T) {
	writes := []struct{ method, path string }{
		{http.MethodPut, "api/v3/series/editor"},
		{http.MethodDelete, "api/v3/series/5"},
		{http.MethodPost, "api/v3/series"},
		{http.MethodPost, "api/v3/command"},
	}
	for _, w := range writes {
		t.Run(w.method+" "+w.path, func(t *testing.T) {
			u, st := lcApp(t, lcOld)
			e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
			lcGet(e, "sonarr", "api/v3/series")
			lcGet(e, "sonarr", "api/v3/series")
			st.set(func(s *lcState) { s.body = lcNew })
			if rec := e.do(w.method, "/api/i/sonarr/"+w.path, strings.NewReader(`{}`), withHeader("X-Arrhub", "1")); rec.Code >= 400 {
				t.Fatalf("write status = %d", rec.Code)
			}
			st.set(func(s *lcState) { s.delay = 400 * time.Millisecond })
			rec, took := lcTimedGet(e, "sonarr", "api/v3/series")
			lcWantBody(t, rec, lcNew)
			if took < 300*time.Millisecond {
				t.Errorf("list request after the write took %v, want it to wait for the app (400ms)", took)
			}
		})
	}
}

func TestFailedWriteKeepsTheEntry(t *testing.T) {
	u, st := lcApp(t, lcOld)
	e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	lcGet(e, "sonarr", "api/v3/series")
	st.set(func(s *lcState) { s.body = lcNew; s.writeStatus = http.StatusInternalServerError; s.delay = 0 })
	if rec := e.do(http.MethodPut, "/api/i/sonarr/api/v3/series/editor", strings.NewReader(`{}`), withHeader("X-Arrhub", "1")); rec.Code != http.StatusInternalServerError {
		t.Fatalf("write status = %d, want 500", rec.Code)
	}
	lcWantBody(t, lcGet(e, "sonarr", "api/v3/series"), lcOld)
}

func TestWriteToOneInstanceKeepsTheEntryOfAnother(t *testing.T) {
	u1, _ := lcApp(t, lcOld)
	u2, st2 := lcApp(t, lcOld)
	e := lcNewEnv(t, instance("tv1", "sonarr", u1.URL, sonarrKey), instance("tv2", "sonarr", u2.URL, sonarrKey))
	lcGet(e, "tv1", "api/v3/series")
	lcGet(e, "tv2", "api/v3/series")
	st2.set(func(s *lcState) { s.body = lcNew; s.delay = 2 * time.Second })
	if rec := e.do(http.MethodPut, "/api/i/tv1/api/v3/series/editor", strings.NewReader(`{}`), withHeader("X-Arrhub", "1")); rec.Code >= 400 {
		t.Fatalf("write status = %d", rec.Code)
	}
	rec, took := lcTimedGet(e, "tv2", "api/v3/series")
	lcWantBody(t, rec, lcOld)
	if took > 300*time.Millisecond {
		t.Errorf("request to the other instance took %v, want it answered from memory", took)
	}
}

func TestOnlyTheTwoPlainListsAreCachedAndOnlyForGet(t *testing.T) {
	cases := []struct{ name, typ, key, path string }{
		{"series with query", "sonarr", sonarrKey, "api/v3/series?tvdbId=1"},
		{"single series", "sonarr", sonarrKey, "api/v3/series/5"},
		{"episodes", "sonarr", sonarrKey, "api/v3/episode"},
		{"movie list at sonarr", "sonarr", sonarrKey, "api/v3/movie"},
		{"series list at radarr", "radarr", radarrKey, "api/v3/series"},
		{"single movie", "radarr", radarrKey, "api/v3/movie/5"},
		{"movie with query", "radarr", radarrKey, "api/v3/movie?tmdbId=1"},
		{"prowlarr indexers", "prowlarr", prowlarrKey, "api/v1/indexer"},
		{"sabnzbd queue", "sabnzbd", sabKey, "api?mode=queue&output=json"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u, st := lcApp(t, lcOld)
			e := lcNewEnv(t, instance("app", c.typ, u.URL, c.key))
			lcWantBody(t, lcGet(e, "app", c.path), lcOld)
			st.set(func(s *lcState) { s.body = lcNew })
			lcWantBody(t, lcGet(e, "app", c.path), lcNew)
			if n := u.count(); n != 2 {
				t.Errorf("app received %d requests, want 2 (every request goes to the app)", n)
			}
		})
	}
}

func TestNothingIsFetchedWithoutAClientRequestAndNothingIsWrittenToDisk(t *testing.T) {
	u, _ := lcApp(t, lcOld)
	dir := t.TempDir()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + dir})
	if err != nil {
		t.Fatal(err)
	}
	if err := cfg.Add(instance("sonarr", "sonarr", u.URL, sonarrKey)); err != nil {
		t.Fatal(err)
	}
	files := func() []string {
		var out []string
		_ = filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
			if err == nil {
				out = append(out, p)
			}
			return nil
		})
		slices.Sort(out)
		return out
	}
	before := files()
	e := lcNewEnvCfg(t, cfg)
	time.Sleep(time.Second)
	if n := u.count(); n != 0 {
		t.Fatalf("app received %d requests without any client request, want 0", n)
	}
	lcGet(e, "sonarr", "api/v3/series")
	lcGet(e, "sonarr", "api/v3/series")
	lcEventually(t, "the background refresh reached the app", func() bool { return u.count() >= 2 })
	time.Sleep(300 * time.Millisecond)
	n := u.count()
	time.Sleep(time.Second)
	if got := u.count(); got != n {
		t.Errorf("app received %d more requests after the refresh without any client request, want 0", got-n)
	}
	if after := files(); !slices.Equal(before, after) {
		t.Errorf("config folder changed: before %v, after %v", before, after)
	}
}

func TestBackgroundRefreshLogsNeverContainTheApiKey(t *testing.T) {
	u, st := lcApp(t, lcOld)
	e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	lcGet(e, "sonarr", "api/v3/series")
	st.set(func(s *lcState) { s.status = http.StatusInternalServerError })
	lcGet(e, "sonarr", "api/v3/series")
	lcEventually(t, "the refresh reached the app", func() bool { return u.count() >= 2 })
	st.set(func(s *lcState) { s.status = 0; s.abort = true })
	lcGet(e, "sonarr", "api/v3/series")
	lcEventually(t, "the second refresh reached the app", func() bool { return u.count() >= 3 })
	time.Sleep(300 * time.Millisecond)
	if strings.Contains(e.logs.String(), sonarrKey) {
		t.Error("log contains the API key")
	}
}

func TestWriteAnsweredWithStatus400KeepsTheEntry(t *testing.T) {
	u, st := lcApp(t, lcOld)
	e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	lcGet(e, "sonarr", "api/v3/series")
	st.set(func(s *lcState) { s.body = lcNew; s.writeStatus = http.StatusBadRequest })
	if rec := e.do(http.MethodPut, "/api/i/sonarr/api/v3/series/editor", strings.NewReader(`{}`), withHeader("X-Arrhub", "1")); rec.Code != http.StatusBadRequest {
		t.Fatalf("write status = %d, want 400", rec.Code)
	}
	lcWantBody(t, lcGet(e, "sonarr", "api/v3/series"), lcOld)
}

func TestListFromMemoryIsSentUnpackedWhenGzipIsRefused(t *testing.T) {
	u, _ := lcApp(t, lcOld)
	e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	lcGet(e, "sonarr", "api/v3/series")
	rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil, withHeader("X-Arrhub", "1"), withHeader("Accept-Encoding", "gzip;q=0, identity"))
	if rec.Header().Get("Content-Encoding") != "" {
		t.Fatalf("Content-Encoding = %q, want none for gzip;q=0", rec.Header().Get("Content-Encoding"))
	}
	lcWantBody(t, rec, lcOld)
}
