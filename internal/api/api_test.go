package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/api"
	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

const (
	version     = "9.8.7-test"
	sonarrKey   = "sk-sonarr-0123456789abcdef"
	radarrKey   = "sk-radarr-fedcba9876543210"
	prowlarrKey = "sk-prowlarr-a1b2c3d4e5f6a7b8"
	seerrKey    = "sk-seerr-00ff11ee22dd33cc"
	sabKey      = "sk-sabnzbd-9f8e7d6c5b4a3921"
	newKey      = "sk-new-instance-55aa66bb77cc"
	otherKey    = "sk-replaced-key-88dd99ee00ff"
)

var allKeys = []string{sonarrKey, radarrKey, prowlarrKey, seerrKey, sabKey, newKey, otherKey}

type seen struct {
	method string
	path   string
	query  map[string][]string
	header http.Header
}

type upstream struct {
	*httptest.Server
	mu   sync.Mutex
	reqs []seen
}

func newUpstream(t *testing.T, h http.HandlerFunc) *upstream {
	t.Helper()
	u := &upstream{}
	u.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u.mu.Lock()
		u.reqs = append(u.reqs, seen{method: r.Method, path: r.URL.Path, query: r.URL.Query(), header: r.Header.Clone()})
		u.mu.Unlock()
		h(w, r)
	}))
	t.Cleanup(u.Close)
	return u
}

func (u *upstream) last(t *testing.T) seen {
	t.Helper()
	u.mu.Lock()
	defer u.mu.Unlock()
	if len(u.reqs) == 0 {
		t.Fatal("upstream received no request")
	}
	return u.reqs[len(u.reqs)-1]
}

func versionHandler(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = io.WriteString(w, `{"version":"x.y.z"}`)
}

func unauthorizedHandler(w http.ResponseWriter, _ *http.Request) {
	w.WriteHeader(http.StatusUnauthorized)
}

func hangingURL(t *testing.T) string {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = l.Close() })
	return "http://" + l.Addr().String()
}

func closedURL(t *testing.T) string {
	t.Helper()
	s := httptest.NewServer(http.NotFoundHandler())
	u := s.URL
	s.Close()
	return u
}

type syncBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (s *syncBuffer) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.Write(p)
}

func (s *syncBuffer) String() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.String()
}

type env struct {
	t      *testing.T
	dir    string
	cfg    *config.Config
	h      http.Handler
	logs   *syncBuffer
	bodies []string
	ctx    context.Context
}

func newEnv(t *testing.T, kv ...string) *env {
	t.Helper()
	return newEnvIn(t, t.TempDir(), kv...)
}

func newEnvIn(t *testing.T, dir string, kv ...string) *env {
	t.Helper()
	cfg, err := config.Load(append([]string{"ARRHUB_CONFIG_DIR=" + dir}, kv...))
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	logs := &syncBuffer{}
	log := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e := &env{t: t, dir: dir, cfg: cfg, logs: logs, h: api.New(cfg, proxy.New(cfg, log), func() []auth.Lock { return []auth.Lock{} }, func(*http.Request) string { return "" }, func() []string { return nil }, log, version)}
	t.Cleanup(e.checkNoLeaks)
	return e
}

func (e *env) checkNoLeaks() {
	e.t.Helper()
	log := e.logs.String()
	for _, k := range allKeys {
		if strings.Contains(log, k) {
			e.t.Errorf("log contains an API key (%d bytes)", len(k))
		}
		for _, b := range e.bodies {
			if strings.Contains(b, k) {
				e.t.Errorf("response contains an API key (%d bytes): %s", len(k), b)
			}
		}
	}
}

func (e *env) do(method, target, body string) *httptest.ResponseRecorder {
	e.t.Helper()
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	r := httptest.NewRequest(method, target, rd)
	if e.ctx != nil {
		r = r.WithContext(e.ctx)
	}
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, r)
	e.bodies = append(e.bodies, rec.Body.String())
	return rec
}

