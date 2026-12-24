package proxy_test

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/url"
	"strings"
	"testing"
)

var sabLockedKeys = []string{"host", "port", "https_port", "enable_https", "https_cert", "https_key", "https_chain", "api_key", "nzb_key", "username", "password", "url_base", "host_whitelist", "local_ranges", "inet_exposure", "disable_api_key"}

func sabLockedError(t *testing.T, method, target, body, field string) {
	t.Helper()
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	var rec = func() int {
		if body != "" {
			rec := e.do(method, target, strings.NewReader(body), withHeader("Content-Type", "application/x-www-form-urlencoded"))
			if rec.Code == http.StatusForbidden {
				msg := jsonError(t, rec, http.StatusForbidden)
				checkSabLockedMessage(t, msg, field)
			}
			return rec.Code
		}
		rec := e.do(method, target, nil)
		if rec.Code == http.StatusForbidden {
			msg := jsonError(t, rec, http.StatusForbidden)
			checkSabLockedMessage(t, msg, field)
		}
		return rec.Code
	}()
	if rec != http.StatusForbidden {
		t.Errorf("status = %d, want 403", rec)
	}
	if u.count() != 0 {
		t.Errorf("upstream got %d requests", u.count())
	}
}

func checkSabLockedMessage(t *testing.T, msg, field string) {
	t.Helper()
	if field != "" && !strings.Contains(strings.ToLower(msg), strings.ToLower(field)) {
		t.Errorf("message %q does not name %q", msg, field)
	}
	if !strings.Contains(msg, "SABnzbd") {
		t.Errorf("message %q does not say to change it in SABnzbd", msg)
	}
}

func TestSabnzbdLockedMiscFieldsAreRejected(t *testing.T) {
	for _, k := range sabLockedKeys {
		t.Run(k, func(t *testing.T) {
			sabLockedError(t, http.MethodGet, "/api/i/sab/api?mode=set_config&section=misc&keyword="+k+"&value=x&output=json", "", k)
		})
	}
}

func TestSabnzbdLockedFieldSpellingsAreRejected(t *testing.T) {
	cases := []struct{ name, method, target, body string }{
		{"upper case values", http.MethodGet, "/api/i/sab/api?mode=SET_CONFIG&section=MISC&keyword=API_KEY&value=x", ""},
		{"upper case names", http.MethodGet, "/api/i/sab/api?MODE=set_config&SECTION=misc&KEYWORD=api_key&value=x", ""},
		{"form body", http.MethodPost, "/api/i/sab/api", "mode=set_config&section=misc&keyword=password&value=x"},
		{"form body mixed", http.MethodPost, "/api/i/sab/api?mode=set_config", "section=Misc&keyword=Username&value=x"},
		{"semicolon query", http.MethodGet, "/api/i/sab/api?mode=set_config;section=misc;keyword=port;value=1", ""},
		{"semicolon body", http.MethodPost, "/api/i/sab/api", "mode=set_config;section=misc;keyword=host;value=1"},
		{"path case", http.MethodGet, "/api/i/sab/API?mode=set_config&section=misc&keyword=host&value=1", ""},
		{"padded value", http.MethodGet, "/api/i/sab/api?mode=set_config&section=misc&keyword=%20host%20&value=1", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			sabLockedError(t, c.method, c.target, c.body, "")
		})
	}
}

func TestSabnzbdSetConfigDefaultOnLockedFieldIsRejected(t *testing.T) {
	cases := []struct{ name, target string }{
		{"single", "/api/i/sab/api?mode=set_config_default&keyword=api_key"},
		{"repeated", "/api/i/sab/api?mode=set_config_default&keyword=queue_limit&keyword=port"},
		{"repeated first", "/api/i/sab/api?mode=set_config_default&keyword=host&keyword=queue_limit"},
		{"upper", "/api/i/sab/api?mode=SET_CONFIG_DEFAULT&keyword=PASSWORD"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			sabLockedError(t, http.MethodGet, c.target, "", "")
		})
	}
}

