//go:build integration

package testenv

import (
	"bytes"
	"cmp"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"os"
	"strings"
	"testing"
	"time"
)

var arrhub = cmp.Or(os.Getenv("ARRHUB_TESTENV_URL"), "http://127.0.0.1:9797")

const (
	user     = "admin"
	password = "arrhub-testenv"
)

var instances = []struct{ id, url, key, path string }{
	{"sonarr", "http://127.0.0.1:8989", "11111111111111111111111111111111", "/api/v3/config/ui"},
	{"sonarr2", "http://127.0.0.1:8990", "22222222222222222222222222222222", "/api/v3/config/ui"},
	{"radarr", "http://127.0.0.1:7878", "33333333333333333333333333333333", "/api/v3/config/ui"},
	{"prowlarr", "http://127.0.0.1:9696", "44444444444444444444444444444444", "/api/v1/config/ui"},
	{"sabnzbd", "http://127.0.0.1:8080", "55555555555555555555555555555555", "/api?mode=get_config&section=misc&keyword=language&output=json"},
}

type check struct {
	Version, Error string
	Errors         int
}

type answer struct {
	status      int
	contentType string
	body        []byte
}

func fetch(t *testing.T, c *http.Client, method, url string, body any, header http.Header) answer {
	t.Helper()
	var r io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, url, r)
	if err != nil {
		t.Fatal(err)
	}
	for k, v := range header {
		req.Header[k] = v
	}
	req.Header.Set("X-Arrhub", "1")
	req.Header.Set("Sec-Fetch-Site", "same-origin")
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.Do(req)
	if err != nil {
		t.Fatalf("%s %s: %v (is the test environment running? see testenv/README.md)", method, url, err)
	}
	defer func() { _ = resp.Body.Close() }()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return answer{resp.StatusCode, resp.Header.Get("Content-Type"), b}
}

func waitReady(t *testing.T) {
	t.Helper()
	deadline := time.Now().Add(30 * time.Second)
	for {
		resp, err := http.Get(arrhub + "/healthz")
		if err == nil {
			_ = resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				return
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("arrhub did not answer %s/healthz with 200 within 30 seconds (is the test environment running? see testenv/README.md)", arrhub)
		}
		time.Sleep(250 * time.Millisecond)
	}
}

func session(t *testing.T) *http.Client {
	t.Helper()
	waitReady(t)
	jar, _ := cookiejar.New(nil)
	c := &http.Client{Jar: jar, Timeout: 30 * time.Second}
	var status struct{ SetupRequired, SetupOpen bool }
	_ = json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/auth/status", nil, nil).body, &status)
	step := "/api/auth/login"
	body := map[string]string{"username": user, "password": password}
	if status.SetupRequired {
		if !status.SetupOpen {
			t.Fatal("arrhub has no login yet and its 30 minutes for the setup are over: restart arrhub, see testenv/README.md")
		}
		step = "/api/auth/setup"
		body["mode"] = "local"
	}
	if a := fetch(t, c, http.MethodPost, arrhub+step, body, nil); a.status != http.StatusNoContent {
		t.Fatalf("%s answered %d %s; the arrhub volume holds another login, recreate it as described in testenv/README.md", step, a.status, a.body)
	}
	return c
}

func TestSetupIsClosedOnceTheLoginExists(t *testing.T) {
	c := session(t)
	var status struct{ SetupRequired, SetupOpen bool }
	_ = json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/auth/status", nil, nil).body, &status)
	if status.SetupRequired || status.SetupOpen {
		t.Errorf("status after the setup: %+v", status)
	}
	for _, body := range []map[string]string{{"mode": "local", "username": "mallory", "password": "another long password"}, {"mode": "none"}} {
		if a := fetch(t, &http.Client{Timeout: 30 * time.Second}, http.MethodPost, arrhub+"/api/auth/setup", body, nil); a.status != http.StatusConflict {
			t.Errorf("setup %s answered %d %s, want 409", body["mode"], a.status, a.body)
		}
	}
	if a := fetch(t, c, http.MethodGet, arrhub+"/api/instances", nil, nil); a.status != http.StatusOK {
		t.Errorf("session lost after rejected setups: %d", a.status)
	}
}

