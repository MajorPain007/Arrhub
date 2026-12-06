package proxy_test

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

type failingReader struct{}

func (failingReader) Read([]byte) (int, error) { return 0, errors.New("connection reset") }

func TestCheckedBodiesOver10MBOrUnreadableAreRejected(t *testing.T) {
	big := append([]byte(`{"name":"`), bytes.Repeat([]byte{'a'}, bodyLimit)...)
	for _, c := range []struct{ typ, path string }{
		{"sonarr", "api/v3/command"},
		{"sonarr", "api/v3/config/host"},
		{"sonarr", "api/v3/release"},
		{"sabnzbd", "api"},
	} {
		for _, b := range []struct {
			name   string
			body   func() io.Reader
			status int
			msg    string
		}{
			{"chunked over 10 MB", func() io.Reader { return unknownLength{bytes.NewReader(big)} }, http.StatusRequestEntityTooLarge, "10 MB"},
			{"read error", func() io.Reader { return failingReader{} }, http.StatusBadRequest, "cannot be read"},
		} {
			t.Run(c.typ+" "+c.path+" "+b.name, func(t *testing.T) {
				u := newUpstream(t, nil)
				e := newEnv(t, instance("x", c.typ, u.URL, sonarrKey))
				rec := e.do(http.MethodPost, "/api/i/x/"+c.path, b.body(), withHeader("Content-Type", "application/json"))
				if msg := jsonError(t, rec, b.status); !strings.Contains(msg, b.msg) {
					t.Errorf("error = %q, want it to mention %q", msg, b.msg)
				}
				if n := u.count(); n != 0 {
					t.Errorf("upstream got %d requests, want none", n)
				}
			})
		}
	}
}