func (e *env) want(rec *httptest.ResponseRecorder, code int) {
	e.t.Helper()
	if rec.Code != code {
		e.t.Fatalf("status = %d, want %d (body %q)", rec.Code, code, rec.Body.String())
	}
}

func (e *env) wantError(rec *httptest.ResponseRecorder, code int) string {
	e.t.Helper()
	e.want(rec, code)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		e.t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var out struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		e.t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	if out.Error == "" {
		e.t.Errorf("error message is empty: %q", rec.Body.String())
	}
	return out.Error
}

func (e *env) list() []map[string]any {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/instances", "")
	e.want(rec, http.StatusOK)
	var out []map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		e.t.Fatalf("body is not a JSON array: %v (%q)", err, rec.Body.String())
	}
	return out
}

func (e *env) find(id string) (map[string]any, bool) {
	e.t.Helper()
	for _, in := range e.list() {
		if in["id"] == id {
			return in, true
		}
	}
	return nil, false
}

func (e *env) diag() map[string]any {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/diag", "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		e.t.Errorf("Content-Type = %q, want application/json", ct)
	}
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		e.t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	return out
}

func (e *env) diagInstance(id string) map[string]any {
	e.t.Helper()
	d := e.diag()
	list, _ := d["instances"].([]any)
	for _, v := range list {
		m, _ := v.(map[string]any)
		if m["id"] == id {
			return m
		}
	}
	e.t.Fatalf("diag has no instance %q: %v", id, d["instances"])
	return nil
}

func instanceJSON(id, typ, name, url, key string) string {
	b, _ := json.Marshal(map[string]string{"id": id, "type": typ, "name": name, "url": url, "apiKey": key})
	return string(b)
}

func updateJSON(typ, name, url, key string) string {
	b, _ := json.Marshal(map[string]string{"type": typ, "name": name, "url": url, "apiKey": key})
	return string(b)
}

func stored(t *testing.T, dir, id string) (config.Instance, bool) {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + dir})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	for _, in := range cfg.Instances() {
		if in.ID == id {
			return in, true
		}
	}
	return config.Instance{}, false
}

func envInstance(id, typ, url, key string) []string {
	up := strings.ToUpper(id)
	return []string{"ARRHUB_" + up + "_TYPE=" + typ, "ARRHUB_" + up + "_URL=" + url, "ARRHUB_" + up + "_APIKEY=" + key}
}

func TestListIsEmptyJSONArray(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, "/api/instances", "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	if got := strings.TrimSpace(rec.Body.String()); got != "[]" {
		t.Errorf("body = %q, want []", got)
	}
}

func TestListShowsExactFieldsSortedByIDWithoutKey(t *testing.T) {
	kv := slices.Concat(envInstance("zeta", "radarr", "http://zeta:7878", radarrKey), envInstance("alpha", "sonarr", "http://alpha:8989", sonarrKey))
	e := newEnv(t, kv...)
	if err := e.cfg.Add(config.Instance{ID: "mid", Type: "prowlarr", Name: "Mid", URL: "http://mid:9696", APIKey: prowlarrKey}); err != nil {
		t.Fatal(err)
	}
	rec := e.do(http.MethodGet, "/api/instances", "")
	e.want(rec, http.StatusOK)
	var list []map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &list); err != nil {
		t.Fatal(err)
	}
	var ids []string
	for _, in := range list {
		ids = append(ids, in["id"].(string))
		keys := make([]string, 0, len(in))
		for k := range in {
			keys = append(keys, k)
		}
		slices.Sort(keys)
		if want := []string{"hideCalendar", "hideDashboard", "id", "locked", "name", "short", "source", "type", "url"}; !slices.Equal(keys, want) {
			t.Errorf("fields = %v, want %v", keys, want)
		}
	}
	if want := []string{"alpha", "mid", "zeta"}; !slices.Equal(ids, want) {
		t.Errorf("ids = %v, want %v", ids, want)
	}
	for _, k := range allKeys {
		if strings.Contains(rec.Body.String(), k) {
			t.Errorf("body contains an API key")
		}
	}
	if strings.Contains(strings.ToLower(rec.Body.String()), "apikey") {
		t.Errorf("body has an apiKey field: %s", rec.Body.String())
	}
	for _, in := range list {
		switch in["id"] {
		case "alpha", "zeta":
			if in["source"] != "env" || in["locked"] != true {
				t.Errorf("%v: source/locked = %v/%v, want env/true", in["id"], in["source"], in["locked"])
			}
		case "mid":
			if in["source"] != "file" || in["locked"] != false {
				t.Errorf("mid: source/locked = %v/%v, want file/false", in["source"], in["locked"])
			}
		}
	}
}

