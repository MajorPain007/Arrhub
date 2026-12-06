package proxy_test

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"testing"
)

const (
	sabSecret   = "p-Secret_Token!9"
	sabHidden   = "(hidden)"
	sabRSSKey   = "SECRETKEY123"
	sabRSSStore = "https://x.example/rss?r=GEHEIM"
)

func sabServe(t *testing.T, ct, body string) (*env, *upstream) {
	t.Helper()
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", ct)
		_, _ = w.Write([]byte(body))
	})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	return e, u
}

func sabGetJSON(t *testing.T, body string) (map[string]any, string) {
	t.Helper()
	e, _ := sabServe(t, "application/json", body)
	e.secrets = append(e.secrets, sabSecret, sabRSSKey)
	rec := e.do(http.MethodGet, "/api/i/sab/api?mode=get_config&output=json", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
	}
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("answer is not JSON: %v (%s)", err, rec.Body.String())
	}
	return out, rec.Body.String()
}

func TestSabnzbdConfigAnswerHidesNotificationSecrets(t *testing.T) {
	keys := []string{"prowl_apikey", "pushover_token", "pushover_userkey", "pushbullet_apikey", "apprise_urls", "email_pwd", "apprise_target_complete", "apprise_target_failed_enable_x"}
	cfg := map[string]any{}
	for _, k := range keys {
		cfg[k] = sabSecret
	}
	cfg["Prowl_ApiKey"] = sabSecret
	cfg["APPRISE_TARGET_WARNING"] = sabSecret
	cfg["pushover_token_empty"] = ""
	cfg["email_pwd_empty"] = ""
	cfg["prowl_cats"] = "cat1,cat2"
	cfg["pushover_device"] = "phone"
	cfg["email_server"] = "smtp.example"
	cfg["apprise_target_complete_enable"] = 1
	cfg["prowl_enable"] = 0
	empty := map[string]any{"prowl_apikey": "", "email_pwd": "", "apprise_target_complete": ""}
	raw, _ := json.Marshal(map[string]any{"config": map[string]any{"misc": cfg, "empty": empty}})
	out, body := sabGetJSON(t, string(raw))
	if strings.Contains(body, sabSecret) {
		t.Fatalf("answer still contains a secret: %s", body)
	}
	c := out["config"].(map[string]any)["misc"].(map[string]any)
	for _, k := range append(keys, "Prowl_ApiKey", "APPRISE_TARGET_WARNING") {
		if c[k] != sabHidden {
			t.Errorf("%s = %v, want (hidden)", k, c[k])
		}
	}
	for k, want := range map[string]any{"pushover_token_empty": "", "email_pwd_empty": "", "prowl_cats": "cat1,cat2", "pushover_device": "phone", "email_server": "smtp.example", "apprise_target_complete_enable": float64(1), "prowl_enable": float64(0)} {
		if c[k] != want {
			t.Errorf("%s = %v, want %v", k, c[k], want)
		}
	}
	e := out["config"].(map[string]any)["empty"].(map[string]any)
	for k := range empty {
		if e[k] != "" {
			t.Errorf("empty %s = %v, want empty", k, e[k])
		}
	}
}

func TestSabnzbdAnswerHidesSecretsOnAnyPath(t *testing.T) {
	for _, p := range []string{"api?mode=get_config&output=json", "api?mode=queue&output=json", "config/anything"} {
		t.Run(p, func(t *testing.T) {
			e, _ := sabServe(t, "application/json", `{"config":{"prowl":{"prowl_apikey":"`+sabSecret+`"}}}`)
			e.secrets = append(e.secrets, sabSecret)
			rec := e.do(http.MethodGet, "/api/i/sab/"+p, nil)
			if strings.Contains(rec.Body.String(), sabSecret) || !strings.Contains(rec.Body.String(), sabHidden) {
				t.Errorf("secret not hidden: %s", rec.Body.String())
			}
		})
	}
}

func TestSabnzbdRSSFeedUriIsHiddenWhenItCarriesASecret(t *testing.T) {
	secret := []string{
		"https://indexer.example/rss?t=5000&r=" + sabRSSKey + "&i=1",
		"https://indexer.example/rss?apikey=" + sabRSSKey,
		"https://indexer.example/rss?mypass=" + sabRSSKey,
		"https://indexer.example/rss?token=" + sabRSSKey,
		"https://indexer.example/rss?secret=" + sabRSSKey,
		"https://indexer.example/rss?auth=" + sabRSSKey,
		"https://user:" + sabRSSKey + "@indexer.example/rss?t=5000",
	}
	for _, uri := range secret {
		t.Run(uri, func(t *testing.T) {
			raw, _ := json.Marshal(map[string]any{"config": map[string]any{"rss": []any{map[string]any{"name": "Feed", "uri": uri, "cat": "tv"}}}})
			out, body := sabGetJSON(t, string(raw))
			if strings.Contains(body, sabRSSKey) {
				t.Fatalf("answer still contains the secret: %s", body)
			}
			feed := out["config"].(map[string]any)["rss"].([]any)[0].(map[string]any)
			if feed["uri"] != sabHidden || feed["name"] != "Feed" || feed["cat"] != "tv" {
				t.Errorf("feed = %v", feed)
			}
		})
	}
}

