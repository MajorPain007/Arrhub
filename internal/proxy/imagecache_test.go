package proxy_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

const coverModified = "Wed, 16 Sep 2026 16:37:35 GMT"

func coverApp(t *testing.T) *upstream {
	return newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "max-age=31536000, public")
		if r.URL.Path == "/MediaCover/9/poster-250.jpg" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Last-Modified", coverModified)
		w.Header().Set("ETag", `"cover-1"`)
		_, _ = w.Write([]byte("\xff\xd8jpeg"))
	})
}

func TestMediaCoversAreCachedPrivatelyByVersion(t *testing.T) {
	for _, c := range []struct{ typ, path, cache string }{
		{"sonarr", "MediaCover/1/poster-250.jpg?lastWrite=638123", "private, max-age=31536000, immutable"},
		{"radarr", "MediaCover/1/poster-250.jpg?h=ab12cd", "private, max-age=31536000, immutable"},
		{"sonarr", "MediaCoverProxy/0a1b2c/poster.jpg", "private, max-age=31536000, immutable"},
		{"sonarr", "MediaCover/1/poster-250.jpg", "private, max-age=3600"},
		{"radarr", "MediaCover/1/fanart.jpg?lastWrite=", "private, max-age=3600"},
	} {
		t.Run(c.typ+" "+c.path, func(t *testing.T) {
			e := newEnv(t, instance("x", c.typ, coverApp(t).URL, sonarrKey))
			rec := e.do(http.MethodGet, "/api/i/x/"+c.path, nil)
			if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != c.cache {
				t.Errorf("status %d, Cache-Control %q, want 200 and %q", rec.Code, rec.Header().Get("Cache-Control"), c.cache)
			}
			if rec.Header().Get("Last-Modified") != coverModified || rec.Header().Get("ETag") != `"cover-1"` {
				t.Errorf("Last-Modified %q, ETag %q, want those of the app", rec.Header().Get("Last-Modified"), rec.Header().Get("ETag"))
			}
		})
	}
}

func TestMediaCoverUnchangedSinceIsNotModified(t *testing.T) {
	for _, c := range []struct {
		since  string
		status int
	}{
		{coverModified, http.StatusNotModified},
		{"Thu, 17 Sep 2026 00:00:00 GMT", http.StatusNotModified},
		{"Tue, 15 Sep 2026 00:00:00 GMT", http.StatusOK},
		{"not a date", http.StatusOK},
	} {
		t.Run(c.since, func(t *testing.T) {
			e := newEnv(t, instance("x", "sonarr", coverApp(t).URL, sonarrKey))
			rec := e.do(http.MethodGet, "/api/i/x/MediaCover/1/poster-250.jpg", nil, withHeader("If-Modified-Since", c.since))
			if rec.Code != c.status {
				t.Fatalf("status = %d, want %d", rec.Code, c.status)
			}
			if c.status == http.StatusNotModified && (rec.Body.Len() != 0 || rec.Header().Get("Cache-Control") != "private, max-age=3600") {
				t.Errorf("304 with %d bytes and Cache-Control %q, want no body and the short cache", rec.Body.Len(), rec.Header().Get("Cache-Control"))
			}
		})
	}
}

func TestMissingCoverIsNotCachedAndOtherAnswersKeepTheirHeader(t *testing.T) {
	for _, c := range []struct{ typ, path, cache string }{
		{"sonarr", "MediaCover/9/poster-250.jpg", ""},
		{"sonarr", "api/v3/series/1", "max-age=31536000, public"},
		{"prowlarr", "MediaCover/1/poster-250.jpg", "max-age=31536000, public"},
	} {
		t.Run(c.typ+" "+c.path, func(t *testing.T) {
			e := newEnv(t, instance("x", c.typ, coverApp(t).URL, sonarrKey))
			if cc := e.do(http.MethodGet, "/api/i/x/"+c.path, nil).Header().Get("Cache-Control"); cc != c.cache {
				t.Errorf("Cache-Control = %q, want %q", cc, c.cache)
			}
		})
	}
}

func TestApiPathBehindMediaCoverDotDotGetsNoCoverCache(t *testing.T) {
	e := newEnv(t, instance("x", "sonarr", coverApp(t).URL, sonarrKey))
	if cc := e.do(http.MethodGet, "/api/i/x/MediaCover/../api/v3/series", nil).Header().Get("Cache-Control"); cc != "max-age=31536000, public" {
		t.Errorf("Cache-Control = %q, want the header of the app unchanged", cc)
	}
}

func TestMediaCoverRevalidationOverARealServer(t *testing.T) {
	e := newEnv(t, instance("x", "sonarr", coverApp(t).URL, sonarrKey))
	srv := httptest.NewServer(e.p)
	t.Cleanup(srv.Close)
	for _, c := range []struct {
		method, path, ifNoneMatch string
		status                    int
		cache                     string
	}{
		{http.MethodGet, "MediaCover/1/poster-250.jpg", "", http.StatusNotModified, "private, max-age=3600"},
		{http.MethodHead, "MediaCover/1/poster-250.jpg", "", http.StatusNotModified, "private, max-age=3600"},
		{http.MethodGet, "MediaCover/1/poster-250.jpg", `"other"`, http.StatusOK, "private, max-age=3600"},
		{http.MethodPost, "MediaCover/1/poster-250.jpg", "", http.StatusOK, "max-age=31536000, public"},
		{http.MethodGet, "MediaCoverProxy/../MediaCover/1/poster-250.jpg", "", http.StatusNotModified, "private, max-age=3600"},
	} {
		t.Run(c.method+" "+c.path+" "+c.ifNoneMatch, func(t *testing.T) {
			req, err := http.NewRequest(c.method, srv.URL+"/api/i/x/"+c.path, nil)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("If-Modified-Since", coverModified)
			if c.ifNoneMatch != "" {
				req.Header.Set("If-None-Match", c.ifNoneMatch)
			}
			resp, err := srv.Client().Do(req)
			if err != nil {
				t.Fatalf("request failed: %v", err)
			}
			defer func() { _ = resp.Body.Close() }()
			body, err := io.ReadAll(resp.Body)
			if err != nil {
				t.Fatalf("reading the answer failed: %v", err)
			}
			if resp.StatusCode != c.status || resp.Header.Get("Cache-Control") != c.cache {
				t.Errorf("status %d, Cache-Control %q, want %d and %q", resp.StatusCode, resp.Header.Get("Cache-Control"), c.status, c.cache)
			}
			if c.status == http.StatusNotModified && len(body) != 0 {
				t.Errorf("304 carries %d bytes", len(body))
			}
		})
	}
}
