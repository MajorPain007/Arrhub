//go:build integration

package testenv

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
)

const sabDirect = "http://127.0.0.1:8080/api"

func sabKeyOfTestenv() string { return instances[len(instances)-1].key }

func sabQuery(pairs ...string) string {
	q := url.Values{"output": {"json"}}
	for i := 0; i+1 < len(pairs); i += 2 {
		q.Add(pairs[i], pairs[i+1])
	}
	return q.Encode()
}

func viaProxy(t *testing.T, c *http.Client, pairs ...string) answer {
	t.Helper()
	return fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/api?"+sabQuery(pairs...), nil, nil)
}

func direct(t *testing.T, pairs ...string) map[string]any {
	t.Helper()
	resp, err := http.Get(sabDirect + "?" + sabQuery(pairs...) + "&apikey=" + sabKeyOfTestenv())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	var m map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&m); err != nil {
		t.Fatal(err)
	}
	return m
}

func sabSection(t *testing.T, section string) map[string]any {
	t.Helper()
	cfg, _ := direct(t, "mode", "get_config", "section", section)["config"].(map[string]any)
	return cfg
}

func mustOK(t *testing.T, a answer) map[string]any {
	t.Helper()
	if a.status != http.StatusOK {
		t.Fatalf("status %d: %s", a.status, a.body)
	}
	var m map[string]any
	if err := json.Unmarshal(a.body, &m); err != nil {
		t.Fatalf("answer is not JSON: %s", a.body)
	}
	if m["status"] == false {
		t.Fatalf("SABnzbd refused: %s", a.body)
	}
	return m
}

func TestSabSecretsAreHiddenAndKeptWhenSavedWithThePlaceholder(t *testing.T) {
	c := session(t)
	const token, feedKey = "arrhubtest-Token_9!", "arrhubtestfeedkey"
	t.Cleanup(func() {
		direct(t, "mode", "set_config", "section", "prowl", "keyword", "prowl_apikey", "value", "")
		direct(t, "mode", "set_config", "section", "misc", "keyword", "email_pwd", "value", "")
		direct(t, "mode", "del_config", "section", "rss", "keyword", "arrhubtest-feed")
	})
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "prowl", "keyword", "prowl_apikey", "value", token))
	if got := sabSection(t, "prowl")["prowl"].(map[string]any)["prowl_apikey"]; got != token {
		t.Fatalf("saved token = %v", got)
	}
	shown := viaProxy(t, c, "mode", "get_config")
	if strings.Contains(string(shown.body), token) || !strings.Contains(string(shown.body), `"prowl_apikey":"(hidden)"`) && !strings.Contains(string(shown.body), `"prowl_apikey": "(hidden)"`) {
		t.Fatalf("get_config through arrhub shows the token or not the placeholder: %s", shown.body)
	}
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "prowl", "keyword", "prowl_apikey", "value", "(hidden)"))
	if got := sabSection(t, "prowl")["prowl"].(map[string]any)["prowl_apikey"]; got != token {
		t.Errorf("token after saving the placeholder = %v, want it unchanged", got)
	}

	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "misc", "keyword", "email_pwd", "value", "Mailpw-arrhubtest"))
	page := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/config/notify/", nil, nil)
	if page.status != http.StatusForbidden || strings.Contains(string(page.body), "Mailpw-arrhubtest") {
		t.Errorf("notification page: status %d (want 403, arrhub does not pass it on), mail password visible = %v", page.status, strings.Contains(string(page.body), "Mailpw-arrhubtest"))
	}
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "misc", "keyword", "email_pwd", "value", "(hidden)"))

	feed := "http://feed.invalid/rss?t=5000&r=" + feedKey
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "rss", "name", "arrhubtest-feed", "uri", feed, "cat", "tv", "enable", "0"))
	if strings.Contains(string(viaProxy(t, c, "mode", "get_config").body), feedKey) {
		t.Error("get_config through arrhub shows the feed key")
	}
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "rss", "name", "arrhubtest-feed", "uri", "(hidden)", "cat", "tv", "enable", "0"))
	feeds, _ := sabSection(t, "rss")["rss"].([]any)
	if len(feeds) != 1 || !strings.Contains(toJSON(feeds[0]), feedKey) {
		t.Errorf("feed after saving the placeholder: %v", feeds)
	}
}

