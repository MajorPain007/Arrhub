package proxy_test

import (
	"compress/gzip"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

const otherKey = "0123456789abcdef0123456789abcdef"

func answering(t *testing.T, body string) *upstream {
	return newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			w.Header().Set("Content-Encoding", "gzip")
			z := gzip.NewWriter(w)
			_, _ = z.Write([]byte(body))
			_ = z.Close()
			return
		}
		_, _ = w.Write([]byte(body))
	})
}

func TestOwnKeyIsHiddenInHostConfigAndInitialize(t *testing.T) {
	cases := []struct{ typ, key, path string }{
		{"sonarr", sonarrKey, "api/v3/config/host"},
		{"sonarr", sonarrKey, "API/V3/Config/Host"},
		{"sonarr", sonarrKey, "api/v3/config/host/1"},
		{"sonarr", sonarrKey, "api/config/host/"},
		{"sonarr", sonarrKey, "api/v5//config/./host?x=1"},
		{"sonarr", sonarrKey, "api/v3/config%2Fhost"},
		{"sonarr", sonarrKey, "api/v3/config/%68ost"},
		{"sonarr", sonarrKey, "initialize.json"},
		{"sonarr", sonarrKey, "Initialize.JSON"},
		{"radarr", radarrKey, "api/v3/config/host"},
		{"radarr", radarrKey, "initialize.json"},
		{"prowlarr", prowlarrKey, "api/v1/config/host"},
		{"prowlarr", prowlarrKey, "initialize.json"},
	}
	for _, c := range cases {
		t.Run(c.typ+" "+c.path, func(t *testing.T) {
			u := answering(t, `{"apiKey": "`+c.key+`","urlBase":"/x","second":{"apikey":"`+otherKey+`"}}`)
			e := newEnv(t, instance("x", c.typ, u.URL, c.key))
			e.secrets = append(e.secrets, otherKey)
			rec := e.do(http.MethodGet, "/api/i/x/"+c.path, nil, withHeader("Accept-Encoding", "gzip"), withHeader("Range", "bytes=10-20"))
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200", rec.Code)
			}
			var got map[string]any
			if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
				t.Fatalf("answer is no JSON: %v: %s", err, rec.Body.String())
			}
			if got["apiKey"] != "(hidden)" || got["urlBase"] != "/x" {
				t.Errorf("answer = %v, want apiKey (hidden) and urlBase kept", got)
			}
			if h := u.last(t).header; h.Get("Range") != "" {
				t.Errorf("upstream got Range %q, parts of the key could be read piece by piece", h.Get("Range"))
			}
		})
	}
}

func TestOwnKeyIsHiddenInEveryProwlarrAndSabnzbdAnswer(t *testing.T) {
	cases := []struct{ typ, key, path, body string }{
		{"prowlarr", prowlarrKey, "api/v1/search?query=x", `[{"title":"A","downloadUrl":"http://prowlarr:9696/1/download?apikey=` + prowlarrKey + `&link=abc"}]`},
		{"prowlarr", prowlarrKey, "1/api?t=search", `<rss><item><enclosure url="http://prowlarr:9696/1/download?apikey=` + otherKey + `&amp;file=a"/></item></rss>`},
		{"sabnzbd", sabKey, "api?mode=get_config&output=json", `{"config":{"misc":{"api_key": "` + sabKey + `", "nzb_key": "` + otherKey + `","port":"8080"}}}`},
		{"sabnzbd", sabKey, "api?mode=get_config&output=xml", `<config><misc><api_key>` + sabKey + `</api_key><nzb_key>` + otherKey + `</nzb_key></misc></config>`},
		{"sabnzbd", sabKey, "api?mode=config&name=set_nzbkey&output=json", `{"nzbkey":"` + otherKey + `"}`},
		{"sabnzbd", sabKey, "api?mode=config&name=set_apikey&output=json", `{"apikey":"` + otherKey + `"}`},
		{"sabnzbd", sabKey, "api?mode=get_config&output=xml", `<NZB_KEY>` + strings.ToUpper(otherKey) + `</NZB_KEY>`},
		{"sabnzbd", sabKey, "config/general/", `<input name="apikey" value="` + sabKey + `">`},
	}
	for _, c := range cases {
		t.Run(c.typ+" "+c.path, func(t *testing.T) {
			u := answering(t, c.body)
			e := newEnv(t, instance("x", c.typ, u.URL, c.key))
			e.secrets = append(e.secrets, otherKey, strings.ToUpper(otherKey))
			rec := e.do(http.MethodGet, "/api/i/x/"+c.path, nil, withHeader("Accept-Encoding", "gzip"))
			if !strings.Contains(rec.Body.String(), "(hidden)") {
				t.Errorf("answer has no placeholder: %s", rec.Body.String())
			}
		})
	}
}

func TestLibraryAnswersKeepCompression(t *testing.T) {
	for _, p := range []string{"api/v3/series", "api/v3/config/hostx", "api/v3/myconfig/host"} {
		t.Run(p, func(t *testing.T) {
			u := answering(t, `{"title":"apiKey: `+otherKey+`"}`)
			e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
			rec := e.do(http.MethodGet, "/api/i/x/"+p, nil, withHeader("Accept-Encoding", "gzip"))
			if got := u.last(t).header.Get("Accept-Encoding"); got != "gzip" {
				t.Errorf("upstream Accept-Encoding = %q, want the browser's gzip", got)
			}
			if rec.Header().Get("Content-Encoding") != "gzip" {
				t.Errorf("library answer lost its compression")
			}
		})
	}
}

func TestHostConfigWriteKeepsStoredKey(t *testing.T) {
	for _, body := range []string{
		`{"apiKey":"(hidden)","port":8989,"urlBase":"/x"}`,
		`{"ApiKey":"(hidden)","port":8989,"urlBase":"/x"}`,
		`{"apiKey":"newkeynewkeynewkeynewkeynewkey12","APIKEY":"x","port":8989,"urlBase":"/x"}`,
		`{"port":8989,"urlBase":"/x"}`,
	} {
		for _, p := range []string{"api/v3/config/host/1", "API/v3/Config/Host", "api/v1/config/host"} {
			t.Run(p+" "+body, func(t *testing.T) {
				u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
					_, _ = w.Write([]byte(`{"apiKey":"` + sonarrKey + `"}`))
				})
				e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
				rec := e.do(http.MethodPut, "/api/i/x/"+p, strings.NewReader(body))
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
				}
				var sent map[string]any
				if err := json.Unmarshal(u.last(t).body, &sent); err != nil {
					t.Fatalf("upstream body is no JSON: %v", err)
				}
				if sent["apiKey"] != sonarrKey || sent["port"] != float64(8989) || sent["urlBase"] != "/x" || len(sent) != 3 {
					t.Errorf("upstream got %v, want the stored key and the other fields unchanged", sent)
				}
			})
		}
	}
}

func TestHostConfigWriteWithoutJSONObjectIsRejected(t *testing.T) {
	for _, body := range []string{``, `null`, `[]`, `"x"`, `{"apiKey":`, `{} {"apiKey":"x"}`} {
		t.Run(body, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("x", "radarr", u.URL, radarrKey))
			rec := e.do(http.MethodPut, "/api/i/x/api/v3/config/host", strings.NewReader(body))
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400", rec.Code)
			}
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}
