package web

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func serve(t *testing.T, files fstest.MapFS, target string) (*httptest.ResponseRecorder, string) {
	t.Helper()
	return serveMethod(t, files, http.MethodGet, target)
}

func serveMethod(t *testing.T, files fstest.MapFS, method, target string) (*httptest.ResponseRecorder, string) {
	t.Helper()
	logs := &bytes.Buffer{}
	h := handler(files, slog.New(slog.NewTextHandler(logs, nil)))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
	return rec, logs.String()
}

var built = fstest.MapFS{
	"dist/.gitkeep":             {},
	"dist/ui/index.html":        {Data: []byte("<!doctype html><title>arrhub</title>")},
	"dist/ui/assets/index-a.js": {Data: []byte("console.log(1)")},
}

func TestIndexIsServedWithoutCaching(t *testing.T) {
	rec, logs := serve(t, built, "/")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "<title>arrhub</title>") {
		t.Fatalf("GET / = %d %q", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
		t.Errorf("Content-Type = %q", ct)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
		t.Errorf("Cache-Control = %q, want no-cache", cc)
	}
	if logs != "" {
		t.Errorf("unexpected log: %s", logs)
	}
}

func TestAssetsAreCachedForever(t *testing.T) {
	rec, _ := serve(t, built, "/assets/index-a.js")
	if rec.Code != http.StatusOK || rec.Body.String() != "console.log(1)" {
		t.Fatalf("GET asset = %d %q", rec.Code, rec.Body.String())
	}
	if cc := rec.Header().Get("Cache-Control"); !strings.Contains(cc, "immutable") || !strings.Contains(cc, "max-age=31536000") {
		t.Errorf("Cache-Control = %q", cc)
	}
}

func TestUnknownFilesAre404(t *testing.T) {
	for _, p := range []string{"/nothing", "/assets/missing.js", "/.gitkeep", "/assets/", "/assets"} {
		if rec, _ := serve(t, built, p); rec.Code != http.StatusNotFound {
			t.Errorf("GET %s = %d, want 404", p, rec.Code)
		}
	}
}

func TestOnlyGetAndHeadAreAllowed(t *testing.T) {
	if rec, _ := serveMethod(t, built, http.MethodHead, "/"); rec.Code != http.StatusOK {
		t.Errorf("HEAD / = %d, want 200", rec.Code)
	}
	for _, m := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		rec, _ := serveMethod(t, built, m, "/")
		if rec.Code != http.StatusMethodNotAllowed || rec.Header().Get("Allow") != "GET, HEAD" {
			t.Errorf("%s / = %d, Allow %q, want 405 with GET, HEAD", m, rec.Code, rec.Header().Get("Allow"))
		}
	}
}

func TestMissingBuildExplainsWhatToDo(t *testing.T) {
	rec, logs := serve(t, fstest.MapFS{"dist/.gitkeep": {}}, "/")
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("GET / = %d, want 503", rec.Code)
	}
	for _, out := range []string{rec.Body.String(), logs} {
		if !strings.Contains(out, "npm run build") {
			t.Errorf("missing hint on how to build the interface: %q", out)
		}
	}
}

func TestEmbeddedFilesAreUsed(t *testing.T) {
	if _, err := files.Open("dist/.gitkeep"); err != nil {
		t.Fatalf("embedded files lack dist/.gitkeep: %v", err)
	}
}
