package proxy_test

import (
	"net/http"
	"strings"
	"testing"
)

const sabFeedSecretURL = "https://idx.example/rss?t=5000&r=" + sabRSSKey

func TestSabnzbdRSSFeedUriAsListIsHidden(t *testing.T) {
	_, body := sabGetJSON(t, `{"config":{"rss":[{"name":"Feed","uri":["`+sabFeedSecretURL+`"],"cat":"tv"},{"name":"Plain","uri":["https://idx.example/rss?t=1"]}]}}`)
	if strings.Contains(body, sabRSSKey) {
		t.Fatalf("secret still in the answer: %s", body)
	}
	if !strings.Contains(body, `"uri":["(hidden)"]`) && !strings.Contains(body, `"uri": ["(hidden)"]`) {
		t.Errorf("uri list not hidden: %s", body)
	}
	if !strings.Contains(body, "https://idx.example/rss?t=1") {
		t.Errorf("plain feed changed: %s", body)
	}
}

func TestSabnzbdRSSFeedUriElementAndFieldAreHidden(t *testing.T) {
	cases := map[string]string{
		"text/xml":       `<config><rss><uri>` + sabFeedSecretURL + `</uri></rss></config>`,
		"text/xml items": `<config><rss><uri><item>` + sabFeedSecretURL + `</item></uri></rss></config>`,
		"text/html cell": `<table><tr><td colspan="2"><div>` + sabFeedSecretURL + `</div></td></tr></table>`,
		"text/html":      `<input type="hidden" name="uri" value="` + sabFeedSecretURL + `" /><input name="cat" value="tv" />`,
	}
	for ct, page := range cases {
		t.Run(ct, func(t *testing.T) {
			e, _ := sabServe(t, ct, page)
			e.secrets = append(e.secrets, sabRSSKey)
			rec := e.do(http.MethodGet, "/api/i/sab/config/rss/", nil)
			if strings.Contains(rec.Body.String(), sabRSSKey) {
				t.Errorf("secret still in the answer: %s", rec.Body.String())
			}
			if !strings.Contains(rec.Body.String(), "(hidden)") {
				t.Errorf("nothing hidden: %s", rec.Body.String())
			}
		})
	}
}

func TestSabnzbdPlaceholderForRSSFeedKeptAsList(t *testing.T) {
	u := sabStoreUpstream(t, sabStore{config: `{"config":{"rss":[{"name":"Feed","uri":["` + sabRSSStore + `"]}]}}`})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	e.secrets = append(e.secrets, "GEHEIM")
	rec := e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=rss&name=Feed&uri=(hidden)&output=json", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
	}
	set := sabSetUpstream(u)
	if len(set) != 1 || sabParams(t, set[0]).Get("uri") != sabRSSStore {
		t.Errorf("forwarded = %v", set)
	}
}

func TestSabnzbdPlaceholderUsesOnlyTheExactKeywordSpelling(t *testing.T) {
	u := sabStoreUpstream(t, sabStore{config: `{"config":{"pushover":{"pushover_device":"phone","pushover_token":"` + sabSecret + `"}}}`})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	e.secrets = append(e.secrets, sabSecret)
	e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=pushover&keyword=pushover_device&KEYWORD=pushover_token&value=(hidden)&output=json", nil)
	for _, r := range sabSetUpstream(u) {
		if sabParams(t, r).Get("value") == sabSecret {
			t.Errorf("the token reached another field: %s", r.rawQuery)
		}
	}
}

func TestSabnzbdPlaceholderWithTwoKeywordsIsRefused(t *testing.T) {
	u := sabStoreUpstream(t, sabStore{config: `{"config":{"prowl":{"prowl_apikey":"x"}}}`})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	rec := e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&keyword=prowl_cats&value=(hidden)", nil)
	if rec.Code != http.StatusBadRequest {
		t.Errorf("status = %d, want 400", rec.Code)
	}
	if len(sabSetUpstream(u)) != 0 {
		t.Errorf("set_config was forwarded")
	}
}