func TestCreatePersistsAndSurvivesRestart(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodPost, "/api/instances", instanceJSON("Sonarr-4K", "sonarr", "4K", "http://sonarr:8989", newKey))
	e.want(rec, http.StatusNoContent)
	in, ok := e.find("sonarr-4k")
	if !ok {
		t.Fatalf("instance missing after POST: %v", e.list())
	}
	if in["source"] != "file" || in["locked"] != false || in["name"] != "4K" || in["type"] != "sonarr" || in["url"] != "http://sonarr:8989" {
		t.Errorf("instance = %v", in)
	}
	if _, ok := e.find("Sonarr-4K"); ok {
		t.Error("ID was not lower-cased")
	}
	st, err := os.Stat(filepath.Join(e.dir, config.FileName))
	if err != nil {
		t.Fatal(err)
	}
	if perm := st.Mode().Perm(); perm != 0o600 {
		t.Errorf("permission = %o, want 600", perm)
	}
	got, ok := stored(t, e.dir, "sonarr-4k")
	if !ok || got.APIKey != newKey || got.URL != "http://sonarr:8989" {
		t.Errorf("after reload: %+v, found=%v", got, ok)
	}
}

func TestCreateRejectsInvalidInput(t *testing.T) {
	cases := map[string]string{
		"empty id":             instanceJSON("", "sonarr", "S", "http://s:8989", newKey),
		"id with slash":        instanceJSON("a/b", "sonarr", "S", "http://s:8989", newKey),
		"id with space":        instanceJSON("a b", "sonarr", "S", "http://s:8989", newKey),
		"id with dots":         instanceJSON("..", "sonarr", "S", "http://s:8989", newKey),
		"unknown type":         instanceJSON("x", "lidarr", "S", "http://s:8989", newKey),
		"empty type":           instanceJSON("x", "", "S", "http://s:8989", newKey),
		"empty url":            instanceJSON("x", "sonarr", "S", "", newKey),
		"url without scheme":   instanceJSON("x", "sonarr", "S", "s:8989", newKey),
		"url with ftp":         instanceJSON("x", "sonarr", "S", "ftp://s:8989", newKey),
		"url with file scheme": instanceJSON("x", "sonarr", "S", "file:///etc/passwd", newKey),
		"url without host":     instanceJSON("x", "sonarr", "S", "http://", newKey),
		"missing api key":      instanceJSON("x", "sonarr", "S", "http://s:8989", ""),
		"broken json":          `{"id":"x","type":`,
		"not an object":        `["x"]`,
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.wantError(e.do(http.MethodPost, "/api/instances", body), http.StatusBadRequest)
			if n := len(e.list()); n != 0 {
				t.Errorf("%d instances after rejected POST", n)
			}
			if _, err := os.Stat(filepath.Join(e.dir, config.FileName)); err == nil {
				if _, ok := stored(t, e.dir, "x"); ok {
					t.Error("rejected instance was stored")
				}
			}
		})
	}
}

func TestCreateExistingIDIs409(t *testing.T) {
	e := newEnv(t, envInstance("sonarr", "sonarr", "http://env:8989", sonarrKey)...)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("file1", "radarr", "R", "http://r:7878", radarrKey)), http.StatusNoContent)
	for _, id := range []string{"file1", "FILE1", "sonarr", "SONARR"} {
		t.Run(id, func(t *testing.T) {
			e.wantError(e.do(http.MethodPost, "/api/instances", instanceJSON(id, "radarr", "R2", "http://other:7878", otherKey)), http.StatusConflict)
		})
	}
	if in, _ := e.find("sonarr"); in["source"] != "env" || in["url"] != "http://env:8989" {
		t.Errorf("env instance changed: %v", in)
	}
}

