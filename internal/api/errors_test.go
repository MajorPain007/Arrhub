package api_test

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

type connCase struct {
	name string
	url  func(t *testing.T) string
	want []string
	wait time.Duration
}

func connCases() []connCase {
	return []connCase{
		{"dns", func(*testing.T) string { return "http://arrhub-test-nohost.invalid:8989" }, []string{"cannot be resolved", "arrhub-test-nohost.invalid"}, 0},
		{"refused", closedURL, []string{"connection refused"}, 0},
		{"timeout", hangingURL, []string{"no answer"}, 200 * time.Millisecond},
		{"tls on plain http", func(t *testing.T) string {
			u := newUpstream(t, versionHandler)
			return strings.Replace(u.URL, "http://", "https://", 1)
		}, []string{"TLS"}, 0},
		{"tls untrusted certificate", func(t *testing.T) string {
			s := httptest.NewTLSServer(http.HandlerFunc(versionHandler))
			t.Cleanup(s.Close)
			return s.URL
		}, []string{"TLS"}, 0},
	}
}

func TestDiagConnectionErrorsArePlainWithDetail(t *testing.T) {
	for _, c := range connCases() {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			e := newEnv(t, envInstance("one", "sonarr", c.url(t), sonarrKey)...)
			if c.wait > 0 {
				ctx, cancel := context.WithTimeout(context.Background(), c.wait)
				t.Cleanup(cancel)
				e.ctx = ctx
			}
			got := e.diagInstance("one")
			msg, _ := got["error"].(string)
			detail, ok := got["detail"].(string)
			if !ok {
				t.Fatalf("%s: diag instance has no string field detail: %v", c.name, got)
			}
			if got["reachable"] != false {
				t.Errorf("%s: reachable = %v, want false", c.name, got["reachable"])
			}
			for _, w := range append(c.want, "check") {
				if !strings.Contains(msg, w) {
					t.Errorf("%s: error = %q, want it to contain %q", c.name, msg, w)
				}
			}
			for _, raw := range []string{"dial tcp", "lookup "} {
				if strings.Contains(msg, raw) {
					t.Errorf("%s: error = %q contains raw Go fragment %q", c.name, msg, raw)
				}
			}
			if detail == "" || detail == msg {
				t.Errorf("%s: detail = %q, want non-empty and different from error %q", c.name, detail, msg)
			}
			if detail != "" && !strings.Contains(e.logs.String(), "instance check failed") {
				t.Errorf("%s: log has no \"instance check failed\": %s", c.name, e.logs.String())
			}
			if q := strings.Trim(strconv.Quote(detail), `"`); detail != "" && !strings.Contains(e.logs.String(), q) {
				t.Errorf("%s: log does not contain the raw detail %q: %s", c.name, detail, e.logs.String())
			}
		})
	}
}

func TestDiagBadAnswerErrorsArePlainWithDetail(t *testing.T) {
	status := func(code int) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(code) }
	}
	cases := []struct {
		name       string
		handler    http.HandlerFunc
		want       []string
		wantDetail string
	}{
		{"401", unauthorizedHandler, []string{"API key"}, "401"},
		{"403", status(http.StatusForbidden), []string{"API key"}, "403"},
		{"404", status(http.StatusNotFound), []string{"URL base"}, "404"},
		{"500", status(http.StatusInternalServerError), []string{"500"}, "500"},
		{"200 html", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, "<html><body>login</body></html>")
		}, []string{"type", "URL"}, ""},
		{"200 json without version", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"name":"x"}`)
		}, []string{"type", "URL"}, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := newUpstream(t, c.handler)
			e := newEnv(t, envInstance("one", "sonarr", u.URL, sonarrKey)...)
			got := e.diagInstance("one")
			msg, _ := got["error"].(string)
			detail, ok := got["detail"].(string)
			if !ok {
				t.Fatalf("%s: diag instance has no string field detail: %v", c.name, got)
			}
			if got["reachable"] != false {
				t.Errorf("%s: reachable = %v, want false", c.name, got["reachable"])
			}
			for _, w := range append(c.want, "check") {
				if !strings.Contains(msg, w) {
					t.Errorf("%s: error = %q, want it to contain %q", c.name, msg, w)
				}
			}
			if !strings.Contains(detail, c.wantDetail) || detail == "" || detail == msg {
				t.Errorf("%s: detail = %q, want non-empty, different from error %q, containing %q", c.name, detail, msg, c.wantDetail)
			}
			if c.wantDetail != "" && !strings.Contains(e.logs.String(), detail) {
				t.Errorf("%s: log does not contain the detail %q: %s", c.name, detail, e.logs.String())
			}
		})
	}
}

func TestDiagReachableHasEmptyErrorAndDetail(t *testing.T) {
	u := newUpstream(t, versionHandler)
	e := newEnv(t, envInstance("one", "sonarr", u.URL, sonarrKey)...)
	got := e.diagInstance("one")
	if d, ok := got["detail"].(string); !ok || d != "" {
		t.Errorf("detail = %v, want empty string field", got["detail"])
	}
	if got["error"] != "" {
		t.Errorf("error = %v, want empty", got["error"])
	}
}
