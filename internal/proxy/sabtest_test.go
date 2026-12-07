package proxy_test

import (
	"net/http"
	"strings"
	"testing"
)

const sabNotifyStore = `{"config":{"misc":{"email_server":"smtp.example","api_key":"` + sabKey + `"},"prowl":{"prowl_apikey":"PROWL-REAL-1"},"pushover":{"pushover_token":"PO-TOKEN-1","pushover_userkey":"PO-USER-1","pushover_device":"phone"},"apprise":{"apprise_urls":"mailto://real","apprise_target_complete":"json://target"},"categories":[{"name":"*"}]}}`

func TestSabnzbdNotificationTestGetsTheSavedSecretsForPlaceholders(t *testing.T) {
	cases := []struct {
		name, query string
		want        map[string]string
	}{
		{"prowl", "mode=test_prowl&prowl_apikey=(hidden)&prowl_enable=1", map[string]string{"prowl_apikey": "PROWL-REAL-1", "prowl_enable": "1"}},
		{"pushover", "mode=test_pushover&pushover_token=(hidden)&pushover_userkey=(hidden)&pushover_device=tablet", map[string]string{"pushover_token": "PO-TOKEN-1", "pushover_userkey": "PO-USER-1", "pushover_device": "tablet"}},
		{"apprise", "mode=test_apprise&apprise_urls=(hidden)&apprise_target_complete=(hidden)", map[string]string{"apprise_urls": "mailto://real", "apprise_target_complete": "json://target"}},
		{"typed value", "mode=test_prowl&prowl_apikey=typed", map[string]string{"prowl_apikey": "typed"}},
		{"mode in capitals", "mode=TEST_prowl&prowl_apikey=(hidden)", map[string]string{"prowl_apikey": "PROWL-REAL-1"}},
		{"mode with spaces", "mode=%20test_prowl%20&prowl_apikey=(hidden)", map[string]string{"prowl_apikey": "PROWL-REAL-1"}},
		{"section of another service", "mode=test_prowl&section=misc&prowl_apikey=(hidden)", map[string]string{"prowl_apikey": "PROWL-REAL-1"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: sabNotifyStore})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			if rec := e.do(http.MethodGet, "/api/i/sab/api?output=json&"+c.query, nil); rec.Code != http.StatusOK {
				t.Fatalf("status = %d: %s", rec.Code, rec.Body)
			}
			sent := sabSetUpstream(u)
			if len(sent) != 1 {
				t.Fatalf("test requests = %d, want 1", len(sent))
			}
			q := sabParams(t, sent[0])
			for k, v := range c.want {
				if q.Get(k) != v {
					t.Errorf("%s = %q, want %q", k, q.Get(k), v)
				}
			}
			if strings.Contains(sent[0].rawQuery+string(sent[0].body), "hidden") {
				t.Errorf("SABnzbd saw the placeholder: %s %s", sent[0].rawQuery, sent[0].body)
			}
		})
	}
}

func TestSabnzbdNotificationTestRestoresOnlyNotificationSecrets(t *testing.T) {
	for _, query := range []string{
		"mode=test_email&email_server=(hidden)",
		"mode=test_prowl&prowl_apikey=x&api_key=(hidden)",
		"mode=test_prowl&prowl_apikey=x&pushover_device=(hidden)",
		"mode=test_prowl&prowl_apikey=x&xprowl_apikey=(hidden)&prowl_apikey_x=(hidden)",
	} {
		t.Run(query, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: sabNotifyStore})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			if rec := e.do(http.MethodGet, "/api/i/sab/api?output=json&"+query, nil); rec.Code != http.StatusOK {
				t.Errorf("status = %d, want 200: a placeholder in a field that is no notification secret stays as it is", rec.Code)
			}
			for _, s := range sabSetUpstream(u) {
				if strings.Contains(s.rawQuery+string(s.body), "smtp.example") || strings.Contains(s.rawQuery+string(s.body), "=phone") || strings.Count(s.rawQuery+string(s.body), sabKey) > 1 || strings.Contains(s.rawQuery+string(s.body), "PROWL-REAL-1") {
					t.Errorf("a value that is no notification secret was filled in: %s %s", s.rawQuery, s.body)
				}
			}
		})
	}
}

func TestSabnzbdNotificationTestWithUnknownSecretIsRejected(t *testing.T) {
	u := sabStoreUpstream(t, sabStore{config: `{"config":{"prowl":{"prowl_enable":0}}}`})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	if rec := e.do(http.MethodGet, "/api/i/sab/api?output=json&mode=test_prowl&prowl_apikey=(hidden)", nil); rec.Code != http.StatusBadRequest {
		t.Errorf("status = %d, want 400", rec.Code)
	}
	if n := len(sabSetUpstream(u)); n != 0 {
		t.Errorf("test was sent %d times, want 0", n)
	}
}