func TestUpdateChangesFieldsAndKey(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("r1", "radarr", "Old", "http://old:7878", radarrKey)), http.StatusNoContent)
	e.want(e.do(http.MethodPut, "/api/instances/r1", updateJSON("prowlarr", "New", "https://new:9696/base", otherKey)), http.StatusNoContent)
	in, ok := e.find("r1")
	if !ok || in["type"] != "prowlarr" || in["name"] != "New" || in["url"] != "https://new:9696/base" || in["source"] != "file" {
		t.Errorf("instance = %v", in)
	}
	got, _ := stored(t, e.dir, "r1")
	if got.APIKey != otherKey || got.Type != "prowlarr" {
		t.Errorf("after reload: %+v", got)
	}
}

func TestUpdateWithEmptyKeyKeepsOldKey(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("r1", "radarr", "Old", "http://old:7878", radarrKey)), http.StatusNoContent)
	e.want(e.do(http.MethodPut, "/api/instances/r1", updateJSON("radarr", "Renamed", "http://old:7878", "")), http.StatusNoContent)
	var live config.Instance
	for _, in := range e.cfg.Instances() {
		if in.ID == "r1" {
			live = in
		}
	}
	if live.APIKey != radarrKey || live.Name != "Renamed" {
		t.Errorf("live instance = %+v", live)
	}
	got, _ := stored(t, e.dir, "r1")
	if got.APIKey != radarrKey || got.Name != "Renamed" {
		t.Errorf("after reload: %+v", got)
	}
}

func TestUpdateErrors(t *testing.T) {
	e := newEnv(t, envInstance("envone", "sonarr", "http://env:8989", sonarrKey)...)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("r1", "radarr", "R", "http://r:7878", radarrKey)), http.StatusNoContent)
	e.wantError(e.do(http.MethodPut, "/api/instances/envone", updateJSON("sonarr", "X", "http://x:1", otherKey)), http.StatusForbidden)
	e.wantError(e.do(http.MethodPut, "/api/instances/nope", updateJSON("sonarr", "X", "http://x:1", otherKey)), http.StatusNotFound)
	for name, body := range map[string]string{
		"unknown type": updateJSON("lidarr", "X", "http://x:1", ""),
		"ftp url":      updateJSON("radarr", "X", "ftp://x:1", ""),
		"no host":      updateJSON("radarr", "X", "http://", ""),
		"empty url":    updateJSON("radarr", "X", "", ""),
		"broken json":  `{"type":`,
	} {
		t.Run(name, func(t *testing.T) {
			e.wantError(e.do(http.MethodPut, "/api/instances/r1", body), http.StatusBadRequest)
		})
	}
	got, _ := stored(t, e.dir, "r1")
	if got.Type != "radarr" || got.URL != "http://r:7878" || got.APIKey != radarrKey {
		t.Errorf("instance changed by rejected updates: %+v", got)
	}
	if in, _ := e.find("envone"); in["url"] != "http://env:8989" {
		t.Errorf("env instance changed: %v", in)
	}
}

func TestDelete(t *testing.T) {
	e := newEnv(t, envInstance("envone", "sonarr", "http://env:8989", sonarrKey)...)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("r1", "radarr", "R", "http://r:7878", radarrKey)), http.StatusNoContent)
	e.want(e.do(http.MethodDelete, "/api/instances/r1", ""), http.StatusNoContent)
	if _, ok := e.find("r1"); ok {
		t.Error("instance still listed after DELETE")
	}
	if _, ok := stored(t, e.dir, "r1"); ok {
		t.Error("instance still stored after DELETE")
	}
	e.wantError(e.do(http.MethodDelete, "/api/instances/r1", ""), http.StatusNotFound)
	e.wantError(e.do(http.MethodDelete, "/api/instances/nope", ""), http.StatusNotFound)
	e.wantError(e.do(http.MethodDelete, "/api/instances/envone", ""), http.StatusForbidden)
	if _, ok := e.find("envone"); !ok {
		t.Error("env instance vanished")
	}
}