func TestEveryAppShowsItsOriginalPageThroughArrhub(t *testing.T) {
	c := session(t)
	for _, in := range instances {
		base := arrhub + "/app/" + in.id
		page := fetch(t, c, http.MethodGet, base+"/", nil, nil)
		if page.status != http.StatusOK || !strings.HasPrefix(page.contentType, "text/html") || !bytes.Contains(page.body, []byte("/app/"+in.id+"/")) {
			t.Errorf("%s: start page answered %d %s without its address under arrhub", in.id, page.status, page.contentType)
		}
		path := in.path
		if in.id == "sabnzbd" {
			path += "&apikey=" + in.key
		}
		if a := fetch(t, c, http.MethodGet, base+path, nil, nil); a.status != http.StatusOK || !json.Valid(a.body) {
			t.Errorf("%s: %s answered %d %.200s", in.id, in.path, a.status, a.body)
		}
		if a := fetch(t, &http.Client{Timeout: 30 * time.Second}, http.MethodGet, base+in.path, nil, nil); a.status != http.StatusUnauthorized {
			t.Errorf("%s: without login answered %d, want 401", in.id, a.status)
		}
	}
}

func TestCheckReachesEveryInstance(t *testing.T) {
	c := session(t)
	for _, in := range instances {
		if got := checkOf(t, c, in.id); got.Version == "" || got.Error != "" {
			t.Errorf("%s: %+v", in.id, got)
		}
	}
}

func checkOf(t *testing.T, c *http.Client, id string) (out check) {
	t.Helper()
	a := fetch(t, c, http.MethodGet, arrhub+"/api/instances/"+id+"/check", nil, nil)
	if err := json.Unmarshal(a.body, &out); err != nil || a.status != http.StatusOK {
		t.Fatalf("check of %s answered %d %s", id, a.status, a.body)
	}
	return out
}

func TestLanguageIsSetInEveryApp(t *testing.T) {
	c := session(t)
	direct := func(i int) string {
		in := instances[i]
		sep := "?"
		if strings.Contains(in.path, "?") {
			sep = "&"
		}
		return string(fetch(t, c, http.MethodGet, in.url+in.path+sep+"apikey="+in.key, nil, nil).body)
	}
	set := func(lang string) {
		if a := fetch(t, c, http.MethodPut, arrhub+"/api/language", map[string]string{"language": lang}, nil); a.status != http.StatusOK || strings.TrimSpace(string(a.body)) != `{"failed":[]}` {
			t.Fatalf("language %s answered %d %s", lang, a.status, a.body)
		}
	}
	t.Cleanup(func() { set("en") })
	set("en")
	english := make([]string, len(instances))
	for i := range instances {
		english[i] = direct(i)
	}
	set("de")
	for i, in := range instances {
		if now := direct(i); now == english[i] {
			t.Errorf("%s still has the same language: %s", in.id, now)
		}
	}
	set("en")
	for i, in := range instances {
		if now := direct(i); now != english[i] {
			t.Errorf("%s: more than the language changed:\n%s\n%s", in.id, english[i], now)
		}
	}
}

func TestUnreachableInstanceIsReportedQuickly(t *testing.T) {
	c := session(t)
	add := map[string]string{"id": "unreachable", "type": "sonarr", "url": "http://10.255.255.1:8989", "apiKey": "unused"}
	fetch(t, c, http.MethodDelete, arrhub+"/api/instances/unreachable", nil, nil)
	if a := fetch(t, c, http.MethodPost, arrhub+"/api/instances", add, nil); a.status != http.StatusNoContent {
		t.Fatalf("adding the instance answered %d %s", a.status, a.body)
	}
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, arrhub+"/api/instances/unreachable", nil, nil) })
	start := time.Now()
	if got := checkOf(t, c, "unreachable"); got.Error == "" {
		t.Errorf("check of an unreachable instance: %+v", got)
	}
	if a := fetch(t, c, http.MethodGet, arrhub+"/app/unreachable/", nil, nil); a.status != http.StatusBadGateway {
		t.Errorf("page of an unreachable instance answered %d, want 502", a.status)
	}
	if took := time.Since(start); took > 14*time.Second {
		t.Errorf("both answers took %v, want under 14 s (the connect timeout is 5 s each)", took)
	}
}

func TestUnknownHostNameIsRejected(t *testing.T) {
	waitReady(t)
	for host, want := range map[string]int{"rebind.example": http.StatusForbidden, "localhost:9797": http.StatusOK, "127.0.0.1:9797": http.StatusOK} {
		req, err := http.NewRequest(http.MethodGet, arrhub+"/api/auth/status", nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Host = host
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != want || want == http.StatusForbidden && !strings.Contains(string(b), "ARRHUB_HOSTS") {
			t.Errorf("Host %s answered %d %s, want %d", host, resp.StatusCode, b, want)
		}
	}
}
