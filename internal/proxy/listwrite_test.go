package proxy_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestAListReadBeforeAWriteIsNotKeptAfterIt(t *testing.T) {
	var deleted atomic.Bool
	reading := make(chan struct{})
	release := make(chan struct{})
	var n atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodDelete {
			deleted.Store(true)
			_, _ = w.Write([]byte("{}"))
			return
		}
		body := lcOld
		if deleted.Load() {
			body = lcNew
		}
		if n.Add(1) == 1 {
			close(reading)
			<-release
		}
		_, _ = w.Write([]byte(body))
	}))
	defer srv.Close()
	e := lcNewEnv(t, config.Instance{ID: "sonarr", Type: "sonarr", Name: "S", URL: srv.URL, APIKey: sonarrKey})
	done := make(chan struct{})
	go func() { e.do("GET", "/api/i/sonarr/api/v3/series", nil); close(done) }()
	<-reading
	if c := e.do("DELETE", "/api/i/sonarr/api/v3/series/1", nil).Code; c != 200 {
		t.Fatal(c)
	}
	close(release)
	<-done
	got := e.do("GET", "/api/i/sonarr/api/v3/series", nil).Body.String()
	if strings.Contains(got, "old") {
		t.Fatalf("after DELETE the list still comes from memory with the old state: %s", got)
	}
}