func TestSabnzbdOtherKeysPassThrough(t *testing.T) {
	cases := []string{
		"mode=set_config&section=misc&keyword=queue_limit&value=30",
		"mode=set_config&section=prowl&keyword=prowl_enable&value=1",
		"mode=set_config&section=categories&name=port&dir=x",
		"mode=set_config&section=servers&name=host&port=563",
		"mode=set_config&section=rss&name=password&uri=https://x.example/rss",
		"mode=set_config_default&keyword=queue_limit",
		"mode=queue&keyword=port",
	}
	for _, q := range cases {
		t.Run(q, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(http.MethodGet, "/api/i/sab/api?"+q+"&output=json", nil)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
			}
			if u.count() != 1 {
				t.Fatalf("upstream requests = %d, want 1", u.count())
			}
			want, _ := url.ParseQuery(q)
			got, _ := url.ParseQuery(u.last(t).rawQuery)
			for k, v := range want {
				if got.Get(k) != v[0] {
					t.Errorf("%s = %q, want %q", k, got.Get(k), v[0])
				}
			}
		})
	}
}

func TestSabnzbdSaveGeneralIsRejected(t *testing.T) {
	for _, p := range []string{"config/general/saveGeneral", "config/general/savegeneral", "config/general/SAVEGENERAL", "Config/General/SaveGeneral", "config/general/saveGeneral/"} {
		t.Run(p, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(http.MethodPost, "/api/i/sab/"+p, strings.NewReader("host=0.0.0.0&port=8080"), withHeader("Content-Type", "application/x-www-form-urlencoded"))
			msg := jsonError(t, rec, http.StatusForbidden)
			if !strings.Contains(msg, "SABnzbd") {
				t.Errorf("message %q does not say to change it in SABnzbd", msg)
			}
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}

func TestSabnzbdGeneralPageStaysReadable(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		_, _ = w.Write([]byte(`<input id="port" value="8080" />`))
	})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	rec := e.do(http.MethodGet, "/api/i/sab/config/", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `value="8080"`) {
		t.Errorf("status = %d, body %q", rec.Code, rec.Body.String())
	}
}

func TestSabnzbdSpecialPageSavesProtectedSettingsButNoLockedOne(t *testing.T) {
	for _, k := range []string{"url_base", "host_whitelist", "local_ranges", "URL_Base", " local_ranges"} {
		t.Run(k, func(t *testing.T) {
			sabLockedError(t, http.MethodPost, "/api/i/sab/config/special/save", url.Values{"verify_xff_header": {"1"}, k: {"x"}, "csrf_token": {"abc"}}.Encode(), strings.TrimSpace(k))
		})
	}
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	if rec := e.do(http.MethodGet, "/api/i/sab/config/special", nil); rec.Code != http.StatusOK {
		t.Errorf("page status = %d, want 200", rec.Code)
	}
	body := url.Values{"verify_xff_header": {"0"}, "xff_trusted_hosts": {"192.0.2.1"}, "api_warnings": {"1"}, "csrf_token": {"abc"}}.Encode()
	if rec := e.do(http.MethodPost, "/api/i/sab/config/special/save", strings.NewReader(body), withHeader("Content-Type", "application/x-www-form-urlencoded")); rec.Code != http.StatusOK {
		t.Errorf("save status = %d, want 200: %s", rec.Code, rec.Body)
	}
	if u.count() != 2 {
		t.Errorf("upstream requests = %d, want 2", u.count())
	}
}

func TestSabnzbdSpecialPageTakesOnlyAPlainForm(t *testing.T) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	part, _ := mw.CreateFormFile("url_base", "x")
	_, _ = part.Write([]byte("/broken"))
	_ = mw.WriteField("csrf_token", "abc")
	_ = mw.Close()
	for _, c := range []struct{ kind, body string }{
		{mw.FormDataContentType(), buf.String()},
		{"application/json", `{"url_base":"/broken"}`},
		{"text/plain", "url_base=/broken"},
		{"", "url_base=/broken"},
	} {
		t.Run(c.kind, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(http.MethodPost, "/api/i/sab/config/special/save", strings.NewReader(c.body), withHeader("Content-Type", c.kind))
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400: %s", rec.Code, rec.Body)
			}
			if u.count() != 0 {
				t.Errorf("upstream got %d requests", u.count())
			}
		})
	}
}