func TestWriteFailureIs500(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root ignores directory permissions")
	}
	e := newEnv(t)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("r1", "radarr", "R", "http://r:7878", radarrKey)), http.StatusNoContent)
	if err := os.Chmod(e.dir, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(e.dir, 0o700) })
	e.wantError(e.do(http.MethodPost, "/api/instances", instanceJSON("r2", "radarr", "R", "http://r:7878", newKey)), http.StatusInternalServerError)
	e.wantError(e.do(http.MethodPut, "/api/instances/r1", updateJSON("radarr", "Changed", "http://r:7878", "")), http.StatusInternalServerError)
	e.wantError(e.do(http.MethodDelete, "/api/instances/r1", ""), http.StatusInternalServerError)
}

type diagCase struct {
	typ   string
	key   string
	check func(t *testing.T, s seen)
}

func headerKey(want, path string) func(*testing.T, seen) {
	return func(t *testing.T, s seen) {
		t.Helper()
		if s.path != path {
			t.Errorf("upstream path = %q, want %q", s.path, path)
		}
		if s.method != http.MethodGet {
			t.Errorf("upstream method = %q", s.method)
		}
		if v := s.header.Get("X-Api-Key"); v != want {
			t.Errorf("upstream X-Api-Key = %q, want the configured key", v)
		}
	}
}

func diagCases(prefix string) []diagCase {
	return []diagCase{
		{"sonarr", sonarrKey, headerKey(sonarrKey, prefix+"/api/v3/system/status")},
		{"radarr", radarrKey, headerKey(radarrKey, prefix+"/api/v3/system/status")},
		{"prowlarr", prowlarrKey, headerKey(prowlarrKey, prefix+"/api/v1/system/status")},
		{"seerr", seerrKey, headerKey(seerrKey, prefix+"/api/v1/status")},
		{"sabnzbd", sabKey, func(t *testing.T, s seen) {
			t.Helper()
			if s.path != prefix+"/api" {
				t.Errorf("upstream path = %q, want %q", s.path, prefix+"/api")
			}
			if s.method != http.MethodGet {
				t.Errorf("upstream method = %q", s.method)
			}
			q := s.query
			if v := q["mode"]; len(v) != 1 || v[0] != "version" {
				t.Errorf("upstream mode = %v", v)
			}
			if v := q["output"]; len(v) != 1 || v[0] != "json" {
				t.Errorf("upstream output = %v", v)
			}
			if v := q["apikey"]; len(v) != 1 || v[0] != sabKey {
				t.Errorf("upstream apikey = %v, want the configured key", v)
			}
		}},
	}
}

func TestDiagReachableForEveryType(t *testing.T) {
	for _, prefix := range []string{"", "/sonarr"} {
		for _, c := range diagCases(prefix) {
			t.Run(c.typ+" "+prefix, func(t *testing.T) {
				u := newUpstream(t, versionHandler)
				e := newEnv(t, envInstance("one", c.typ, u.URL+prefix, c.key)...)
				got := e.diagInstance("one")
				if got["reachable"] != true || got["version"] != "x.y.z" || got["error"] != "" {
					t.Errorf("diag instance = %v", got)
				}
				if got["type"] != c.typ {
					t.Errorf("type = %v", got["type"])
				}
				if ms, ok := got["responseMs"].(float64); !ok || ms < 0 {
					t.Errorf("responseMs = %v", got["responseMs"])
				}
				c.check(t, u.last(t))
			})
		}
	}
}