func TestSabnzbdNotifyPageKeepsEnableCheckboxesAndUnquotedValues(t *testing.T) {
	page := `<input type="checkbox" name="apprise_target_complete_enable" id="apprise_target_complete_enable" value="1" checked />` +
		`<input type=password name=email_pwd value=` + sabSecret + ` />`
	e, _ := sabServe(t, "text/html", page)
	e.secrets = append(e.secrets, sabSecret)
	rec := e.do(http.MethodGet, "/api/i/sab/config/notify/", nil)
	got := rec.Body.String()
	if strings.Contains(got, sabSecret) {
		t.Errorf("secret still in the page: %s", got)
	}
	if !strings.Contains(got, `id="apprise_target_complete_enable" value="1"`) {
		t.Errorf("enable checkbox changed: %s", got)
	}
}

func TestSabnzbdSaveSpecialIsRejected(t *testing.T) {
	for _, p := range []string{"config/special/saveSpecial", "config/special/SAVESPECIAL"} {
		u := newUpstream(t, nil)
		e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
		rec := e.do(http.MethodPost, "/api/i/sab/"+p, strings.NewReader("url_base=/x"), withHeader("Content-Type", "application/x-www-form-urlencoded"))
		if rec.Code != http.StatusForbidden || u.count() != 0 {
			t.Errorf("%s: status = %d, upstream requests = %d", p, rec.Code, u.count())
		}
	}
}

func TestSabnzbdProxyUrlWithLoginIsHidden(t *testing.T) {
	_, body := sabGetJSON(t, `{"config":{"misc":{"socks5_proxy_url":"socks5://user:`+sabSecret+`@proxy.example:1080"}}}`)
	if strings.Contains(body, sabSecret) || !strings.Contains(body, sabHidden) {
		t.Errorf("proxy url not hidden: %s", body)
	}
}

func TestSabnzbdFormsInOtherCharsetsAndOddPartsAreRefused(t *testing.T) {
	multi := func(head string) string {
		return "--b\r\n" + head + "\r\n\r\nport\r\n--b--\r\n"
	}
	cases := map[string][2]string{
		"utf16 urlencoded":  {"application/x-www-form-urlencoded; charset=utf-16le", "mode=set_config"},
		"utf16 multipart":   {"multipart/form-data; boundary=b; charset=utf-16le", multi(`Content-Disposition: form-data; name="keyword"`)},
		"attachment part":   {"multipart/form-data; boundary=b", multi(`Content-Disposition: attachment; name="keyword"`)},
		"two dispositions":  {"multipart/form-data; boundary=b", multi("Content-Disposition: form-data; name=\"x\"\r\nContent-Disposition: form-data; name=\"keyword\"")},
		"two content types": {"multipart/form-data; boundary=b", multi("Content-Disposition: form-data; name=\"keyword\"\r\nContent-Type: text/plain\r\nContent-Type: text/plain; charset=utf-16le")},
		"part with charset": {"multipart/form-data; boundary=b", multi("Content-Disposition: form-data; name=\"keyword\"\r\nContent-Type: text/plain; charset=utf-16le")},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(http.MethodPost, "/api/i/sab/api?mode=set_config&section=misc", strings.NewReader(c[1]), withHeader("Content-Type", c[0]))
			if rec.Code != http.StatusBadRequest || u.count() != 0 {
				t.Errorf("status = %d, upstream requests = %d", rec.Code, u.count())
			}
		})
	}
}

func TestSabnzbdPlaceholderForRSSFeedWithTwoUrlsIsJoinedWithoutQuotes(t *testing.T) {
	u := sabStoreUpstream(t, sabStore{config: `{"config":{"rss":[{"name":"Feed","uri":["https://a.example/x","https://b.example/y"]}]}}`})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=rss&name=Feed&uri=(hidden)&output=json", nil)
	set := sabSetUpstream(u)
	if len(set) != 1 || sabParams(t, set[0]).Get("uri") != "https://a.example/x,https://b.example/y" {
		t.Errorf("forwarded = %v", set)
	}
}
