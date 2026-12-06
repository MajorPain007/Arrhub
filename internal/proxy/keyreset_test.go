package proxy_test

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"
)

func TestArrKeyResetCommandIsRejected(t *testing.T) {
	cases := []struct{ typ, key, method, path, body string }{
		{"sonarr", sonarrKey, http.MethodPost, "api/v3/command", `{"name":"ResetApiKey"}`},
		{"sonarr", sonarrKey, http.MethodPost, "API/V3/Command/", `{"name":"resetapikey"}`},
		{"sonarr", sonarrKey, "post", "api/v3/command", `{"name":"ResetApiKey"}`},
		{"sonarr", sonarrKey, http.MethodPut, "api/v3//./command", `{"Name":"RESETAPIKEY"}`},
		{"sonarr", sonarrKey, http.MethodPost, "api/v3/comm%61nd", `{"name":"ResetApiKey"}`},
		{"sonarr", sonarrKey, http.MethodPost, "api/command", `{"name":"Reset Api Key Command"}`},
		{"sonarr", sonarrKey, http.MethodPost, "api/v3/command", `{"name":"x","NAME":"ResetApiKey"}`},
		{"radarr", radarrKey, http.MethodPost, "api/v3/command", ` {"name":"ResetApiKey","trigger":"manual"} `},
		{"prowlarr", prowlarrKey, http.MethodPost, "api/v1/command", `{"name":"ResetApiKey"}`},
	}
	for _, c := range cases {
		t.Run(c.typ+" "+c.method+" "+c.path+" "+c.body, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("x", c.typ, u.URL, c.key))
			rec := e.do(c.method, "/api/i/x/"+c.path, strings.NewReader(c.body), withHeader("Content-Type", "application/json"))
			msg := jsonError(t, rec, http.StatusForbidden)
			if !strings.Contains(msg, "arrhub") || !strings.Contains(msg, "app") {
				t.Errorf("message %q does not say where to change the key", msg)
			}
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}

func TestArrCommandWithoutJSONObjectIsRejected(t *testing.T) {
	for _, body := range []string{``, `null`, `[{"name":"ResetApiKey"}]`, `{"name":`, `{"name":"x"} {"name":"ResetApiKey"}`} {
		t.Run(body, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
			rec := e.do(http.MethodPost, "/api/i/x/api/v3/command", strings.NewReader(body))
			jsonError(t, rec, http.StatusBadRequest)
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}

func TestOtherArrCommandsPassUnchanged(t *testing.T) {
	cases := []struct{ method, path, body string }{
		{http.MethodPost, "api/v3/command", `{"name":"RefreshSeries","seriesId":1}`},
		{http.MethodPost, "api/v3/command", `{"name":"ApplicationUpdate"}`},
		{http.MethodGet, "api/v3/command", ``},
		{http.MethodPost, "api/v3/commandx", `{"name":"ResetApiKey"}`},
	}
	for _, c := range cases {
		t.Run(c.method+" "+c.path+" "+c.body, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
			rec := e.do(c.method, "/api/i/x/"+c.path, strings.NewReader(c.body))
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
			}
			if got := string(u.last(t).body); got != c.body {
				t.Errorf("upstream body = %q, want %q", got, c.body)
			}
		})
	}
}

func multipartBody(t *testing.T, fields ...string) (string, string) {
	t.Helper()
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	for i := 0; i < len(fields); i += 2 {
		if err := w.WriteField(fields[i], fields[i+1]); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return b.String(), w.FormDataContentType()
}

func TestSABnzbdKeyChangeIsRejected(t *testing.T) {
	form := "application/x-www-form-urlencoded"
	multi, multiType := multipartBody(t, "mode", "config", "name", "set_apikey")
	cases := []struct{ method, target, body, ctype string }{
		{http.MethodGet, "api?mode=config&name=set_apikey", "", ""},
		{http.MethodGet, "api?mode=config&name=set_nzbkey&output=json", "", ""},
		{http.MethodGet, "api?mode=config&name=SET_APIKEY", "", ""},
		{http.MethodGet, "api?mode=config&name=set%5Fapikey", "", ""},
		{http.MethodGet, "api?mode=config&name=x&name=set_apikey", "", ""},
		{http.MethodGet, "api?mode=config&Name=set_nzbkey", "", ""},
		{http.MethodGet, "sabnzbd/api?mode=config&name=+set_apikey+", "", ""},
		{http.MethodPost, "api", "mode=config&name=set_apikey", form},
		{"post", "api?mode=config", "name=set_nzbkey", form},
		{http.MethodPost, "api", multi, multiType},
		{http.MethodPost, "api?mode=config", multi, strings.Replace(multiType, "form-data", "mixed", 1)},
		{http.MethodPost, "api?mode=config", multi, strings.Replace(multiType, "multipart/form-data", "Multipart/Related", 1)},
		{http.MethodGet, "api?mode=set_config&section=misc&keyword=api_key&value=abc", "", ""},
		{http.MethodGet, "api?mode=config&name=set_apikey;x=1", "", ""},
		{http.MethodGet, "api?mode=config;name=set_apikey", "", ""},
		{http.MethodGet, "api?mode=set_config&section=misc;keyword=api_key;value=abc", "", ""},
		{http.MethodPost, "api", "mode=config&name=set_nzbkey;x=1", form},
		{http.MethodPost, "api", "mode=config;name=set_apikey", "application/x-www-form-urlencoded; charset=utf-8"},
		{http.MethodGet, "api?mode=set_config_default&keyword=nzb_key", "", ""},
		{http.MethodPost, "api", "mode=set_config&section=misc&keyword=API_KEY&value=abc", form},
	}
	for _, c := range cases {
		t.Run(c.method+" "+c.target+" "+c.body, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(c.method, "/api/i/sab/"+c.target, strings.NewReader(c.body), withHeader("Content-Type", c.ctype))
			msg := jsonError(t, rec, http.StatusForbidden)
			if !strings.Contains(msg, "arrhub") || !strings.Contains(msg, "app") {
				t.Errorf("message %q does not say where to change the key", msg)
			}
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}

func TestOtherSABnzbdCallsPassUnchanged(t *testing.T) {
	multi, multiType := multipartBody(t, "mode", "addfile", "name", "x.nzb")
	cases := []struct{ method, target, body, ctype string }{
		{http.MethodGet, "api?mode=queue&name=delete&value=SABnzbd_nzo_1", "", ""},
		{http.MethodGet, "api?mode=set_config&section=misc&keyword=cache_limit&value=1G", "", ""},
		{http.MethodPost, "api?mode=addurl", "name=https://example.org/set_apikey.nzb", "application/x-www-form-urlencoded"},
		{http.MethodPost, "api", multi, multiType},
		{http.MethodPost, "api?mode=queue", `{"name":"set_apikey"}`, "application/json"},
		{http.MethodGet, "api?mode=queue;name=delete;value=SABnzbd_nzo_1", "", ""},
	}
	for _, c := range cases {
		t.Run(c.method+" "+c.target, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(c.method, "/api/i/sab/"+c.target, strings.NewReader(c.body), withHeader("Content-Type", c.ctype))
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
			}
			if got := string(u.last(t).body); got != c.body {
				t.Errorf("upstream body = %q, want %q", got, c.body)
			}
		})
	}
}

func TestSABnzbdUnreadableFormIsRejected(t *testing.T) {
	multi, _ := multipartBody(t, "mode", "config", "name", "set_apikey")
	cases := []struct {
		body  string
		types []string
	}{
		{"x", []string{"multipart/form-data; boundary=zz"}},
		{multi, []string{"multipart/; boundary=zz"}},
		{multi, []string{"multipart; boundary=zz"}},
		{multi, []string{" MULTIPART/mixed"}},
		{multi, []string{"text/plain", "multipart/mixed; boundary=zz"}},
	}
	for _, c := range cases {
		t.Run(strings.Join(c.types, " | "), func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(http.MethodPost, "/api/i/sab/api", strings.NewReader(c.body), func(r *http.Request) { r.Header["Content-Type"] = c.types })
			jsonError(t, rec, http.StatusBadRequest)
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}

func TestArrCommandWithBodyFieldIsRejected(t *testing.T) {
	for _, c := range []struct{ typ, path, body string }{
		{"sonarr", "api/v3/command", `{"name":"RssSync","body":{"name":"X"}}`},
		{"sonarr", "api/v3/command", `{"Body":{"name":"CheckHealth"}}`},
		{"radarr", "API/V3/Command", `{"name":"RssSync","BODY":null}`},
		{"prowlarr", "api/v1/command", `{"body":{"name":"CheckHealth"},"name":"CheckHealth"}`},
	} {
		t.Run(c.typ+" "+c.body, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("x", c.typ, u.URL, sonarrKey))
			rec := e.do(http.MethodPost, "/api/i/x/"+c.path, strings.NewReader(c.body), withHeader("Content-Type", "application/json"))
			if msg := jsonError(t, rec, http.StatusBadRequest); !strings.Contains(msg, "body") {
				t.Errorf("message %q does not name the field", msg)
			}
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}

func TestSABnzbdConfigRestoreIsRejected(t *testing.T) {
	multi, multiType := multipartBody(t, "config_backup_file", "zip")
	for _, c := range []struct{ method, target string }{
		{http.MethodPost, "config/general/uploadConfig"},
		{http.MethodPost, "sabnzbd/config/general/uploadConfig/"},
		{http.MethodPost, "Config/General/UPLOADCONFIG?ajax=1"},
		{http.MethodGet, "config/general/uploadconfig"},
		{http.MethodPost, "config/general/x/../uploadConfig"},
	} {
		t.Run(c.method+" "+c.target, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(c.method, "/api/i/sab/"+c.target, strings.NewReader(multi), withHeader("Content-Type", multiType))
			if msg := jsonError(t, rec, http.StatusForbidden); !strings.Contains(msg, "SABnzbd") {
				t.Errorf("message %q does not say where to restore", msg)
			}
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}

func TestSABnzbdOtherConfigPagesAndArrUploadConfigPathsPass(t *testing.T) {
	for _, c := range []struct{ typ, target string }{{"sabnzbd", "config/general/"}, {"sonarr", "api/v3/uploadconfig"}} {
		t.Run(c.typ, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("x", c.typ, u.URL, sabKey))
			if rec := e.do(http.MethodGet, "/api/i/x/"+c.target, nil); rec.Code != http.StatusOK {
				t.Errorf("status = %d, want 200", rec.Code)
			}
		})
	}
}