func TestSabnzbdRSSFeedUriWithoutSecretStaysUnchanged(t *testing.T) {
	const uri = "https://indexer.example/rss?t=5000"
	raw, _ := json.Marshal(map[string]any{"config": map[string]any{"rss": []any{map[string]any{"name": "Feed", "uri": uri}}}})
	out, _ := sabGetJSON(t, string(raw))
	feed := out["config"].(map[string]any)["rss"].([]any)[0].(map[string]any)
	if feed["uri"] != uri {
		t.Errorf("uri = %v, want %s", feed["uri"], uri)
	}
}

func TestSabnzbdXMLAnswerHidesSecretElements(t *testing.T) {
	body := `<?xml version="1.0"?><config><prowl><prowl_apikey>` + sabSecret + `</prowl_apikey><pushover_token></pushover_token><prowl_cats>c1</prowl_cats></prowl><misc><email_pwd>` + sabSecret + `</email_pwd><apprise_target_complete>` + sabSecret + `</apprise_target_complete></misc></config>`
	e, _ := sabServe(t, "text/xml", body)
	e.secrets = append(e.secrets, sabSecret)
	rec := e.do(http.MethodGet, "/api/i/sab/api?mode=get_config&output=xml", nil)
	got := rec.Body.String()
	if strings.Contains(got, sabSecret) {
		t.Fatalf("answer still contains a secret: %s", got)
	}
	for _, want := range []string{"<prowl_apikey>(hidden)</prowl_apikey>", "<email_pwd>(hidden)</email_pwd>", "<apprise_target_complete>(hidden)</apprise_target_complete>", "<pushover_token></pushover_token>", "<prowl_cats>c1</prowl_cats>"} {
		if !strings.Contains(got, want) {
			t.Errorf("answer lacks %q: %s", want, got)
		}
	}
}

func TestSabnzbdPageHidesSecretFieldValues(t *testing.T) {
	page := `<input type="password" id="email_pwd" name="email_pwd" value="mein-pw" />
<input type="text" name="prowl_apikey" value="` + sabSecret + `" />
<input type="text" id="pushover_token" value="` + sabSecret + `" />
<input type="text" id="apprise_target_complete" value="` + sabSecret + `" />
<input type="password" id="pushbullet_apikey" value="" />
<input id="email_server" value="smtp.example">
`
	e, _ := sabServe(t, "text/html; charset=utf-8", page)
	e.secrets = append(e.secrets, sabSecret, "mein-pw")
	rec := e.do(http.MethodGet, "/api/i/sab/config/notify/", nil)
	got := rec.Body.String()
	if strings.Contains(got, sabSecret) || strings.Contains(got, "mein-pw") {
		t.Fatalf("page still contains a secret: %s", got)
	}
	for _, want := range []string{
		`id="email_pwd" name="email_pwd" value="(hidden)"`,
		`name="prowl_apikey" value="(hidden)"`,
		`id="pushover_token" value="(hidden)"`,
		`id="apprise_target_complete" value="(hidden)"`,
		`id="pushbullet_apikey" value=""`,
		`<input id="email_server" value="smtp.example">`,
	} {
		if !strings.Contains(got, want) {
			t.Errorf("page lacks %q:\n%s", want, got)
		}
	}
}

func TestOtherTypesKeepSabnzbdSecretKeys(t *testing.T) {
	const body = `{"prowl_apikey":"p-Secret_Token!9","email_pwd":"p-Secret_Token!9"}`
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(body))
	})
	e := newEnv(t, instance("x", "sonarr", u.URL, sonarrKey))
	rec := e.do(http.MethodGet, "/api/i/x/api/v3/config/notify", nil)
	if rec.Body.String() != body {
		t.Errorf("body = %q, want it unchanged", rec.Body.String())
	}
}

type sabStore struct {
	config string
	status int
}

func sabStoreUpstream(t *testing.T, s sabStore) *upstream {
	t.Helper()
	return newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Query().Get("mode") == "get_config" {
			if s.status != 0 {
				w.WriteHeader(s.status)
			}
			_, _ = w.Write([]byte(s.config))
			return
		}
		_, _ = w.Write([]byte(`{"status":true}`))
	})
}

func sabSetUpstream(u *upstream) []seen {
	u.mu.Lock()
	defer u.mu.Unlock()
	var out []seen
	for _, r := range u.reqs {
		if !strings.Contains(r.rawQuery, "mode=get_config") {
			out = append(out, r)
		}
	}
	return out
}