func toJSON(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func TestSabLockedSettingsAreRefusedThroughTheProxy(t *testing.T) {
	c := session(t)
	before := toJSON(sabSection(t, "misc"))
	for _, key := range []string{"port", "host", "username", "password", "api_key", "url_base", "host_whitelist", "https_port"} {
		if a := viaProxy(t, c, "mode", "set_config", "section", "misc", "keyword", key, "value", "x"); a.status != http.StatusForbidden {
			t.Errorf("%s: status %d, want 403", key, a.status)
		}
	}
	if a := fetch(t, c, http.MethodPost, arrhub+"/api/i/sabnzbd/config/general/saveGeneral", nil, nil); a.status != http.StatusForbidden {
		t.Errorf("saveGeneral: status %d, want 403", a.status)
	}
	if a := fetch(t, c, http.MethodPost, arrhub+"/api/i/sabnzbd/config/special/saveSpecial", nil, nil); a.status != http.StatusForbidden {
		t.Errorf("saveSpecial: status %d, want 403", a.status)
	}
	if after := toJSON(sabSection(t, "misc")); after != before {
		t.Errorf("misc settings changed")
	}
}

func TestSabServerCategorySorterAndScheduleLifecycleThroughTheProxy(t *testing.T) {
	c := session(t)
	schedule := func() []any {
		lines, _ := sabSection(t, "misc")["misc"].(map[string]any)["schedlines"].([]any)
		return lines
	}
	previous := ""
	for _, line := range schedule() {
		previous += fmt.Sprint(line) + ","
	}
	servers := func() []any {
		list, _ := sabSection(t, "servers")["servers"].([]any)
		return slices.DeleteFunc(list, func(s any) bool { return s.(map[string]any)["name"] != "arrhubtest-server" })
	}
	t.Cleanup(func() {
		direct(t, "mode", "del_config", "section", "servers", "keyword", "arrhubtest-server")
		direct(t, "mode", "del_config", "section", "categories", "keyword", "arrhubtestcat")
		direct(t, "mode", "del_config", "section", "sorters", "keyword", "arrhubtestsorter")
		direct(t, "mode", "set_config", "section", "misc", "keyword", "schedlines", "value", previous)
	})

	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "servers", "name", "arrhubtest-server", "displayname", "arrhubtest-server", "host", "news.invalid", "port", "563", "username", "u", "connections", "1", "ssl", "1", "enable", "0", "password", "Serverpw-arrhubtest"))
	shown := viaProxy(t, c, "mode", "get_config", "section", "servers")
	if strings.Contains(string(shown.body), "Serverpw-arrhubtest") || !strings.Contains(string(shown.body), "**********") {
		t.Errorf("server password through arrhub: %s", shown.body)
	}
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "servers", "name", "arrhubtest-server", "connections", "2", "notes", "x"))
	if list := servers(); len(list) != 1 || list[0].(map[string]any)["connections"] != 2.0 || list[0].(map[string]any)["host"] != "news.invalid" {
		t.Errorf("server after the edit: %v", list)
	}
	test := mustOK(t, viaProxy(t, c, "mode", "config", "name", "test_server", "server", "arrhubtest-server", "host", "news.invalid", "port", "563", "username", "u", "password", "**********", "connections", "1", "ssl", "1", "ssl_verify", "3", "timeout", "5"))
	if v, _ := test["value"].(map[string]any); v == nil || v["result"] != false || v["message"] == "" {
		t.Errorf("test_server answer: %v", test)
	}
	mustOK(t, viaProxy(t, c, "mode", "del_config", "section", "servers", "keyword", "arrhubtest-server"))
	if left := servers(); len(left) != 0 {
		t.Errorf("servers left: %v", left)
	}

	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "categories", "name", "arrhubtestcat", "pp", "2", "script", "Default", "dir", "arrhubtest", "priority", "-100", "newzbin", ""))
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "categories", "name", "arrhubtestcat", "pp", "3", "script", "Default", "dir", "arrhubtest", "priority", "1", "newzbin", ""))
	var found map[string]any
	for _, cat := range sabSection(t, "categories")["categories"].([]any) {
		if m := cat.(map[string]any); m["name"] == "arrhubtestcat" {
			found = m
		}
	}
	if found == nil || found["pp"] != "3" || found["priority"] != 1.0 {
		t.Errorf("category after the edit: %v", found)
	}
	mustOK(t, viaProxy(t, c, "mode", "del_config", "section", "categories", "keyword", "arrhubtestcat"))

	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "sorters", "name", "arrhubtestsorter", "is_active", "0", "sort_string", "%sn/%sn.%ext", "sort_cats", "tv", "sort_type", "1", "min_size", "50M", "multipart_label", ""))
	mustOK(t, viaProxy(t, c, "mode", "del_config", "section", "sorters", "keyword", "arrhubtestsorter"))

	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "misc", "keyword", "schedlines", "value", "1 0 6 1234567 resume,0 0 7 67 pause_all,"))
	lines := schedule()
	if len(lines) != 2 || lines[0] != "1 0 6 1234567 resume" {
		t.Errorf("schedlines: %v", lines)
	}
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "misc", "keyword", "schedlines", "value", ""))
	if lines := schedule(); len(lines) != 0 {
		t.Errorf("schedlines after clearing: %v", lines)
	}
}

