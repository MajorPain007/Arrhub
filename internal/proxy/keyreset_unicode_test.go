package proxy_test

import (
	"net/http"
	"strings"
	"testing"
)

type commandTarget struct{ typ, key, path string }

var commandTargets = []commandTarget{
	{"sonarr", sonarrKey, "api/v3/command"},
	{"radarr", radarrKey, "api/v3/command"},
	{"prowlarr", prowlarrKey, "api/v1/command"},
}

func sendCommand(t *testing.T, c commandTarget, method, path, body string) (*upstream, int, string) {
	t.Helper()
	u := newUpstream(t, nil)
	e := newEnv(t, instance("x", c.typ, u.URL, c.key))
	rec := e.do(method, "/api/i/x/"+path, strings.NewReader(body), withHeader("Content-Type", "application/json"))
	return u, rec.Code, rec.Body.String()
}

func expectNameRejected(t *testing.T, c commandTarget, method, path, body string) {
	t.Helper()
	u := newUpstream(t, nil)
	e := newEnv(t, instance("x", c.typ, u.URL, c.key))
	rec := e.do(method, "/api/i/x/"+path, strings.NewReader(body), withHeader("Content-Type", "application/json"))
	msg := jsonError(t, rec, http.StatusBadRequest)
	if !strings.Contains(msg, "letters") || !strings.Contains(msg, "digits") {
		t.Errorf("message %q does not name the allowed characters", msg)
	}
	if u.count() != 0 {
		t.Errorf("upstream got the request")
	}
}

var nonASCIINames = []string{
	`"ResetⓂpiKey"`,
	`"ResetApiⓀey"`,
	`"ResetApiKey"`,
	`"ResetApi` + "Ⓚ" + `ey"`,
	`"ResetApi` + "K" + `ey"`,
	`"Reset` + "\U0001d400" + `piKey"`,
	`"Reset` + "\u00ad" + `ApiKey"`,
	`"Reset` + "\u200b" + `ApiKey"`,
	`"ResetApiKey\u0000"`,
	`"` + "Ⓡ" + `ssSync"`,
	`"ⓇssSync"`,
	`"RssSyncé"`,
	`"RssSync` + "é" + `"`,
	`"ＲｅｓｅｔＡｐｉＫｅｙ"`,
	`"ʀesetApiKey"`,
	`"ResetApiıKey"`,
	`"RESETAPIİKEY"`,
	`"Rss\tSync"`,
	`"Rss\nSync"`,
	`"Rss\r\nSync"`,
	`"Rss.Sync"`,
	`"Rss/Sync"`,
}

func TestNonASCIICommandNameIsRejectedWith400(t *testing.T) {
	for _, name := range nonASCIINames {
		for _, c := range commandTargets {
			t.Run(c.typ+" "+name, func(t *testing.T) {
				expectNameRejected(t, c, http.MethodPost, c.path, `{"name":`+name+`}`)
			})
		}
	}
}

func TestRawControlCharacterInCommandNameIsRejectedWith400(t *testing.T) {
	for _, body := range []string{`{"name":"ResetApiKey` + "\x00" + `"}`, `{"name":"Rss` + "\t" + `Sync"}`} {
		for _, c := range commandTargets {
			t.Run(c.typ+" "+body, func(t *testing.T) {
				u, code, out := sendCommand(t, c, http.MethodPost, c.path, body)
				if code != http.StatusBadRequest || u.count() != 0 {
					t.Errorf("status = %d (%s), upstream requests %d, want 400 and none", code, out, u.count())
				}
			})
		}
	}
}

func TestUnicodeCommandNameIsRejectedForPostAndPutInAnyCase(t *testing.T) {
	for _, method := range []string{http.MethodPost, http.MethodPut, "post", "Put", "pUT"} {
		t.Run(method, func(t *testing.T) {
			expectNameRejected(t, commandTargets[0], method, "api/v3/command", `{"name":"ResetApiⓀey"}`)
		})
	}
}

func TestUnicodeCommandNameIsRejectedOnEveryCommandPathSpelling(t *testing.T) {
	paths := map[string][]string{
		"sonarr":   {"API/V3/Command/", "api/v3//./command", "api/v3/comm%61nd", "api/command", "api/v5/command"},
		"radarr":   {"API/V3/Command/", "api/v3//./command", "api/v3/comm%61nd", "api/command"},
		"prowlarr": {"API/V1/Command/", "api/v1//./command", "api/v1/comm%61nd", "api/command"},
	}
	for _, c := range commandTargets {
		for _, p := range paths[c.typ] {
			t.Run(c.typ+" "+p, func(t *testing.T) {
				expectNameRejected(t, c, http.MethodPost, p, `{"name":"ResetApiⓀey"}`)
			})
		}
	}
}

func TestUnicodeCommandNameIsRejectedWhateverTheKeySpelling(t *testing.T) {
	bodies := []string{
		`{"Name":"ResetApiⓀey"}`,
		`{"NAME":"ResetApiⓀey"}`,
		`{"name":"ResetApiⓀey"}`,
		`{"name":"RssSync","name":"ResetApiⓀey"}`,
		`{"name":"ResetApiⓀey","name":"RssSync"}`,
		`{"name":"RssSync","Name":"ResetApiⓀey"}`,
		`{"name":"ResetApiⓀey","trigger":"manual"}`,
		` {"seriesId":1,"name":"ResetApiⓀey"} `,
	}
	for _, body := range bodies {
		t.Run(body, func(t *testing.T) {
			expectNameRejected(t, commandTargets[0], http.MethodPost, "api/v3/command", body)
		})
	}
}

