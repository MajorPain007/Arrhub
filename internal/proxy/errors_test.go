package proxy_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestUnreachableErrorsArePlainWithDetail(t *testing.T) {
	cases := []struct {
		name string
		url  func(t *testing.T) string
		want []string
		wait time.Duration
	}{
		{"dns", func(*testing.T) string { return "http://arrhub-test-nohost.invalid:8989" }, []string{"cannot be resolved", "arrhub-test-nohost.invalid"}, 0},
		{"refused", closedURL, []string{"connection refused"}, 0},
		{"timeout", hangingURL, []string{"no answer"}, 200 * time.Millisecond},
		{"tls on plain http", func(t *testing.T) string {
			u := newUpstream(t, nil)
			return strings.Replace(u.URL, "http://", "https://", 1)
		}, []string{"TLS"}, 0},
		{"tls untrusted certificate", func(t *testing.T) string {
			s := httptest.NewTLSServer(http.NotFoundHandler())
			t.Cleanup(s.Close)
			return s.URL
		}, []string{"TLS"}, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			e := newEnv(t, instance("sonarr", "sonarr", c.url(t), sonarrKey))
			var opts []func(*http.Request)
			if c.wait > 0 {
				opts = append(opts, withDeadline(t, c.wait))
			}
			rec := e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil, opts...)
			msg := jsonError(t, rec, http.StatusBadGateway)
			var out struct {
				Detail *string `json:"detail"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
				t.Fatalf("%s: body is not JSON: %v", c.name, err)
			}
			if out.Detail == nil {
				t.Fatalf("%s: body has no detail field: %s", c.name, rec.Body.String())
			}
			detail := *out.Detail
			rest, ok := strings.CutPrefix(msg, "sonarr unreachable: ")
			if !ok {
				t.Fatalf("%s: error = %q, want prefix \"sonarr unreachable: \"", c.name, msg)
			}
			for _, w := range append(c.want, "check") {
				if !strings.Contains(rest, w) {
					t.Errorf("%s: error = %q, want it to contain %q", c.name, rest, w)
				}
			}
			for _, raw := range []string{"dial tcp", "lookup "} {
				if strings.Contains(msg, raw) {
					t.Errorf("%s: error = %q contains raw Go fragment %q", c.name, msg, raw)
				}
			}
			if detail == "" || detail == rest {
				t.Errorf("%s: detail = %q, want non-empty and different from %q", c.name, detail, rest)
			}
			logs := e.logs.String()
			if !strings.Contains(logs, "level=WARN") || !strings.Contains(logs, "sonarr") {
				t.Errorf("%s: log has no WARN line with the instance id: %s", c.name, logs)
			}
			if q := strings.Trim(strconv.Quote(detail), `"`); detail != "" && !strings.Contains(logs, q) {
				t.Errorf("%s: log does not contain the raw detail %q: %s", c.name, detail, logs)
			}
			if strings.Contains(rec.Body.String(), sonarrKey) {
				t.Errorf("%s: 502 body contains the API key", c.name)
			}
		})
	}
}