func TestSabNzbIsAddedByFileAndByUrlThroughTheProxy(t *testing.T) {
	c := session(t)
	const nzb = `<?xml version="1.0" encoding="UTF-8"?><nzb xmlns="http://www.newzbin.com/DTD/2003/nzb"><file poster="t" date="1" subject="arrhubtest-add.bin (1/1)"><groups><group>alt.binaries.test</group></groups><segments><segment bytes="1000" number="1">arrhubtest-add@example.invalid</segment></segments></file></nzb>`
	remove := func(id string) {
		direct(t, "mode", "queue", "name", "delete", "value", id, "del_files", "1")
		direct(t, "mode", "history", "name", "delete", "value", id, "del_files", "1")
	}

	var form bytes.Buffer
	mw := multipart.NewWriter(&form)
	fw, _ := mw.CreateFormFile("name", "arrhubtest-add.nzb")
	_, _ = io.WriteString(fw, nzb)
	_ = mw.Close()
	req, _ := http.NewRequest(http.MethodPost, arrhub+"/api/i/sabnzbd/api?"+sabQuery("mode", "addfile", "nzbname", "arrhubtest-file", "cat", "software", "priority", "-2"), &form)
	req.Header.Set("X-Arrhub", "1")
	req.Header.Set("Content-Type", mw.FormDataContentType())
	resp, err := c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	var added struct {
		Status bool
		NzoIDs []string `json:"nzo_ids"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&added)
	_ = resp.Body.Close()
	if !added.Status || len(added.NzoIDs) != 1 {
		t.Fatalf("file upload answer: %+v", added)
	}
	t.Cleanup(func() { remove(added.NzoIDs[0]) })
	slot := queueSlot(t, added.NzoIDs[0])
	if slot == nil || slot["cat"] != "software" || slot["filename"] != "arrhubtest-file" {
		t.Errorf("slot after the upload: %v", slot)
	}

	byURL := mustOK(t, viaProxy(t, c, "mode", "addurl", "name", "http://127.0.0.1:1/arrhubtest-url.nzb", "nzbname", "arrhubtest-url", "cat", "software", "priority", "-2"))
	ids, _ := byURL["nzo_ids"].([]any)
	if len(ids) != 1 {
		t.Fatalf("addurl answer: %v", byURL)
	}
	id := ids[0].(string)
	t.Cleanup(func() {
		time.Sleep(2 * time.Second)
		remove(id)
	})
	if queueSlot(t, id) == nil {
		t.Errorf("the URL job is not in the queue")
	}
}

func queueSlot(t *testing.T, id string) map[string]any {
	t.Helper()
	q, _ := direct(t, "mode", "queue")["queue"].(map[string]any)
	slots, _ := q["slots"].([]any)
	for _, s := range slots {
		if m := s.(map[string]any); m["nzo_id"] == id {
			return m
		}
	}
	return nil
}

func TestSabSavedPasswordsGoOnlyToTheSavedServer(t *testing.T) {
	c := session(t)
	misc := sabSection(t, "misc")["misc"].(map[string]any)
	t.Cleanup(func() {
		for _, k := range []string{"email_server", "email_account"} {
			direct(t, "mode", "set_config", "section", "misc", "keyword", k, "value", misc[k].(string))
		}
		direct(t, "mode", "set_config", "section", "misc", "keyword", "email_pwd", "value", "")
		direct(t, "mode", "del_config", "section", "servers", "keyword", "arrhubtest-target")
	})
	direct(t, "mode", "set_config", "section", "misc", "keyword", "email_server", "value", "smtp.saved.invalid")
	direct(t, "mode", "set_config", "section", "misc", "keyword", "email_account", "value", "arrhubtest")
	direct(t, "mode", "set_config", "section", "misc", "keyword", "email_pwd", "value", "Mailpw-arrhubtest")
	direct(t, "mode", "set_config", "section", "servers", "name", "arrhubtest-target", "host", "news.saved.invalid", "port", "563", "username", "u", "connections", "1", "enable", "0", "password", "Serverpw-arrhubtest")

	refused := [][]string{
		{"mode", "test_email", "email_server", "smtp.other.invalid", "email_account", "arrhubtest", "email_to", "a@b.invalid", "email_pwd", "**********"},
		{"mode", "test_email", "email_server", "smtp.saved.invalid", "email_account", "other", "email_to", "a@b.invalid", "email_pwd", "(hidden)"},
		{"mode", "set_config", "section", "misc", "keyword", "email_server", "value", "smtp.other.invalid"},
		{"mode", "config", "name", "test_server", "server", "arrhubtest-target", "host", "news.other.invalid", "port", "563", "username", "u", "password", "**********", "connections", "1", "timeout", "5"},
		{"mode", "set_config", "section", "servers", "name", "arrhubtest-target", "host", "news.other.invalid", "username", "u"},
		{"mode", "config", "name", "test_server", "server", "\x1carrhubtest-target", "host", "news.other.invalid", "port", "563", "username", "u", "password", "**********", "connections", "1", "timeout", "5"},
		{"mode", "config", "name", "test_server", "server", "arrhubtest-target", "host", "news.other.invalid", "port", "563", "username", "u", "password", "\x1c**********", "connections", "1", "timeout", "5"},
	}
	for _, pairs := range refused {
		if a := viaProxy(t, c, pairs...); a.status != http.StatusBadRequest || !strings.Contains(string(a.body), "password again") && !strings.Contains(string(a.body), "control characters") {
			t.Errorf("%v: status %d %s, want 400 with a hint", pairs[1], a.status, a.body)
		}
	}
	if a := fetch(t, c, http.MethodPost, arrhub+"/api/i/sabnzbd/config/server/saveServer?server=arrhubtest-target&host=news.other.invalid&password=**********", nil, nil); a.status != http.StatusForbidden {
		t.Errorf("saveServer: status %d, want 403", a.status)
	}
	if got := sabSection(t, "misc")["misc"].(map[string]any)["email_server"]; got != "smtp.saved.invalid" {
		t.Errorf("email_server = %v, want it unchanged", got)
	}
	if got := sabSection(t, "servers")["servers"].([]any)[0].(map[string]any)["host"]; got != "news.saved.invalid" {
		t.Errorf("server host = %v, want it unchanged", got)
	}

	if a := viaProxy(t, c, "mode", "test_email", "email_server", "smtp.saved.invalid", "email_account", "arrhubtest", "email_to", "a@b.invalid", "email_pwd", "**********"); a.status != http.StatusOK {
		t.Errorf("mail test to the saved server: status %d %s, want 200", a.status, a.body)
	}
	test := mustOK(t, viaProxy(t, c, "mode", "config", "name", "test_server", "server", "arrhubtest-target", "host", "news.saved.invalid", "port", "563", "ssl", "0", "username", "u", "password", "**********", "connections", "1", "timeout", "5"))
	if v, _ := test["value"].(map[string]any); v == nil || v["result"] != false {
		t.Errorf("test_server to the saved host: %v", test)
	}
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "misc", "keyword", "email_pwd", "value", ""))
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "misc", "keyword", "email_server", "value", "smtp.other.invalid"))
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "servers", "name", "arrhubtest-target", "host", "news.other.invalid", "username", "u", "password", "Typed-arrhubtest"))
}

func sabHistoryIDs(t *testing.T, c *http.Client, archive bool) map[string]bool {
	t.Helper()
	target := arrhub + "/api/activity/history?fresh=1&instance=sabnzbd"
	if archive {
		target = arrhub + "/api/activity/history?instance=sabnzbd&archive=1"
	}
	var page struct {
		Items []struct {
			NzoID string `json:"nzoId"`
		}
	}
	if a := fetch(t, c, http.MethodGet, target, nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &page) != nil {
		t.Fatalf("history (archive %v) answered %d %s", archive, a.status, a.body)
	}
	ids := map[string]bool{}
	for _, i := range page.Items {
		ids[i.NzoID] = true
	}
	return ids
}

func failedJob(t *testing.T, name string) string {
	t.Helper()
	added, _ := direct(t, "mode", "addurl", "name", "http://127.0.0.1:8080/"+name+".nzb", "nzbname", name)["nzo_ids"].([]any)
	if len(added) != 1 {
		t.Fatalf("addurl for %s added %v", name, added)
	}
	id := added[0].(string)
	t.Cleanup(func() {
		direct(t, "mode", "queue", "name", "delete", "value", id, "del_files", "1")
		direct(t, "mode", "history", "name", "delete", "value", id, "archive", "0", "del_files", "1")
	})
	for range 40 {
		h, _ := direct(t, "mode", "history", "search", name)["history"].(map[string]any)
		if slots, _ := h["slots"].([]any); len(slots) > 0 {
			return id
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatalf("%s did not fail into the history within 20 seconds", name)
	return ""
}

func TestSabHistoryDeletesToTheArchiveAndForGoodThroughTheProxy(t *testing.T) {
	c := session(t)
	kept := failedJob(t, "arrhubtest-archive")
	gone := failedJob(t, "arrhubtest-permanent")

	mustOK(t, viaProxy(t, c, "mode", "history", "name", "delete", "value", kept, "archive", "1", "del_files", "0"))
	if sabHistoryIDs(t, c, false)[kept] || !sabHistoryIDs(t, c, true)[kept] {
		t.Errorf("a job deleted into the archive must leave the history and show in the archive")
	}
	mustOK(t, viaProxy(t, c, "mode", "history", "name", "delete", "value", kept, "archive", "0", "del_files", "0"))
	if sabHistoryIDs(t, c, true)[kept] {
		t.Errorf("a job deleted from the archive must be gone for good")
	}

	mustOK(t, viaProxy(t, c, "mode", "history", "name", "delete", "value", gone, "archive", "0", "del_files", "0"))
	if sabHistoryIDs(t, c, false)[gone] || sabHistoryIDs(t, c, true)[gone] {
		t.Errorf("a job deleted permanently must be neither in the history nor in the archive")
	}
}

func TestSabNotificationScriptTestPassesAPlaceholderInAPlainField(t *testing.T) {
	c := session(t)
	a := viaProxy(t, c, "mode", "test_nscript", "nscript_script", "None", "nscript_parameters", "(hidden)")
	var m map[string]any
	if a.status != http.StatusOK || json.Unmarshal(a.body, &m) != nil || m["status"] == nil {
		t.Errorf("test_nscript answered %d %s, want the answer of SABnzbd", a.status, a.body)
	}
}

func sabPost(t *testing.T, web *http.Client, page, path string, form url.Values) answer {
	t.Helper()
	shown := fetch(t, web, http.MethodGet, arrhub+"/api/i/sabnzbd/"+page, nil, nil)
	token := regexp.MustCompile(`var csrfToken = '([0-9a-f]+)'`).FindSubmatch(shown.body)
	if token == nil {
		t.Fatalf("the page %s of SABnzbd answered %d without session token (SABnzbd 5.2 or newer is needed): %.300s", page, shown.status, shown.body)
	}
	form.Set("csrf_token", string(token[1]))
	req, err := http.NewRequest(http.MethodPost, arrhub+"/api/i/sabnzbd/"+path, strings.NewReader(form.Encode()))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("X-Arrhub", "1")
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := web.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if where := resp.Header.Get("Location"); strings.Contains(where, "login") {
		t.Fatalf("%s sent arrhub to the login of SABnzbd (%s)", path, where)
	}
	b, _ := io.ReadAll(resp.Body)
	return answer{resp.StatusCode, resp.Header.Get("Content-Type"), b}
}

func TestSabSpecialPageSavesTheProtectedProxyTrustAndKeepsTheOtherSwitches(t *testing.T) {
	c := session(t)
	web := *c
	web.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	misc := func() map[string]any {
		m, _ := sabSection(t, "misc")["misc"].(map[string]any)
		return m
	}
	joined := func(v any, sep string) string {
		l, _ := v.([]any)
		out := make([]string, len(l))
		for i, x := range l {
			out[i] = fmt.Sprint(x)
		}
		return strings.Join(out, sep)
	}
	flag := func(v any) string {
		if b, ok := v.(bool); ok {
			return map[bool]string{true: "1", false: "0"}[b]
		}
		return fmt.Sprint(v)
	}
	before := misc()
	page := fetch(t, &web, http.MethodGet, arrhub+"/api/i/sabnzbd/config/special", nil, nil)
	switches := url.Values{}
	for _, m := range regexp.MustCompile(`<input type="checkbox" name="(\w+)" id="\w+" value="1"( checked="checked")?`).FindAllSubmatch(page.body, -1) {
		switches.Set(string(m[1]), map[bool]string{true: "1", false: "0"}[len(m[2]) > 0])
	}
	if len(switches) < 30 {
		t.Fatalf("the Special page shows %d switches, want the switches of SABnzbd 5.2", len(switches))
	}
	save := func(form url.Values) {
		t.Helper()
		var out map[string]any
		if a := sabPost(t, &web, "config/special", "config/special/save", form); a.status != http.StatusOK || json.Unmarshal(a.body, &out) != nil || out["status"] != true {
			t.Fatalf("config/special/save answered %d %s", a.status, a.body)
		}
	}
	t.Cleanup(func() {
		restore := url.Values{}
		for k, v := range switches {
			restore[k] = v
		}
		restore.Set("xff_trusted_hosts", joined(before["xff_trusted_hosts"], ", "))
		save(restore)
	})
	changed := url.Values{}
	for k, v := range switches {
		changed[k] = v
	}
	changed.Set("verify_xff_header", map[string]string{"1": "0", "0": "1"}[switches.Get("verify_xff_header")])
	changed.Set("xff_trusted_hosts", "192.0.2.10, 192.0.2.11")
	save(changed)
	after := misc()
	if flag(after["verify_xff_header"]) != changed.Get("verify_xff_header") || joined(after["xff_trusted_hosts"], ",") != "192.0.2.10,192.0.2.11" {
		t.Errorf("after saving: verify_xff_header %v, xff_trusted_hosts %v", after["verify_xff_header"], after["xff_trusted_hosts"])
	}
	for k, v := range switches {
		if k != "verify_xff_header" && flag(after[k]) != v[0] {
			t.Errorf("switch %s changed from %s to %v", k, v[0], after[k])
		}
	}
	if fmt.Sprint(after["local_ranges"]) != fmt.Sprint(before["local_ranges"]) || fmt.Sprint(after["url_base"]) != fmt.Sprint(before["url_base"]) {
		t.Errorf("locked values changed: local_ranges %v → %v, url_base %v → %v", before["local_ranges"], after["local_ranges"], before["url_base"], after["url_base"])
	}
	if a := sabPost(t, &web, "config/special", "config/special/save", url.Values{"local_ranges": {"192.0.2.0/24"}}); a.status != http.StatusForbidden {
		t.Errorf("saving local_ranges on the Special page answered %d, want 403", a.status)
	}
}

func TestSabFieldsOfVersion52AndFetchDuplicatesOfAFeed(t *testing.T) {
	c := session(t)
	misc, _ := sabSection(t, "misc")["misc"].(map[string]any)
	for _, k := range []string{"direct_decode", "par2_quick_verify", "par2_threads", "par2_file_threads", "xff_trusted_hosts", "web_color"} {
		if _, ok := misc[k]; !ok {
			t.Errorf("SABnzbd has no %s, arrhub shows it", k)
		}
	}
	for _, k := range []string{"web_dir", "par_option", "html_login", "assembler_max_queue_size"} {
		if v, ok := misc[k]; ok {
			t.Errorf("SABnzbd still has %s = %v, arrhub dropped it", k, v)
		}
	}
	const feed = "arrhubtest-dupes"
	t.Cleanup(func() { direct(t, "mode", "del_config", "section", "rss", "keyword", feed) })
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "rss", "keyword", feed, "uri", "/tmp/arrhubtest-none.xml", "enable", "0"))
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "rss", "keyword", feed, "fetch_duplicates", "1"))
	rss, _ := sabSection(t, "rss")["rss"].([]any)
	found := false
	for _, f := range rss {
		if m, _ := f.(map[string]any); m["name"] == feed {
			found = true
			if fmt.Sprint(m["fetch_duplicates"]) != "1" && m["fetch_duplicates"] != true {
				t.Errorf("fetch_duplicates of the feed = %v, want on", m["fetch_duplicates"])
			}
		}
	}
	if !found {
		t.Errorf("feed %s missing: %v", feed, rss)
	}
}

func TestSabRSSFeedResultsHideTheIndexerKeyAndDownloadWithTheRealLink(t *testing.T) {
	c := session(t)
	web := *c
	web.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	const (
		feed    = "arrhubtest-rss"
		file    = "/tmp/arrhubtest-feed.xml"
		itemKey = "FEEDITEMKEY0123456789"
		job     = "Arrhubtest.Rss.S01E01.720p"
	)
	link := "http://127.0.0.1:8080/api?mode=version&apikey=" + itemKey
	route := func(path string, pairs ...string) answer {
		q := url.Values{}
		for i := 0; i+1 < len(pairs); i += 2 {
			q.Add(pairs[i], pairs[i+1])
		}
		return fetch(t, &web, http.MethodGet, arrhub+"/api/i/sabnzbd/"+path+"?"+q.Encode(), nil, nil)
	}
	action := func(path string, pairs ...string) answer {
		t.Helper()
		q := url.Values{}
		for i := 0; i+1 < len(pairs); i += 2 {
			q.Add(pairs[i], pairs[i+1])
		}
		return sabPost(t, &web, "config", path, q)
	}
	sawRedirect := func(what string, a answer) {
		t.Helper()
		if a.status != http.StatusFound && a.status != http.StatusSeeOther {
			t.Fatalf("%s answered %d %s, want the redirect of SABnzbd", what, a.status, a.body)
		}
	}
	inContainer(t, "arrhubtest-sabnzbd-1", "cat > "+file+" <<'EOF'\n"+`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>arrhubtest</title><item><title>`+job+`</title><link>`+strings.ReplaceAll(link, "&", "&amp;")+`</link><pubDate>Sun, 13 Dec 2026 12:00:00 +0000</pubDate></item></channel></rss>`+"\nEOF")
	t.Cleanup(func() {
		h, _ := direct(t, "mode", "queue", "search", job)["queue"].(map[string]any)
		slots, _ := h["slots"].([]any)
		for _, s := range slots {
			direct(t, "mode", "queue", "name", "delete", "value", s.(map[string]any)["nzo_id"].(string), "del_files", "1")
		}
		direct(t, "mode", "del_config", "section", "rss", "keyword", feed)
		inContainer(t, "arrhubtest-sabnzbd-1", "rm -f "+file)
	})

	sawRedirect("add_rss_feed", action("config/rss/add_rss_feed", "feed_new_name", feed, "uri", file, "enable", "0"))
	if a := action("config/rss/test_rss_feed", "feed", feed); a.status != http.StatusOK || len(bytes.TrimSpace(a.body)) > 0 {
		t.Fatalf("test_rss_feed answered %d %s, want 200 without errors", a.status, a.body)
	}
	page := route("config/rss", "feed", feed)
	if page.status != http.StatusOK || bytes.Contains(page.body, []byte(itemKey)) || !bytes.Contains(page.body, []byte(job)) {
		t.Fatalf("results page: status %d, shows the item %v, shows the key %v", page.status, bytes.Contains(page.body, []byte(job)), bytes.Contains(page.body, []byte(itemKey)))
	}
	shown := strings.ReplaceAll(link, itemKey, "(hidden)")
	if !bytes.Contains(page.body, []byte(strings.ReplaceAll(shown, "&", "&amp;"))) {
		t.Fatalf("the result link is not shown as %s", shown)
	}

	sawRedirect("download", action("config/rss/download", "feed", feed, "url", shown, "nzbname", job))
	if queued := func() bool {
		for range 20 {
			h, _ := direct(t, "mode", "queue", "search", job)["queue"].(map[string]any)
			if slots, _ := h["slots"].([]any); len(slots) > 0 {
				return true
			}
			time.Sleep(250 * time.Millisecond)
		}
		return false
	}(); !queued {
		t.Errorf("SABnzbd did not queue %s: it only downloads links of its feed results, so arrhub did not send the real link", job)
	}

	sawRedirect("del_rss_feed", action("config/rss/del_rss_feed", "feed", feed))
	sawRedirect("clear_server", action("config/server/clear_server", "server", "arrhubtest-none"))
	if rss, _ := sabSection(t, "rss")["rss"].([]any); strings.Contains(toJSON(rss), feed) {
		t.Errorf("feeds after deleting: %v", rss)
	}
}

func TestSabWarningsAreClearedAndSabRestartsThroughTheProxy(t *testing.T) {
	c := session(t)
	const id = "arrhubtest-sabspare"
	remove := func() { fetch(t, c, http.MethodDelete, arrhub+"/api/instances/"+id, nil, nil) }
	remove()
	t.Cleanup(remove)
	spare := map[string]any{"id": id, "type": "sabnzbd", "name": "Spare", "url": "http://sabspare:8080", "apiKey": strings.Repeat("a", 32)}
	if a := fetch(t, c, http.MethodPost, arrhub+"/api/instances", spare, nil); a.status >= 300 {
		t.Fatalf("adding the spare SABnzbd answered %d %s (is the service sabspare running?)", a.status, a.body)
	}
	call := func(pairs ...string) answer {
		return fetch(t, c, http.MethodGet, arrhub+"/api/i/"+id+"/api?"+sabQuery(pairs...), nil, nil)
	}
	warnings := func() []any {
		t.Helper()
		list, ok := mustOK(t, call("mode", "warnings"))["warnings"].([]any)
		if !ok {
			t.Fatal("no list of warnings")
		}
		return list
	}
	warn := func() {
		t.Helper()
		inContainer(t, "arrhubtest-sabspare-1", "curl -s 'http://localhost:8080/api?mode=queue&apikey=wrong'")
		if len(warnings()) == 0 {
			t.Fatal("a wrong key leaves no warning, the test needs one")
		}
	}
	warn()
	mustOK(t, call("mode", "warnings", "name", "clear"))
	if left := warnings(); len(left) != 0 {
		t.Errorf("warnings after clearing: %v", left)
	}
	warn()
	mustOK(t, call("mode", "restart"))
	for deadline := time.Now().Add(60 * time.Second); time.Now().Before(deadline); time.Sleep(time.Second) {
		var out struct{ Warnings []any }
		if a := call("mode", "warnings"); a.status == http.StatusOK && json.Unmarshal(a.body, &out) == nil && out.Warnings != nil && len(out.Warnings) == 0 {
			return
		}
	}
	t.Error("SABnzbd is not back without its old warnings 60 seconds after the restart")
}