func TestNonStringCommandNameIsRejectedWith400(t *testing.T) {
	for _, v := range []string{`1`, `0`, `1.5`, `null`, `[]`, `["ResetApiKey"]`, `{}`, `{"a":"b"}`, `true`, `false`} {
		for _, key := range []string{"name", "Name"} {
			t.Run(key+" "+v, func(t *testing.T) {
				u, code, body := sendCommand(t, commandTargets[0], http.MethodPost, "api/v3/command", `{"`+key+`":`+v+`}`)
				if code != http.StatusBadRequest {
					t.Errorf("status = %d, want 400 (%s)", code, body)
				}
				if u.count() != 0 {
					t.Errorf("upstream got the request")
				}
			})
		}
	}
}

func TestNonStringDuplicateCommandNameIsRejected(t *testing.T) {
	for _, body := range []string{`{"name":"RssSync","name":1}`, `{"name":"RssSync","Name":null}`} {
		t.Run(body, func(t *testing.T) {
			u, code, out := sendCommand(t, commandTargets[0], http.MethodPost, "api/v3/command", body)
			if code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400 (%s)", code, out)
			}
			if u.count() != 0 {
				t.Errorf("upstream got the request")
			}
		})
	}
}

func TestASCIIResetApiKeyStaysForbidden(t *testing.T) {
	for _, name := range []string{
		`"ResetApiKey"`, `"resetapikey"`, `"RESETAPIKEY"`, `"Reset Api Key"`, `"reset-api_key"`,
		`"ResetApiKey"`, `"ResetApiKey"`, `"resetapikey"`,
	} {
		for _, c := range commandTargets {
			t.Run(c.typ+" "+name, func(t *testing.T) {
				u := newUpstream(t, nil)
				e := newEnv(t, instance("x", c.typ, u.URL, c.key))
				rec := e.do(http.MethodPost, "/api/i/x/"+c.path, strings.NewReader(`{"name":`+name+`}`), withHeader("Content-Type", "application/json"))
				jsonError(t, rec, http.StatusForbidden)
				if u.count() != 0 {
					t.Errorf("upstream got the request")
				}
			})
		}
	}
}

var plainCommandNames = []string{
	"SeasonSearch", "EpisodeSearch", "SeriesSearch", "MoviesSearch", "RefreshSeries", "RefreshMovie",
	"MissingEpisodeSearch", "CutoffUnmetEpisodeSearch", "MissingMoviesSearch", "CutoffUnmetMoviesSearch",
	"RssSync", "ManualImport", "RenameFiles", "Backup", "ZipAndSizeZ",
	"ApplicationUpdateCheck", "CheckHealth", "CleanUpRecycleBin", "Housekeeping", "ImportListSync",
	"MessagingCleanup", "RefreshMonitoredDownloads", "UpdateSceneMapping",
	"ApplicationCheckUpdate", "ClearExpiredCache", "RefreshCollections",
	"ApplicationIndexerSync", "CleanUpHistory", "IndexerDefinitionUpdate",
	"rsssync", "RSSSYNC", "refreshseries", "Rss Sync", "Rss-Sync", "Rss_Sync", "Rss2Sync", "Task 2-b_c", "0123456789",
}

func TestPlainCommandNamesPassUnchanged(t *testing.T) {
	for _, name := range plainCommandNames {
		for _, c := range commandTargets {
			for _, method := range []string{http.MethodPost, http.MethodPut} {
				t.Run(c.typ+" "+method+" "+name, func(t *testing.T) {
					body := `{"name":"` + name + `","seriesId":1}`
					u, code, out := sendCommand(t, c, method, c.path, body)
					if code != http.StatusOK {
						t.Fatalf("status = %d: %s", code, out)
					}
					if got := string(u.last(t).body); got != body {
						t.Errorf("upstream body = %q, want %q", got, body)
					}
				})
			}
		}
	}
}

func TestCommandWithoutNamePassesUnchanged(t *testing.T) {
	for _, body := range []string{`{}`, `{"seriesId":1}`, `{"trigger":"manual"}`} {
		for _, c := range commandTargets {
			t.Run(c.typ+" "+body, func(t *testing.T) {
				u, code, out := sendCommand(t, c, http.MethodPost, c.path, body)
				if code != http.StatusOK {
					t.Fatalf("status = %d: %s", code, out)
				}
				if got := string(u.last(t).body); got != body {
					t.Errorf("upstream body = %q, want %q", got, body)
				}
			})
		}
	}
}

func TestNameOutsideCommandPathAndGetCommandAreNotChecked(t *testing.T) {
	cases := []struct{ method, path, body string }{
		{http.MethodPost, "api/v3/series", `{"name":"Ⓚ"}`},
		{http.MethodPut, "api/v3/tag", `{"name":"Ⓚ"}`},
		{http.MethodPost, "api/v3/series", `{"name":1}`},
		{http.MethodGet, "api/v3/command", ``},
		{http.MethodPost, "api/v3/commandx", `{"name":"Ⓚ"}`},
	}
	for _, c := range cases {
		t.Run(c.method+" "+c.path+" "+c.body, func(t *testing.T) {
			u, code, out := sendCommand(t, commandTargets[0], c.method, c.path, c.body)
			if code != http.StatusOK {
				t.Fatalf("status = %d: %s", code, out)
			}
			if got := string(u.last(t).body); got != c.body {
				t.Errorf("upstream body = %q, want %q", got, c.body)
			}
		})
	}
}