func TestSabnzbdTakesFilePartsOnlyAsTheNZBOfAddfile(t *testing.T) {
	send := func(fields map[string]string, file string) (int, int) {
		var buf bytes.Buffer
		mw := multipart.NewWriter(&buf)
		for k, v := range fields {
			_ = mw.WriteField(k, v)
		}
		part, _ := mw.CreateFormFile(file, "x.nzb")
		_, _ = part.Write([]byte("<nzb/>"))
		_ = mw.Close()
		u := newUpstream(t, nil)
		e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
		rec := e.do(http.MethodPost, "/api/i/sab/api", &buf, withHeader("Content-Type", mw.FormDataContentType()))
		return rec.Code, u.count()
	}
	for _, c := range []struct {
		fields map[string]string
		file   string
	}{
		{map[string]string{"mode": "set_config", "section": "misc", "value": "x"}, "keyword"},
		{map[string]string{"mode": "config"}, "name"},
		{map[string]string{"section": "misc", "keyword": "local_ranges"}, "mode"},
		{map[string]string{"mode": "addfile"}, "keyword"},
		{map[string]string{"mode": "addfile"}, "Name"},
		{map[string]string{"cat": "tv"}, "name"},
	} {
		if status, n := send(c.fields, c.file); status != http.StatusBadRequest || n != 0 {
			t.Errorf("file part %q with %v: status %d, upstream %d, want 400 and none", c.file, c.fields, status, n)
		}
	}
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	_ = mw.WriteField("mode", "set_config")
	part, _ := mw.CreateFormFile("name", "x.nzb")
	_, _ = part.Write([]byte("<nzb/>"))
	_ = mw.Close()
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	if rec := e.do(http.MethodPost, "/api/i/sab/api?mode=addfile", &buf, withHeader("Content-Type", mw.FormDataContentType())); rec.Code != http.StatusBadRequest || u.count() != 0 {
		t.Errorf("addfile in the query and set_config in the body: status %d, upstream %d, want 400 and none", rec.Code, u.count())
	}
	for _, file := range []string{"name", "nzbfile"} {
		if status, n := send(map[string]string{"mode": "addfile", "cat": "tv"}, file); status != http.StatusOK || n != 1 {
			t.Errorf("NZB in %q: status %d, upstream %d, want 200 and one", file, status, n)
		}
	}
}

func TestConfirmedSabConnectionFieldsReachTheApp(t *testing.T) {
	fixed := map[string]bool{"api_key": true, "nzb_key": true, "local_ranges": true, "inet_exposure": true, "disable_api_key": true}
	for _, k := range sabLockedKeys {
		t.Run(k, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=misc&keyword="+k+"&value=x&output=json", nil, withHeader("X-Arrhub-Confirm", "risky"))
			if fixed[k] {
				if rec.Code != http.StatusForbidden || u.count() != 0 {
					t.Errorf("status = %d with %d requests, want 403 and nothing sent", rec.Code, u.count())
				}
				return
			}
			if rec.Code != http.StatusOK || u.count() != 1 {
				t.Errorf("status = %d with %d requests, want it passed on", rec.Code, u.count())
			}
		})
	}
}

func TestOtherConfirmationValuesDoNotOpenSabFields(t *testing.T) {
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	rec := e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=misc&keyword=port&value=1", nil, withHeader("X-Arrhub-Confirm", "1"))
	if rec.Code != http.StatusForbidden || u.count() != 0 {
		t.Errorf("status = %d with %d requests, want 403 and nothing sent", rec.Code, u.count())
	}
}