func TestDiagTopLevelFields(t *testing.T) {
	u := newUpstream(t, versionHandler)
	e := newEnv(t, envInstance("b", "sonarr", u.URL, sonarrKey)...)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("a", "radarr", "Radarr", u.URL, radarrKey)), http.StatusNoContent)
	d := e.diag()
	if d["version"] != version {
		t.Errorf("version = %v, want %q", d["version"], version)
	}
	if d["loginMode"] != "local" {
		t.Errorf("loginMode = %v, want local", d["loginMode"])
	}
	if d["configPath"] != e.cfg.Path() {
		t.Errorf("configPath = %v, want %q", d["configPath"], e.cfg.Path())
	}
	if _, ok := d["notices"].([]any); !ok {
		t.Errorf("notices = %v, want a JSON array", d["notices"])
	}
	list, _ := d["instances"].([]any)
	if len(list) != 2 {
		t.Fatalf("instances = %v", d["instances"])
	}
	for _, v := range list {
		m := v.(map[string]any)
		keys := make([]string, 0, len(m))
		for k := range m {
			keys = append(keys, k)
		}
		slices.Sort(keys)
		if want := []string{"detail", "error", "id", "name", "reachable", "responseMs", "type", "version"}; !slices.Equal(keys, want) {
			t.Errorf("fields = %v, want %v", keys, want)
		}
	}
}

func TestDiagLoginModeNone(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(`{"auth":{"mode":"none"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	e := newEnvIn(t, dir)
	if got := e.diag()["loginMode"]; got != "none" {
		t.Errorf("loginMode = %v, want none", got)
	}
}

func TestDiagUnauthorizedMentionsAPIKey(t *testing.T) {
	for _, c := range diagCases("") {
		t.Run(c.typ, func(t *testing.T) {
			u := newUpstream(t, unauthorizedHandler)
			e := newEnv(t, envInstance("one", c.typ, u.URL, c.key)...)
			got := e.diagInstance("one")
			msg, _ := got["error"].(string)
			if got["reachable"] != false || !strings.Contains(msg, "API key") {
				t.Errorf("diag instance = %v", got)
			}
		})
	}
}

func TestDiagUnreachableIsFastAndLeaksNoKey(t *testing.T) {
	kv := slices.Concat(
		envInstance("sonarr", "sonarr", closedURL(t), sonarrKey),
		envInstance("sab", "sabnzbd", closedURL(t), sabKey),
	)
	e := newEnv(t, kv...)
	start := time.Now()
	d := e.diag()
	if elapsed := time.Since(start); elapsed > 10*time.Second {
		t.Errorf("diag took %v, want under 10s", elapsed)
	}
	list, _ := d["instances"].([]any)
	if len(list) != 2 {
		t.Fatalf("instances = %v", d["instances"])
	}
	for _, v := range list {
		m := v.(map[string]any)
		if msg, _ := m["error"].(string); m["reachable"] != false || msg == "" {
			t.Errorf("diag instance = %v", m)
		}
	}
}

func TestDiagMalformedVersionBodyIsNotReachableWithError(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "<html>not json</html>")
	})
	e := newEnv(t, envInstance("one", "sonarr", u.URL, sonarrKey)...)
	got := e.diagInstance("one")
	if msg, _ := got["error"].(string); got["reachable"] != false || msg == "" {
		t.Errorf("diag instance = %v", got)
	}
}

func TestDiagStoredDuplicateOfEnvInstanceIsReported(t *testing.T) {
	dir := t.TempDir()
	stale := `{"instances":[{"id":"sonarr","type":"radarr","name":"Stale","url":"http://stale:7878","apiKey":"` + otherKey + `"}]}`
	if err := os.WriteFile(filepath.Join(dir, config.FileName), []byte(stale), 0o600); err != nil {
		t.Fatal(err)
	}
	e := newEnvIn(t, dir, envInstance("sonarr", "sonarr", "http://env:8989", sonarrKey)...)
	d := e.diag()
	var hit bool
	notices, _ := d["notices"].([]any)
	for _, n := range notices {
		if s, _ := n.(string); strings.Contains(s, "sonarr") {
			hit = true
		}
	}
	if !hit {
		t.Errorf("notices = %v, want one that names sonarr", notices)
	}
	list := e.list()
	if len(list) != 1 || list[0]["source"] != "env" || list[0]["url"] != "http://env:8989" || list[0]["type"] != "sonarr" {
		t.Errorf("instances = %v, want only the env variant", list)
	}
}