func sabParams(t *testing.T, s seen) url.Values {
	t.Helper()
	q, err := url.ParseQuery(s.rawQuery)
	if err != nil {
		t.Fatal(err)
	}
	if len(s.body) > 0 {
		b, err := url.ParseQuery(string(s.body))
		if err != nil {
			t.Fatal(err)
		}
		for k, v := range b {
			q[k] = append(q[k], v...)
		}
	}
	return q
}

const sabProwlConfig = `{"config":{"prowl":{"prowl_apikey":"abcdef0123456789abcdef0123456789","prowl_enable":1}}}`

func TestSabnzbdPlaceholderIsReplacedByStoredValue(t *testing.T) {
	const real = "abcdef0123456789abcdef0123456789"
	cases := []struct {
		name, method, target, body string
	}{
		{"get", http.MethodGet, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&value=(hidden)&output=json&apikey=" + browserQuery, ""},
		{"get spaces", http.MethodGet, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&value=%20(hidden)%20&output=json", ""},
		{"post body", http.MethodPost, "/api/i/sab/api?output=json", "mode=set_config&section=prowl&keyword=prowl_apikey&value=(hidden)"},
		{"post query", http.MethodPost, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&value=(hidden)&output=json", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: sabProwlConfig})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			e.secrets = append(e.secrets, real)
			var rd *strings.Reader
			var rec = func() int {
				var r = e.do
				if c.body != "" {
					rd = strings.NewReader(c.body)
					return r(c.method, c.target, rd, withHeader("Content-Type", "application/x-www-form-urlencoded")).Code
				}
				return r(c.method, c.target, nil).Code
			}()
			if rec != http.StatusOK {
				t.Fatalf("status = %d", rec)
			}
			if u.count() != 2 {
				t.Fatalf("upstream requests = %d, want 2", u.count())
			}
			u.mu.Lock()
			first := u.reqs[0]
			u.mu.Unlock()
			fq := sabParams(t, first)
			if fq.Get("mode") != "get_config" || fq.Get("section") != "prowl" || fq.Get("output") != "json" || fq.Get("apikey") != sabKey {
				t.Errorf("lookup query = %s", first.rawQuery)
			}
			set := sabSetUpstream(u)
			if len(set) != 1 {
				t.Fatalf("set_config requests = %d", len(set))
			}
			q := sabParams(t, set[0])
			if q.Get("value") != real || q.Get("mode") != "set_config" || q.Get("section") != "prowl" || q.Get("keyword") != "prowl_apikey" || q.Get("output") != "json" {
				t.Errorf("forwarded params = %v", q)
			}
			if v := q["apikey"]; len(v) != 1 || v[0] != sabKey {
				t.Errorf("apikey = %v, want only the instance key", v)
			}
			if strings.Contains(set[0].rawQuery+string(set[0].body), sabHidden) || strings.Contains(set[0].rawQuery+string(set[0].body), "%28hidden%29") {
				t.Errorf("upstream saw the placeholder: %s %s", set[0].rawQuery, set[0].body)
			}
		})
	}
}

func TestSabnzbdPlaceholderForRSSFeed(t *testing.T) {
	const store = `{"config":{"rss":[{"name":"Other","uri":"https://o.example/rss?r=ANDERS"},{"name":"Feed","uri":"` + sabRSSStore + `"}]}}`
	for _, id := range []string{"name=Feed", "keyword=Feed"} {
		t.Run(id, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: store})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			e.secrets = append(e.secrets, "GEHEIM")
			rec := e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=rss&"+id+"&uri=(hidden)&cat=tv&enable=1&output=json", nil)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
			}
			set := sabSetUpstream(u)
			if len(set) != 1 {
				t.Fatalf("set_config requests = %d", len(set))
			}
			q := sabParams(t, set[0])
			if q.Get("uri") != sabRSSStore || q.Get("cat") != "tv" || q.Get("enable") != "1" || q.Get("section") != "rss" {
				t.Errorf("forwarded params = %v", q)
			}
		})
	}
}

func TestSabnzbdPlaceholderKeepsMaskedMiscPassword(t *testing.T) {
	u := sabStoreUpstream(t, sabStore{config: `{"config":{"misc":{"email_pwd":"**********"}}}`})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	rec := e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=misc&keyword=email_pwd&value=(hidden)&output=json", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
	}
	set := sabSetUpstream(u)
	if len(set) != 1 {
		t.Fatalf("set_config requests = %d", len(set))
	}
	if v := sabParams(t, set[0]).Get("value"); v != "**********" {
		t.Errorf("value = %q, want **********", v)
	}
}

