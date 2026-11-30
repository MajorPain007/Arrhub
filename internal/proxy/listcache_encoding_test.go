package proxy_test

import (
	"compress/gzip"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestLibraryListIsKeptWhenTheBrowserAlsoOffersBrotli(t *testing.T) {
	var slow atomic.Bool
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		if slow.Load() {
			time.Sleep(2 * time.Second)
		}
		w.Header().Set("Content-Type", "application/json")
		ae := r.Header.Get("Accept-Encoding")
		switch {
		case strings.Contains(ae, "br"):
			w.Header().Set("Content-Encoding", "br")
			_, _ = io.WriteString(w, "not really brotli")
		case strings.Contains(ae, "gzip"):
			w.Header().Set("Content-Encoding", "gzip")
			zw := gzip.NewWriter(w)
			_, _ = io.WriteString(zw, `[{"title":"old"}]`)
			_ = zw.Close()
		default:
			_, _ = io.WriteString(w, `[{"title":"old"}]`)
		}
	})
	e := lcNewEnv(t, instance("sonarr", "sonarr", u.URL, sonarrKey))
	get := func() (string, time.Duration) {
		start := time.Now()
		rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil, withHeader("X-Arrhub", "1"), withHeader("Accept-Encoding", "gzip, deflate, br, zstd"))
		took := time.Since(start)
		if rec.Header().Get("Content-Encoding") != "gzip" {
			t.Fatalf("Content-Encoding = %q, want gzip", rec.Header().Get("Content-Encoding"))
		}
		zr, err := gzip.NewReader(rec.Body)
		if err != nil {
			t.Fatalf("answer is not gzip: %v", err)
		}
		b, _ := io.ReadAll(zr)
		return string(b), took
	}
	if body, _ := get(); body != `[{"title":"old"}]` {
		t.Fatalf("first answer = %q", body)
	}
	slow.Store(true)
	if body, took := get(); body != `[{"title":"old"}]` || took > 300*time.Millisecond {
		t.Errorf("second answer = %q after %v, want the list from memory at once", body, took)
	}
}
