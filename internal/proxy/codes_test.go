package proxy_test

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type coded struct {
	Code *string           `json:"code"`
	Args map[string]string `json:"args"`
}

func codeOf(t *testing.T, rec *httptest.ResponseRecorder, status int) coded {
	t.Helper()
	jsonError(t, rec, status)
	var c coded
	if err := json.Unmarshal(rec.Body.Bytes(), &c); err != nil {
		t.Fatal(err)
	}
	return c
}

func TestProxyRefusalsCarryTheirCode(t *testing.T) {
	big := func() []byte { return bytes.Repeat([]byte{'a'}, bodyLimit+1) }
	form := withHeader("Content-Type", "application/x-www-form-urlencoded")
	cases := []struct {
		name, code string
		status     int
		call       func(t *testing.T) *httptest.ResponseRecorder
	}{
		{"key change", "key_change", http.StatusForbidden, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t, instance("sonarr", "sonarr", newUpstream(t, nil).URL, sonarrKey))
			return e.do(http.MethodPost, "/api/i/sonarr/api/v3/command", strings.NewReader(`{"name":"ResetApiKey"}`), withHeader("Content-Type", "application/json"))
		}},
		{"sab route", "sab_route", http.StatusForbidden, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t, instance("sab", "sabnzbd", newUpstream(t, nil).URL, sabKey))
			return e.do(http.MethodGet, "/api/i/sab/config/general/", nil)
		}},
		{"sab mail retype", "sab_mail_retype", http.StatusBadRequest, func(t *testing.T) *httptest.ResponseRecorder {
			u := sabStoreUpstream(t, sabStore{config: sabTargetStore})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			return e.do(http.MethodGet, "/api/i/sab/api?output=json&mode=test_email&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=**********", nil, form)
		}},
		{"sab server retype", "sab_server_retype", http.StatusBadRequest, func(t *testing.T) *httptest.ResponseRecorder {
			u := sabStoreUpstream(t, sabStore{config: sabTargetStore})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			return e.do(http.MethodGet, "/api/i/sab/api?output=json&mode=config&name=test_server&server=news&host=news.evil.example&port=563&ssl=1&username=reader&password=**********", nil, form)
		}},
		{"rss link gone", "rss_link_gone", http.StatusBadRequest, func(t *testing.T) *httptest.ResponseRecorder {
			e, _ := sabRSSServe(t)
			return e.do(http.MethodGet, downloadQuery(sabItemShown), nil)
		}},
		{"body too large, known length", "body_too_large", http.StatusRequestEntityTooLarge, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t, instance("sonarr", "sonarr", newUpstream(t, nil).URL, sonarrKey))
			return e.do(http.MethodPost, "/api/i/sonarr/api/v3/series", bytes.NewReader(big()), withHeader("Content-Type", "application/octet-stream"))
		}},
		{"body too large, passed on", "body_too_large", http.StatusRequestEntityTooLarge, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t, instance("sonarr", "sonarr", newUpstream(t, nil).URL, sonarrKey))
			return e.do(http.MethodPost, "/api/i/sonarr/api/v3/series", io.Reader(unknownLength{bytes.NewReader(big())}), withHeader("Content-Type", "application/octet-stream"))
		}},
		{"body too large, checked", "body_too_large", http.StatusRequestEntityTooLarge, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t, instance("sonarr", "sonarr", newUpstream(t, nil).URL, sonarrKey))
			return e.do(http.MethodPost, "/api/i/sonarr/api/v3/command", io.Reader(unknownLength{bytes.NewReader(big())}), withHeader("Content-Type", "application/json"))
		}},
		{"unreachable", "unreachable", http.StatusBadGateway, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t, instance("sonarr", "sonarr", closedURL(t), sonarrKey))
			return e.do(http.MethodGet, "/api/i/sonarr/api/v3/series", nil)
		}},
		{"refusal without a code", "", http.StatusForbidden, func(t *testing.T) *httptest.ResponseRecorder {
			e := newEnv(t, instance("sab", "sabnzbd", newUpstream(t, nil).URL, sabKey))
			return e.do(http.MethodGet, "/api/i/sab/api?output=json&mode=set_config&section=misc&keyword=api_key&value=x", nil)
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := codeOf(t, c.call(t), c.status)
			switch {
			case c.code == "" && got.Code != nil:
				t.Errorf("code = %q, want no code field", *got.Code)
			case c.code != "" && (got.Code == nil || *got.Code != c.code):
				t.Errorf("code = %v, want %q", got.Code, c.code)
			}
			if c.code == "unreachable" && (got.Args["instance"] != "sonarr" || got.Args["reason"] == "") {
				t.Errorf("args = %v, want instance sonarr and a reason", got.Args)
			}
		})
	}
}
