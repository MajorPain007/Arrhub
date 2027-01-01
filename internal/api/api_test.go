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
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/MajorPain007/arrhub/internal/api"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

const (
	sonarrKey   = "sk-sonarr-0123456789abcdef"
	radarrKey   = "sk-radarr-fedcba9876543210"
	prowlarrKey = "sk-prowlarr-a1b2c3d4e5f6a7b8"
	sabKey      = "sk-sabnzbd-9f8e7d6c5b4a3921"
	newKey      = "sk-new-instance-55aa66bb77cc"
	otherKey    = "sk-replaced-key-88dd99ee00ff"
)

var allKeys = []string{sonarrKey, radarrKey, prowlarrKey, sabKey, newKey, otherKey}

type seen struct {
	method, path, key, body string
	query                   url.Values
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
		b, _ := io.ReadAll(r.Body)
		u.mu.Lock()
		u.reqs = append(u.reqs, seen{r.Method, r.URL.Path, r.Header.Get("X-Api-Key"), string(b), r.URL.Query()})
		u.mu.Unlock()
		h(w, r)
	}))
	t.Cleanup(u.Close)
	return u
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
	e := &env{t: t, dir: dir, cfg: cfg, logs: logs, h: api.New(cfg, proxy.New(cfg, log), log)}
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

type checkAnswer struct {
	Version  string `json:"version"`
	Errors   int    `json:"errors"`
	Warnings int    `json:"warnings"`
	Error    string `json:"error"`
}

func (e *env) check(id string) checkAnswer {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/instances/"+id+"/check", "")
	e.want(rec, http.StatusOK)
	var out checkAnswer
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		e.t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	return out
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
		if want := []string{"id", "locked", "name", "type", "url"}; !slices.Equal(keys, want) {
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
			if in["locked"] != true {
				t.Errorf("%v: locked = %v, want true", in["id"], in["locked"])
			}
		case "mid":
			if in["locked"] != false {
				t.Errorf("mid: locked = %v, want false", in["locked"])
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
	if in["locked"] != false || in["name"] != "4K" || in["type"] != "sonarr" || in["url"] != "http://sonarr:8989" {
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
	if in, _ := e.find("sonarr"); in["locked"] != true || in["url"] != "http://env:8989" {
		t.Errorf("env instance changed: %v", in)
	}
}

func TestUpdateChangesFieldsAndKey(t *testing.T) {
	e := newEnv(t)
	e.want(e.do(http.MethodPost, "/api/instances", instanceJSON("r1", "radarr", "Old", "http://old:7878", radarrKey)), http.StatusNoContent)
	e.want(e.do(http.MethodPut, "/api/instances/r1", updateJSON("prowlarr", "New", "https://new:9696/base", otherKey)), http.StatusNoContent)
	in, ok := e.find("r1")
	if !ok || in["type"] != "prowlarr" || in["name"] != "New" || in["url"] != "https://new:9696/base" {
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
