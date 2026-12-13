//go:build integration

package testenv

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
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
	t.Cleanup(func() {
		direct(t, "mode", "del_config", "section", "servers", "keyword", "arrhubtest-server")
		direct(t, "mode", "del_config", "section", "categories", "keyword", "arrhubtestcat")
		direct(t, "mode", "del_config", "section", "sorters", "keyword", "arrhubtestsorter")
		direct(t, "mode", "set_config", "section", "misc", "keyword", "schedlines", "value", "")
	})

	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "servers", "name", "arrhubtest-server", "displayname", "arrhubtest-server", "host", "news.invalid", "port", "563", "username", "u", "connections", "1", "ssl", "1", "enable", "0", "password", "Serverpw-arrhubtest"))
	shown := viaProxy(t, c, "mode", "get_config", "section", "servers")
	if strings.Contains(string(shown.body), "Serverpw-arrhubtest") || !strings.Contains(string(shown.body), "**********") {
		t.Errorf("server password through arrhub: %s", shown.body)
	}
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "servers", "name", "arrhubtest-server", "connections", "2", "notes", "x"))
	if srv := sabSection(t, "servers")["servers"].([]any)[0].(map[string]any); srv["connections"] != 2.0 || srv["host"] != "news.invalid" {
		t.Errorf("server after the edit: %v", srv)
	}
	test := mustOK(t, viaProxy(t, c, "mode", "config", "name", "test_server", "server", "arrhubtest-server", "host", "news.invalid", "port", "563", "username", "u", "password", "**********", "connections", "1", "ssl", "1", "ssl_verify", "3", "timeout", "5"))
	if v, _ := test["value"].(map[string]any); v == nil || v["result"] != false || v["message"] == "" {
		t.Errorf("test_server answer: %v", test)
	}
	mustOK(t, viaProxy(t, c, "mode", "del_config", "section", "servers", "keyword", "arrhubtest-server"))
	if n := len(sabSection(t, "servers")["servers"].([]any)); n != 0 {
		t.Errorf("%d servers left", n)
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
	lines, _ := sabSection(t, "misc")["misc"].(map[string]any)["schedlines"].([]any)
	if len(lines) != 2 || lines[0] != "1 0 6 1234567 resume" {
		t.Errorf("schedlines: %v", lines)
	}
	mustOK(t, viaProxy(t, c, "mode", "set_config", "section", "misc", "keyword", "schedlines", "value", ""))
	if lines, _ := sabSection(t, "misc")["misc"].(map[string]any)["schedlines"].([]any); len(lines) != 0 {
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