func TestSabnzbdPlaceholderWithoutStoredValueIsRejected(t *testing.T) {
	cases := []struct{ name, config, query string }{
		{"section missing", `{"config":{"misc":{}}}`, "section=prowl&keyword=prowl_apikey"},
		{"key missing", `{"config":{"prowl":{"prowl_enable":1}}}`, "section=prowl&keyword=prowl_apikey"},
		{"rss entry missing", `{"config":{"rss":[{"name":"Other","uri":"https://o.example/rss?r=X"}]}}`, "section=rss&name=Feed&uri=(hidden)"},
		{"empty config", `{}`, "section=prowl&keyword=prowl_apikey"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: c.config})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			q := c.query
			if !strings.Contains(q, "uri=") {
				q += "&value=(hidden)"
			}
			rec := e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&"+q+"&output=json", nil)
			msg := jsonError(t, rec, http.StatusBadRequest)
			if !strings.Contains(strings.ToLower(msg), "neu") && !strings.Contains(strings.ToLower(msg), "again") && !strings.Contains(strings.ToLower(msg), "re-enter") {
				t.Errorf("message %q does not ask to enter the value again", msg)
			}
			if n := len(sabSetUpstream(u)); n != 0 {
				t.Errorf("set_config was forwarded %d times", n)
			}
		})
	}
}

func TestSabnzbdPlaceholderWithFailingLookupIsBadGateway(t *testing.T) {
	cases := []struct {
		name, config string
		status       int
	}{
		{"upstream error", `{"error":"boom"}`, http.StatusInternalServerError},
		{"broken json", `{"config":`, 0},
		{"not json", `<html>nope</html>`, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: c.config, status: c.status})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&value=(hidden)&output=json", nil)
			jsonError(t, rec, http.StatusBadGateway)
			if n := len(sabSetUpstream(u)); n != 0 {
				t.Errorf("set_config was forwarded %d times", n)
			}
		})
	}
}

func TestSabnzbdWithoutPlaceholderMakesNoExtraRequest(t *testing.T) {
	cases := []struct{ name, method, target, body string }{
		{"get", http.MethodGet, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&value=newvalue&output=json", ""},
		{"post", http.MethodPost, "/api/i/sab/api?output=json", "mode=set_config&section=prowl&keyword=prowl_apikey&value=newvalue"},
		{"prefix", http.MethodGet, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&value=abc(hidden)", ""},
		{"suffix", http.MethodGet, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&value=(hidden)x", ""},
		{"queue", http.MethodGet, "/api/i/sab/api?mode=queue&name=(hidden)", ""},
		{"addurl", http.MethodPost, "/api/i/sab/api?mode=addurl", "name=(hidden)"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: sabProwlConfig})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			var body *strings.Reader
			if c.body != "" {
				body = strings.NewReader(c.body)
				e.do(c.method, c.target, body, withHeader("Content-Type", "application/x-www-form-urlencoded"))
			} else {
				e.do(c.method, c.target, nil)
			}
			if u.count() != 1 {
				t.Fatalf("upstream requests = %d, want 1", u.count())
			}
			got := u.last(t)
			if c.body != "" && string(got.body) != c.body {
				t.Errorf("body = %q, want %q", got.body, c.body)
			}
			if strings.Contains(got.rawQuery, "mode=get_config") {
				t.Errorf("lookup was made: %s", got.rawQuery)
			}
		})
	}
	t.Run("value kept as given", func(t *testing.T) {
		u := sabStoreUpstream(t, sabStore{config: sabProwlConfig})
		e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
		e.do(http.MethodGet, "/api/i/sab/api?mode=set_config&section=prowl&keyword=prowl_apikey&value=abc(hidden)", nil)
		if v := sabParams(t, u.last(t)).Get("value"); v != "abc(hidden)" {
			t.Errorf("value = %q", v)
		}
	})
}

func TestSabnzbdSeveralPlaceholdersAreAllReplaced(t *testing.T) {
	const store = `{"config":{"misc":{"email_pwd":"**********","email_account":"acc-real","email_server":"smtp.example"}}}`
	u := sabStoreUpstream(t, sabStore{config: store})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	rec := e.do(http.MethodPost, "/api/i/sab/api?output=json", strings.NewReader("mode=set_config&section=misc&email_pwd=(hidden)&email_account=(hidden)&email_server=smtp.example"), withHeader("Content-Type", "application/x-www-form-urlencoded"))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
	}
	set := sabSetUpstream(u)
	if len(set) != 1 {
		t.Fatalf("set_config requests = %d", len(set))
	}
	all := set[0].rawQuery + string(set[0].body)
	if strings.Contains(all, "hidden") {
		t.Errorf("upstream saw a placeholder: %s", all)
	}
	q := sabParams(t, set[0])
	if q.Get("email_server") != "smtp.example" {
		t.Errorf("params = %v", q)
	}
}
