//go:build integration

package testenv

import (
	"bytes"
	"cmp"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"os/exec"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

var arrhub = cmp.Or(os.Getenv("ARRHUB_TESTENV_URL"), "http://127.0.0.1:9797")

const (
	user      = "admin"
	password  = "arrhub-testenv"
	sabNzbKey = "66666666666666666666666666666666"
)

type instance struct {
	id, url, key string
	paths        []string
}

var instances = []instance{
	{"sonarr", "http://127.0.0.1:8989", "11111111111111111111111111111111", []string{"/api/v3/series", "/api/v3/history?page=1&pageSize=7"}},
	{"sonarr2", "http://127.0.0.1:8990", "22222222222222222222222222222222", []string{"/api/v3/history?page=1&pageSize=7"}},
	{"radarr", "http://127.0.0.1:7878", "33333333333333333333333333333333", []string{"/api/v3/movie", "/api/v3/history?page=1&pageSize=7"}},
	{"prowlarr", "http://127.0.0.1:9696", "44444444444444444444444444444444", []string{"/api/v1/indexer", "/api/v1/history?page=1&pageSize=7"}},
	{"sabnzbd", "http://127.0.0.1:8080", "55555555555555555555555555555555", []string{"/api?mode=get_cats&output=json", "/api?mode=get_cats&output=xml"}},
}

type instanceCheck struct {
	ID        string
	Reachable bool
	Version   string
	Error     string
}

type lock struct {
	IP, Kind string
	Seconds  int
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

func TestProxyAnswersLikeTheInstance(t *testing.T) {
	c := session(t)
	direct := &http.Client{Timeout: 30 * time.Second}
	for _, in := range instances {
		for _, p := range in.paths {
			t.Run(in.id+p, func(t *testing.T) {
				h := http.Header{}
				u := in.url + p
				if in.id == "sabnzbd" {
					u += "&apikey=" + in.key
				} else {
					h.Set("X-Api-Key", in.key)
				}
				want := fetch(t, direct, http.MethodGet, u, nil, h)
				got := fetch(t, c, http.MethodGet, arrhub+"/api/i/"+in.id+p, nil, nil)
				if want.status != http.StatusOK {
					t.Fatalf("direct request answered %d, the test key does not work", want.status)
				}
				if got.status != want.status || got.contentType != want.contentType || !bytes.Equal(got.body, want.body) {
					t.Fatalf("proxy answered %d %q %s, instance %d %q %s", got.status, got.contentType, got.body, want.status, want.contentType, want.body)
				}
			})
		}
	}
}

func TestProxyKeepsQueryParameters(t *testing.T) {
	c := session(t)
	var page struct{ PageSize int }
	if err := json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/i/sonarr/api/v3/history?page=1&pageSize=7", nil, nil).body, &page); err != nil || page.PageSize != 7 {
		t.Fatalf("pageSize = %d (%v), want 7", page.PageSize, err)
	}
	if ct := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/api?mode=get_cats&output=xml", nil, nil).contentType; !strings.Contains(ct, "xml") {
		t.Fatalf("SABnzbd with output=xml answered %q", ct)
	}
}

func TestProxyNeedsNoKeyFromTheBrowserAndIgnoresOne(t *testing.T) {
	c := session(t)
	for _, in := range instances {
		if a := fetch(t, &http.Client{Timeout: 30 * time.Second}, http.MethodGet, in.url+in.paths[0], nil, nil); a.status < 400 {
			t.Fatalf("%s answers %d without a key, the test proves nothing", in.id, a.status)
		}
		h := http.Header{"X-Api-Key": {"wrong"}}
		sep := "?"
		if strings.Contains(in.paths[0], "?") {
			sep = "&"
		}
		if a := fetch(t, c, http.MethodGet, arrhub+"/api/i/"+in.id+in.paths[0]+sep+"apikey=wrong", nil, h); a.status != http.StatusOK {
			t.Fatalf("%s via arrhub with a wrong browser key answered %d %s", in.id, a.status, a.body)
		}
	}
}

func TestDiagnosticsReachesAllInstances(t *testing.T) {
	c := session(t)
	var diag struct{ Instances []instanceCheck }
	if err := json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/diag", nil, nil).body, &diag); err != nil {
		t.Fatal(err)
	}
	for _, in := range instances {
		i := slices.IndexFunc(diag.Instances, func(d instanceCheck) bool { return d.ID == in.id })
		if i < 0 {
			t.Errorf("%s missing in /api/diag", in.id)
		} else if d := diag.Instances[i]; !d.Reachable || d.Version == "" {
			t.Errorf("%s: reachable=%v version=%q error=%q", d.ID, d.Reachable, d.Version, d.Error)
		}
	}
}

func TestUnreachableInstanceAnswers502Quickly(t *testing.T) {
	c := session(t)
	add := map[string]string{"id": "unreachable", "type": "sonarr", "url": "http://10.255.255.1:8989", "apiKey": "unused"}
	fetch(t, c, http.MethodDelete, arrhub+"/api/instances/unreachable", nil, nil)
	if a := fetch(t, c, http.MethodPost, arrhub+"/api/instances", add, nil); a.status != http.StatusNoContent {
		t.Fatalf("adding the instance answered %d %s", a.status, a.body)
	}
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, arrhub+"/api/instances/unreachable", nil, nil) })
	start := time.Now()
	a := fetch(t, c, http.MethodGet, arrhub+"/api/i/unreachable/api/v3/series", nil, nil)
	took := time.Since(start)
	var e struct{ Error string }
	_ = json.Unmarshal(a.body, &e)
	if a.status != http.StatusBadGateway || !strings.HasPrefix(e.Error, "unreachable unreachable: ") || took > 8*time.Second {
		t.Fatalf("answered %d %q after %v, want 502 within 8 s (the connect timeout is 5 s)", a.status, e.Error, took)
	}
}

func TestHealthzWithoutLogin(t *testing.T) {
	if a := fetch(t, &http.Client{Timeout: 5 * time.Second}, http.MethodGet, arrhub+"/healthz", nil, nil); a.status != http.StatusOK {
		t.Fatalf("/healthz answered %d", a.status)
	}
}

func TestWrongTokensBlockOnlyTokenChecksOfThisAddress(t *testing.T) {
	c := session(t)
	a := fetch(t, c, http.MethodPost, arrhub+"/api/tokens", map[string]string{"name": "integration", "scope": "read"}, nil)
	var tok struct{ ID, Token string }
	if err := json.Unmarshal(a.body, &tok); a.status != http.StatusCreated || err != nil {
		t.Fatalf("creating a token answered %d %s", a.status, a.body)
	}
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, arrhub+"/api/tokens/"+tok.ID, nil, nil) })
	plain := &http.Client{Timeout: 10 * time.Second}
	var codes []int
	for i := range 6 {
		h := http.Header{"Authorization": {"Bearer ah_" + strings.Repeat("Z", 43)}, "X-Forwarded-For": {fmt.Sprintf("203.0.113.%d", i+1)}}
		codes = append(codes, fetch(t, plain, http.MethodGet, arrhub+"/api/instances", nil, h).status)
	}
	if codes[5] != http.StatusTooManyRequests || slices.ContainsFunc(codes, func(c int) bool { return c != http.StatusUnauthorized && c != http.StatusTooManyRequests }) {
		t.Fatalf("wrong tokens with changing X-Forwarded-For answered %v, want 401 and finally 429", codes)
	}
	if a := fetch(t, plain, http.MethodGet, arrhub+"/api/instances", nil, http.Header{"Authorization": {"Bearer " + tok.Token}}); a.status != http.StatusOK {
		t.Errorf("valid token while wrong tokens are blocked answered %d", a.status)
	}
	if a := fetch(t, c, http.MethodGet, arrhub+"/api/instances", nil, nil); a.status != http.StatusOK {
		t.Errorf("session while wrong tokens are blocked answered %d", a.status)
	}
	session(t)
	var diag struct{ Locks []lock }
	if err := json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/diag", nil, nil).body, &diag); err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(diag.Locks, func(l lock) bool {
		return l.Kind == "token" && l.Seconds > 0 && !strings.HasPrefix(l.IP, "203.0.113.")
	}) {
		t.Errorf("diagnostics lists no token block of the real address: %+v", diag.Locks)
	}
}

func TestDiagAnswersByAccess(t *testing.T) {
	c := session(t)
	plain := &http.Client{Timeout: 10 * time.Second}
	token := func(scope string) string {
		a := fetch(t, c, http.MethodPost, arrhub+"/api/tokens", map[string]string{"name": "integration-diag-" + scope, "scope": scope}, nil)
		var tok struct{ ID, Token string }
		if err := json.Unmarshal(a.body, &tok); a.status != http.StatusCreated || err != nil {
			t.Fatalf("creating a %s token answered %d %s", scope, a.status, a.body)
		}
		t.Cleanup(func() { fetch(t, c, http.MethodDelete, arrhub+"/api/tokens/"+tok.ID, nil, nil) })
		return tok.Token
	}
	keys := func(client *http.Client, token string) ([]string, []byte) {
		h := http.Header{}
		if token != "" {
			h.Set("Authorization", "Bearer "+token)
		}
		a := fetch(t, client, http.MethodGet, arrhub+"/api/diag", nil, h)
		if a.status != http.StatusOK {
			t.Fatalf("/api/diag answered %d %s", a.status, a.body)
		}
		var m map[string]json.RawMessage
		if err := json.Unmarshal(a.body, &m); err != nil {
			t.Fatal(err)
		}
		var ks []string
		for k := range m {
			ks = append(ks, k)
		}
		slices.Sort(ks)
		return ks, a.body
	}
	all := []string{"client", "configPath", "instances", "locks", "loginMode", "notices", "trustedProxies", "version"}
	ks, body := keys(plain, token("read"))
	if !slices.Equal(ks, []string{"instances", "version"}) {
		t.Fatalf("read token sees keys %v, want only instances and version", ks)
	}
	var diag struct{ Instances []instanceCheck }
	if err := json.Unmarshal(body, &diag); err != nil {
		t.Fatal(err)
	}
	for _, in := range instances {
		if !slices.ContainsFunc(diag.Instances, func(d instanceCheck) bool { return d.ID == in.id && d.Reachable }) {
			t.Errorf("read token diag: instance %s is missing or unreachable: %+v", in.id, diag.Instances)
		}
	}
	if ks, _ := keys(plain, token("full")); !slices.Equal(ks, all) {
		t.Errorf("full token sees keys %v, want %v", ks, all)
	}
	if ks, _ := keys(c, ""); !slices.Equal(ks, all) {
		t.Errorf("session sees keys %v, want %v", ks, all)
	}
}

func TestBrowserErrorsAreStoredRedactedAndCleared(t *testing.T) {
	c := session(t)
	url := arrhub + "/api/diagnostics/clientlog"
	key := instances[0].key
	report := map[string]string{"kind": "request", "page": "#/diagnostics", "message": "GET /api/overview?apikey=" + key + ": failed", "stack": "integration"}
	if a := fetch(t, c, http.MethodPost, url, report, nil); a.status != http.StatusNoContent {
		t.Fatalf("POST = %d %s", a.status, a.body)
	}
	a := fetch(t, c, http.MethodGet, url, nil, nil)
	if a.status != http.StatusOK || !strings.Contains(string(a.body), "apikey=(hidden)") || strings.Contains(string(a.body), key) {
		t.Fatalf("GET = %d %s, want the entry with the key hidden", a.status, a.body)
	}
	if a := fetch(t, c, http.MethodDelete, url, nil, nil); a.status != http.StatusNoContent {
		t.Fatalf("DELETE = %d %s", a.status, a.body)
	}
	if a := fetch(t, c, http.MethodGet, url, nil, nil); string(a.body) != `{"entries":[]}`+"\n" {
		t.Errorf("after clearing = %s", a.body)
	}
}

func TestUnknownHostNameIsRejected(t *testing.T) {
	c := session(t)
	plain := &http.Client{Timeout: 10 * time.Second}
	for host, want := range map[string]int{"rebind.example": http.StatusForbidden, "localhost:9797": http.StatusOK, "127.0.0.1:9797": http.StatusOK} {
		req, err := http.NewRequest(http.MethodGet, arrhub+"/api/auth/status", nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Host = host
		resp, err := plain.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != want || want == http.StatusForbidden && !strings.Contains(string(b), "ARRHUB_HOSTS") {
			t.Errorf("Host %s answered %d %s, want %d", host, resp.StatusCode, b, want)
		}
	}
	var diag struct{ Notices []string }
	if err := json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/diag", nil, nil).body, &diag); err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(diag.Notices, func(n string) bool {
		return strings.Contains(n, "rebind.example") && strings.Contains(n, "ARRHUB_HOSTS")
	}) {
		t.Errorf("diagnostics notices %q do not name the rejected host", diag.Notices)
	}
}

func addSabDownload(t *testing.T, category string) string {
	t.Helper()
	sab := instances[len(instances)-1]
	nzb := `<?xml version="1.0" encoding="UTF-8"?><nzb xmlns="http://www.newzbin.com/DTD/2003/nzb"><file poster="t" date="1" subject="arrhub-queue-test.bin (1/1)"><groups><group>alt.binaries.test</group></groups><segments><segment bytes="1000" number="1">arrhub-queue-test@example.invalid</segment></segments></file></nzb>`
	var form bytes.Buffer
	mw := multipart.NewWriter(&form)
	fw, _ := mw.CreateFormFile("name", "arrhub-queue-test.nzb")
	_, _ = io.WriteString(fw, nzb)
	_ = mw.Close()
	resp, err := http.Post(sab.url+"/api?mode=addfile&output=json&priority=-2&cat="+category+"&apikey="+sab.key, mw.FormDataContentType(), &form)
	if err != nil {
		t.Fatal(err)
	}
	var added struct {
		NzoIDs []string `json:"nzo_ids"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&added)
	_ = resp.Body.Close()
	if len(added.NzoIDs) != 1 {
		t.Fatalf("SABnzbd did not take the test NZB: %v", added)
	}
	t.Cleanup(func() {
		r, err := http.Get(sab.url + "/api?mode=queue&name=delete&del_files=1&output=json&value=" + added.NzoIDs[0] + "&apikey=" + sab.key)
		if err == nil {
			_ = r.Body.Close()
		}
	})
	return added.NzoIDs[0]
}

func TestQueueListsSabDownloadsAndAllInstances(t *testing.T) {
	sab := instances[len(instances)-1]
	nzo := addSabDownload(t, "*")
	type row struct {
		Instance, Type string
		Sab            struct{ NzoID string }
	}
	var q struct {
		Items       []row
		Downloaders []struct{ Instance string }
		Errors      []struct{ Instance, Error string }
	}
	a := fetch(t, session(t), http.MethodGet, arrhub+"/api/activity/queue", nil, nil)
	if err := json.Unmarshal(a.body, &q); err != nil || a.status != http.StatusOK {
		t.Fatalf("queue answered %d %s", a.status, a.body)
	}
	if len(q.Errors) != 0 {
		t.Errorf("errors = %v, want none", q.Errors)
	}
	if len(q.Downloaders) != 1 || q.Downloaders[0].Instance != sab.id {
		t.Errorf("downloaders = %v, want %s", q.Downloaders, sab.id)
	}
	if !slices.ContainsFunc(q.Items, func(i row) bool {
		return i.Type == "sabnzbd" && i.Instance == sab.id && i.Sab.NzoID == nzo
	}) {
		t.Errorf("the test download %s is missing in %s", nzo, a.body)
	}
}

func TestQueueMergesASonarrRowWithItsSabDownload(t *testing.T) {
	c := session(t)
	sonarr, sab := instances[0], instances[len(instances)-1]
	auth := http.Header{"X-Api-Key": {sonarr.key}}
	client := map[string]any{
		"enable": true, "name": "arrhub-test-sab", "implementation": "Sabnzbd", "configContract": "SabnzbdSettings", "protocol": "usenet", "priority": 1,
		"fields": []map[string]any{{"name": "host", "value": "sabnzbd"}, {"name": "port", "value": 8080}, {"name": "apiKey", "value": sab.key}, {"name": "tvCategory", "value": "tv"}},
	}
	created := fetch(t, http.DefaultClient, http.MethodPost, sonarr.url+"/api/v3/downloadclient", client, auth)
	var made struct{ ID int }
	if err := json.Unmarshal(created.body, &made); err != nil || created.status != http.StatusCreated {
		t.Fatalf("Sonarr did not take the SABnzbd client: %d %s", created.status, created.body)
	}
	t.Cleanup(func() {
		for range 10 {
			fetch(t, http.DefaultClient, http.MethodPost, sonarr.url+"/api/v3/command", map[string]string{"name": "RefreshMonitoredDownloads"}, auth)
			var left struct{ TotalRecords int }
			if json.Unmarshal(fetch(t, http.DefaultClient, http.MethodGet, sonarr.url+"/api/v3/queue", nil, auth).body, &left) == nil && left.TotalRecords == 0 {
				break
			}
			time.Sleep(time.Second)
		}
		fetch(t, http.DefaultClient, http.MethodDelete, fmt.Sprintf("%s/api/v3/downloadclient/%d", sonarr.url, made.ID), nil, auth)
	})
	nzo := addSabDownload(t, "tv")
	type row struct {
		Instance, Type string
		Sab            *struct{ Instance, NzoID string }
	}
	var rows []row
	describe := func() string {
		var parts []string
		for _, r := range rows {
			parts = append(parts, fmt.Sprintf("%s/%s sab=%s/%s", r.Type, r.Instance, r.Sab.Instance, r.Sab.NzoID))
		}
		return strings.Join(parts, ", ")
	}
	deadline := time.Now().Add(40 * time.Second)
	for time.Now().Before(deadline) {
		fetch(t, http.DefaultClient, http.MethodPost, sonarr.url+"/api/v3/command", map[string]string{"name": "RefreshMonitoredDownloads"}, auth)
		var q struct{ Items []row }
		if err := json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/activity/queue", nil, nil).body, &q); err != nil {
			t.Fatal(err)
		}
		rows = nil
		for _, r := range q.Items {
			if r.Sab != nil && r.Sab.NzoID == nzo {
				rows = append(rows, r)
			}
		}
		if len(rows) == 1 && rows[0].Type == "sonarr" || len(rows) > 1 {
			break
		}
		time.Sleep(2 * time.Second)
	}
	if len(rows) != 1 || rows[0].Type != "sonarr" || rows[0].Instance != sonarr.id || rows[0].Sab.Instance != sab.id {
		t.Errorf("rows for download %s = [%s], want one sonarr row with the SABnzbd part attached", nzo, describe())
	}
}

type sabState struct {
	Items []struct {
		Sab struct{ NzoID, Status, Priority string }
	}
	Downloaders []struct {
		Paused            bool
		SpeedLimit        int64
		SpeedLimitPercent int
	}
}

func sabState1(t *testing.T, c *http.Client) sabState {
	t.Helper()
	var s sabState
	if err := json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/activity/queue", nil, nil).body, &s); err != nil || len(s.Downloaders) != 1 {
		t.Fatalf("queue = %+v, err %v", s, err)
	}
	return s
}

func TestSabActionsThroughTheProxyChangeTheQueue(t *testing.T) {
	c := session(t)
	nzo := addSabDownload(t, "*")
	call := func(query string) {
		t.Helper()
		a := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/api?output=json&"+query, nil, nil)
		var r struct {
			Status *bool
			Error  string
		}
		if err := json.Unmarshal(a.body, &r); err != nil || a.status != http.StatusOK || r.Status != nil && !*r.Status {
			t.Fatalf("%s answered %d %s", query, a.status, a.body)
		}
	}
	t.Cleanup(func() {
		call("mode=resume")
		call("mode=config&name=speedlimit&value=0")
	})
	itemOf := func() (status, priority string) {
		for _, i := range sabState1(t, c).Items {
			if i.Sab.NzoID == nzo {
				return i.Sab.Status, i.Sab.Priority
			}
		}
		t.Fatalf("download %s is missing in the queue", nzo)
		return
	}

	call("mode=queue&name=pause&value=" + nzo)
	if st, _ := itemOf(); st != "Paused" {
		t.Errorf("status after pause = %q, want Paused", st)
	}
	call("mode=queue&name=resume&value=" + nzo)
	if st, _ := itemOf(); st == "Paused" {
		t.Errorf("status after resume = %q, want not Paused", st)
	}
	call("mode=queue&name=priority&value=" + nzo + "&value2=1")
	if _, pr := itemOf(); pr != "High" {
		t.Errorf("priority = %q, want High", pr)
	}

	call("mode=pause")
	if !sabState1(t, c).Downloaders[0].Paused {
		t.Error("the downloader is not paused after pause")
	}
	call("mode=resume")
	if sabState1(t, c).Downloaders[0].Paused {
		t.Error("the downloader is still paused after resume")
	}

	call("mode=config&name=speedlimit&value=400K")
	if d := sabState1(t, c).Downloaders[0]; d.SpeedLimit != 400*1024 {
		t.Errorf("speed limit = %d, want %d", d.SpeedLimit, 400*1024)
	}
	call("mode=config&name=speedlimit&value=50")
	if d := sabState1(t, c).Downloaders[0]; d.SpeedLimitPercent != 50 {
		t.Errorf("speed limit percent = %d, want 50", d.SpeedLimitPercent)
	}
	call("mode=config&name=speedlimit&value=0")
	if d := sabState1(t, c).Downloaders[0]; d.SpeedLimit != 0 {
		t.Errorf("speed limit = %d, want none", d.SpeedLimit)
	}

	call("mode=queue&name=delete&del_files=0&value=" + nzo)
	for _, i := range sabState1(t, c).Items {
		if i.Sab.NzoID == nzo {
			t.Errorf("download %s is still in the queue after delete", nzo)
		}
	}
}

func TestSabDownloadChangesItsCategoryThroughTheProxy(t *testing.T) {
	c := session(t)
	nzo := addSabDownload(t, "tv")
	call := func(query string) []byte {
		t.Helper()
		a := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/api?output=json&"+query, nil, nil)
		if a.status != http.StatusOK {
			t.Fatalf("%s answered %d %s", query, a.status, a.body)
		}
		return a.body
	}
	categoryOf := func() string {
		for _, i := range sabCategoryState(t, c) {
			if i.Sab.NzoID == nzo {
				return i.Sab.Category
			}
		}
		t.Fatalf("download %s is missing in the queue", nzo)
		return ""
	}
	var cats struct{ Categories []string }
	if err := json.Unmarshal(call("mode=get_cats"), &cats); err != nil || !slices.Contains(cats.Categories, "movies") || !slices.Contains(cats.Categories, "tv") {
		t.Fatalf("categories = %v, err %v", cats.Categories, err)
	}
	if got := categoryOf(); got != "tv" {
		t.Fatalf("category before = %q, want tv", got)
	}
	call("mode=change_cat&value=" + nzo + "&value2=movies")
	if got := categoryOf(); got != "movies" {
		t.Errorf("category after change_cat = %q, want movies", got)
	}
}

func sabCategoryState(t *testing.T, c *http.Client) []struct {
	Sab struct{ NzoID, Category string }
} {
	t.Helper()
	var q struct {
		Items []struct {
			Sab struct{ NzoID, Category string }
		}
	}
	if err := json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/activity/queue", nil, nil).body, &q); err != nil {
		t.Fatal(err)
	}
	return q.Items
}

func TestArrQueueRemovalsReachTheInstance(t *testing.T) {
	c := session(t)
	flags := "removeFromClient=false&blocklist=true&skipRedownload=true&changeCategory=false"
	one := fetch(t, c, http.MethodDelete, arrhub+"/api/i/sonarr/api/v3/queue/999999?"+flags, nil, nil)
	if one.status != http.StatusNotFound || !strings.Contains(string(one.body), "NotFound") {
		t.Errorf("single removal answered %d %s, want Sonarr's 404", one.status, one.body)
	}
	bulk := fetch(t, c, http.MethodDelete, arrhub+"/api/i/sonarr/api/v3/queue/bulk?"+flags, map[string][]int{"ids": {999998, 999999}}, nil)
	if bulk.status != http.StatusNotFound && bulk.status != http.StatusOK {
		t.Errorf("bulk removal answered %d %s, want Sonarr's answer", bulk.status, bulk.body)
	}
	for _, app := range []string{"sonarr", "radarr"} {
		grab := fetch(t, c, http.MethodPost, arrhub+"/api/i/"+app+"/api/v3/queue/grab/999999", nil, nil)
		if grab.status != http.StatusNotFound || !strings.Contains(string(grab.body), "NotFound") {
			t.Errorf("%s grab answered %d %s, want the app's 404", app, grab.status, grab.body)
		}
		grabBulk := fetch(t, c, http.MethodPost, arrhub+"/api/i/"+app+"/api/v3/queue/grab/bulk", map[string][]int{"ids": {999999}}, nil)
		if grabBulk.status != http.StatusNotFound && grabBulk.status != http.StatusOK {
			t.Errorf("%s bulk grab answered %d %s, want the app's answer", app, grabBulk.status, grabBulk.body)
		}
	}
}

func TestHistoryAsksAllInstancesWithoutErrors(t *testing.T) {
	c := session(t)
	var h struct {
		Items []struct {
			Instance, Event, Type string
			EpisodeID             int
		}
		Page      int
		PageSize  int
		Total     int
		Truncated bool
		Errors    []struct{ Instance, Error string }
	}
	a := fetch(t, c, http.MethodGet, arrhub+"/api/activity/history", nil, nil)
	if err := json.Unmarshal(a.body, &h); err != nil || a.status != http.StatusOK {
		t.Fatalf("history answered %d %s", a.status, a.body)
	}
	if len(h.Errors) != 0 || h.Items == nil || h.Page != 1 || h.PageSize != 50 || h.Total != len(h.Items) || h.Truncated {
		t.Errorf("history = %+v, want page 1 of 50, no errors, not truncated", h)
	}
	if !strings.Contains(string(a.body), `"items":[`) || !strings.Contains(string(a.body), `"errors":[]`) {
		t.Errorf("items and errors must be lists, got %s", a.body)
	}
	for _, it := range h.Items {
		if it.Type == "sonarr" && it.EpisodeID == 0 && it.Event != "other" {
			t.Errorf("a Sonarr %s event of %s has no episodeId: %s", it.Event, it.Instance, a.body)
		}
	}
	for _, q := range []string{"?instance=radarr&type=failed", "?instance=sabnzbd", "?page=2", "?type=grabbed", "?fresh=1"} {
		if r := fetch(t, c, http.MethodGet, arrhub+"/api/activity/history"+q, nil, nil); r.status != http.StatusOK || !strings.Contains(string(r.body), `"errors":[]`) {
			t.Errorf("history%s answered %d %s", q, r.status, r.body)
		}
	}
	for _, q := range []string{"?page=0", "?type=bogus", "?instance=nope", "?instance=prowlarr", "?fresh=true"} {
		if r := fetch(t, c, http.MethodGet, arrhub+"/api/activity/history"+q, nil, nil); r.status != http.StatusBadRequest {
			t.Errorf("history%s answered %d, want 400", q, r.status)
		}
	}
}

func TestHistoryActionsReachTheInstances(t *testing.T) {
	c := session(t)
	failed := fetch(t, c, http.MethodPost, arrhub+"/api/i/sonarr/api/v3/history/failed/999999", nil, nil)
	if failed.status != http.StatusNotFound {
		t.Errorf("marking an unknown grab as failed answered %d %s, want Sonarr's 404", failed.status, failed.body)
	}
	retry := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/api?output=json&mode=retry&value=SABnzbd_nzo_unknown", nil, nil)
	if retry.status != http.StatusOK || !strings.Contains(string(retry.body), "item does not exist") {
		t.Errorf("retry of an unknown job answered %d %s, want SABnzbd's JSON answer", retry.status, retry.body)
	}
}

func TestCalendarAsksSonarrAndRadarrWithoutErrors(t *testing.T) {
	c := session(t)
	a := fetch(t, c, http.MethodGet, arrhub+"/api/calendar?start=2026-10-26&end=2026-12-06", nil, nil)
	var cal struct {
		Items []struct {
			Instance, Kind, Status string
			Runtime                int
		}
		Errors []struct{ Instance, Error string }
	}
	if err := json.Unmarshal(a.body, &cal); err != nil || a.status != http.StatusOK {
		t.Fatalf("calendar answered %d %s", a.status, a.body)
	}
	episodes, timed := 0, 0
	for _, it := range cal.Items {
		if it.Kind == "episode" {
			episodes++
			if it.Runtime > 0 {
				timed++
			}
		}
	}
	if episodes > 0 && timed == 0 {
		t.Errorf("%d episodes but none with a runtime: %s", episodes, a.body)
	}
	if len(cal.Errors) != 0 || !strings.Contains(string(a.body), `"items":[`) || !strings.Contains(string(a.body), `"errors":[]`) {
		t.Errorf("calendar = %s, want lists and no errors", a.body)
	}
	for _, it := range cal.Items {
		if it.Instance == "sabnzbd" || it.Instance == "prowlarr" {
			t.Errorf("%s has no calendar", it.Instance)
		}
	}
	for _, q := range []string{"", "?start=2026-11-01", "?start=2026-11-30&end=2026-11-01", "?start=2026-01-01&end=2026-12-31", "?start=x&end=y"} {
		if r := fetch(t, c, http.MethodGet, arrhub+"/api/calendar"+q, nil, nil); r.status != http.StatusBadRequest {
			t.Errorf("calendar%s answered %d, want 400", q, r.status)
		}
	}
}

func TestOverviewReachesAllInstancesWithoutKeys(t *testing.T) {
	c := session(t)
	a := fetch(t, c, http.MethodGet, arrhub+"/api/overview", nil, nil)
	var ov struct {
		Instances []struct {
			ID, Version string
			Reachable   bool
			Errors      []string
			Disks       []struct{ Name string }
			Series      int
			Movies      int
		}
	}
	if err := json.Unmarshal(a.body, &ov); err != nil || a.status != http.StatusOK {
		t.Fatalf("overview answered %d %s", a.status, a.body)
	}
	for _, in := range instances {
		if strings.Contains(string(a.body), in.key) {
			t.Errorf("overview contains the key of %s", in.id)
		}
		found := false
		for _, o := range ov.Instances {
			if o.ID != in.id {
				continue
			}
			found = true
			if !o.Reachable || o.Version == "" || len(o.Errors) != 0 {
				t.Errorf("%s: reachable %v, version %q, errors %v", o.ID, o.Reachable, o.Version, o.Errors)
			}
			if (in.id == "sonarr" || in.id == "radarr" || in.id == "sabnzbd") && len(o.Disks) == 0 {
				t.Errorf("%s has no disks", o.ID)
			}
			if (in.id == "sonarr" && o.Series == 0) || (in.id == "radarr" && o.Movies == 0) {
				t.Errorf("%s has an empty library in the overview", o.ID)
			}
		}
		if !found {
			t.Errorf("%s missing in /api/overview", in.id)
		}
	}
}

func TestOverviewLatestIsBoundedAndSecondCallIsServedFromCache(t *testing.T) {
	c := session(t)
	type reply struct {
		Latest []struct {
			Instance string
			ID       int
			Title    string
		}
		Totals json.RawMessage
	}
	first := fetch(t, c, http.MethodGet, arrhub+"/api/overview", nil, nil)
	var a reply
	if err := json.Unmarshal(first.body, &a); err != nil || first.status != http.StatusOK {
		t.Fatalf("overview answered %d %s", first.status, first.body)
	}
	if a.Latest == nil || len(a.Latest) > 5 {
		t.Fatalf("latest = %v, want an array with at most 5 entries", a.Latest)
	}
	arr := map[string]bool{"sonarr": true, "sonarr2": true, "radarr": true}
	for _, l := range a.Latest {
		if !arr[l.Instance] || l.ID <= 0 || l.Title == "" {
			t.Errorf("bad latest entry %+v", l)
		}
	}
	for _, in := range instances {
		if strings.Contains(string(first.body), in.key) {
			t.Errorf("overview contains the key of %s", in.id)
		}
	}
	start := time.Now()
	second := fetch(t, c, http.MethodGet, arrhub+"/api/overview", nil, nil)
	if elapsed := time.Since(start); elapsed > 300*time.Millisecond {
		t.Errorf("second overview call took %v, want under 300 ms", elapsed)
	}
	var b reply
	if err := json.Unmarshal(second.body, &b); err != nil || second.status != http.StatusOK {
		t.Fatalf("second overview answered %d %s", second.status, second.body)
	}
	if string(a.Totals) != string(b.Totals) {
		t.Errorf("totals changed between calls: %s vs %s", a.Totals, b.Totals)
	}
}

func TestWantedViewParametersAndUnmonitorReachTheApps(t *testing.T) {
	c := session(t)
	for _, tc := range []struct{ id, extra, sort string }{
		{"sonarr", "&includeSeries=true&includeEpisodeFile=true", "series.sortTitle"},
		{"radarr", "", "movieMetadata.year"},
	} {
		for _, filter := range []string{"true", "false"} {
			a := fetch(t, c, http.MethodGet, arrhub+"/api/i/"+tc.id+"/api/v3/wanted/cutoff?page=1&pageSize=50&monitored="+filter+tc.extra+"&sortKey="+tc.sort+"&sortDirection=descending", nil, nil)
			var page struct {
				SortKey       string
				SortDirection string
				Records       []any
			}
			if err := json.Unmarshal(a.body, &page); err != nil || a.status != http.StatusOK || page.SortKey != tc.sort || page.SortDirection != "descending" || page.Records == nil {
				t.Errorf("%s wanted/cutoff monitored=%s answered %d %s", tc.id, filter, a.status, a.body)
			}
		}
	}
	sonarr := fetch(t, c, http.MethodPut, arrhub+"/api/i/sonarr/api/v3/episode/monitor", map[string]any{"episodeIds": []int{}, "monitored": false}, nil)
	radarr := fetch(t, c, http.MethodPut, arrhub+"/api/i/radarr/api/v3/movie/editor", map[string]any{"movieIds": []int{}, "monitored": false}, nil)
	if sonarr.status >= 300 || radarr.status >= 300 {
		t.Errorf("unmonitor answered %d %s and %d %s", sonarr.status, sonarr.body, radarr.status, radarr.body)
	}
}

func TestWantedListsAndEmptySearchCommandsReachTheApps(t *testing.T) {
	c := session(t)
	for _, tc := range []struct{ id, extra string }{{"sonarr", "&includeSeries=true"}, {"sonarr2", "&includeSeries=true"}, {"radarr", ""}} {
		for _, kind := range []string{"missing", "cutoff"} {
			a := fetch(t, c, http.MethodGet, arrhub+"/api/i/"+tc.id+"/api/v3/wanted/"+kind+"?page=1&pageSize=50&monitored=true"+tc.extra, nil, nil)
			var page struct {
				Page, PageSize, TotalRecords int
				Records                      []any
			}
			if err := json.Unmarshal(a.body, &page); err != nil || a.status != http.StatusOK || page.Page != 1 || page.PageSize != 50 || page.Records == nil {
				t.Errorf("%s wanted/%s answered %d %s", tc.id, kind, a.status, a.body)
			}
		}
	}
	for _, tc := range []struct {
		id   string
		body map[string]any
	}{
		{"sonarr", map[string]any{"name": "EpisodeSearch", "episodeIds": []int{}}},
		{"radarr", map[string]any{"name": "MoviesSearch", "movieIds": []int{}}},
	} {
		a := fetch(t, c, http.MethodPost, arrhub+"/api/i/"+tc.id+"/api/v3/command", tc.body, nil)
		var cmd struct{ Name string }
		if err := json.Unmarshal(a.body, &cmd); err != nil || a.status >= 300 || cmd.Name != tc.body["name"] {
			t.Errorf("%s command %v answered %d %s", tc.id, tc.body["name"], a.status, a.body)
		}
	}
}

func TestRadarrCollectionsAndDiscoverAnswerThroughTheProxy(t *testing.T) {
	c := session(t)
	base := arrhub + "/api/i/radarr/api/v3/"
	var collections []struct {
		ID     int
		Title  string
		Movies []struct {
			TmdbID     int
			IsExisting bool
		}
	}
	if a := fetch(t, c, http.MethodGet, base+"collection", nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &collections) != nil {
		t.Fatalf("collection answered %d %s", a.status, a.body)
	}
	for _, col := range collections {
		if col.ID == 0 || col.Title == "" || len(col.Movies) == 0 || col.Movies[0].TmdbID == 0 {
			t.Errorf("collection %+v lacks id, title or movies", col)
		}
	}
	var found []struct {
		TmdbID int
		Title  string
	}
	if a := fetch(t, c, http.MethodGet, base+"importlist/movie?includeRecommendations=true&includeTrending=true&includePopular=true", nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &found) != nil {
		t.Fatalf("importlist/movie answered %d %s", a.status, a.body)
	}
	for _, m := range found {
		if m.TmdbID == 0 || m.Title == "" {
			t.Errorf("suggestion %+v lacks tmdbId or title", m)
		}
	}
}

func TestLibraryListsProfilesAndTagsThroughTheProxy(t *testing.T) {
	c := session(t)
	for _, tc := range []struct{ id, list string }{{"sonarr", "series"}, {"sonarr2", "series"}, {"radarr", "movie"}} {
		base := arrhub + "/api/i/" + tc.id + "/api/v3/"
		var items []struct{ ID int }
		if a := fetch(t, c, http.MethodGet, base+tc.list, nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &items) != nil {
			t.Fatalf("%s %s answered %d %s", tc.id, tc.list, a.status, a.body)
		}
		var profiles []struct {
			ID   int
			Name string
		}
		if a := fetch(t, c, http.MethodGet, base+"qualityprofile", nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &profiles) != nil || len(profiles) == 0 || profiles[0].Name == "" {
			t.Errorf("%s qualityprofile answered %d %s", tc.id, a.status, a.body)
		}
		var tags []struct{ ID int }
		if a := fetch(t, c, http.MethodGet, base+"tag", nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &tags) != nil {
			t.Errorf("%s tag answered %d %s", tc.id, a.status, a.body)
		}
		if len(items) == 0 {
			continue
		}
		a := fetch(t, c, http.MethodGet, fmt.Sprintf("%s/api/i/%s/MediaCover/%d/poster-250.jpg", arrhub, tc.id, items[0].ID), nil, nil)
		if a.status != http.StatusOK && a.status != http.StatusNotFound {
			t.Errorf("%s poster answered %d", tc.id, a.status)
		}
		if a.status == http.StatusOK && !strings.HasPrefix(a.contentType, "image/") {
			t.Errorf("%s poster has type %q", tc.id, a.contentType)
		}
	}
}

func TestLibraryListFromMemoryFollowsTitlesAddedAndRemovedThroughTheProxy(t *testing.T) {
	c := session(t)
	for _, tc := range testTitles {
		t.Run(tc.id, func(t *testing.T) {
			has := func(id int) bool {
				t.Helper()
				var items []struct{ ID int }
				if a := fetch(t, c, http.MethodGet, tc.base()+tc.list, nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &items) != nil {
					t.Fatalf("%s %s answered %d %s", tc.id, tc.list, a.status, a.body)
				}
				return slices.ContainsFunc(items, func(i struct{ ID int }) bool { return i.ID == id })
			}
			has(0)
			has(0)
			id, _, _ := tc.add(t, c)
			if !has(id) {
				t.Errorf("%s: the list right after adding lacks %d", tc.id, id)
			}
			if a := tc.remove(t, c, id, false); a.status >= 300 {
				t.Fatalf("%s delete answered %d %s", tc.id, a.status, a.body)
			}
			if has(id) {
				t.Errorf("%s: the list right after removing still has %d", tc.id, id)
			}
		})
	}
}

func TestCommandsCanBeFollowedAndMonitoringEndpointsAnswer(t *testing.T) {
	c := session(t)
	base := arrhub + "/api/i/sonarr/api/v3/"
	a := fetch(t, c, http.MethodPost, base+"command", map[string]any{"name": "EpisodeSearch", "episodeIds": []int{}}, nil)
	var cmd struct{ ID int }
	if err := json.Unmarshal(a.body, &cmd); err != nil || a.status >= 300 || cmd.ID == 0 {
		t.Fatalf("command answered %d %s", a.status, a.body)
	}
	final := ""
	for i := 0; i < 20 && final == ""; i++ {
		var st struct{ Status string }
		a = fetch(t, c, http.MethodGet, fmt.Sprintf("%scommand/%d", base, cmd.ID), nil, nil)
		if err := json.Unmarshal(a.body, &st); err != nil || a.status != http.StatusOK || st.Status == "" {
			t.Fatalf("command status answered %d %s", a.status, a.body)
		}
		if st.Status == "completed" || st.Status == "failed" {
			final = st.Status
		} else {
			time.Sleep(500 * time.Millisecond)
		}
	}
	if final == "" {
		t.Error("the command did not end within 10 seconds")
	}
	if a = fetch(t, c, http.MethodPut, base+"episode/monitor", map[string]any{"episodeIds": []int{}, "monitored": true}, nil); a.status >= 300 {
		t.Errorf("episode/monitor answered %d %s", a.status, a.body)
	}
	if a = fetch(t, c, http.MethodGet, base+"episode?seriesId=999999&includeEpisodeFile=true", nil, nil); a.status != http.StatusOK || strings.TrimSpace(string(a.body)) != "[]" {
		t.Errorf("episodes of an unknown series answered %d %s", a.status, a.body)
	}
	if a = fetch(t, c, http.MethodGet, base+"series/999999", nil, nil); a.status != http.StatusNotFound {
		t.Errorf("unknown series answered %d", a.status)
	}
}

type testTitle struct {
	id, list, term, idField string
}

var testTitles = []testTitle{{"sonarr", "series", "seinfeld", "tvdbId"}, {"radarr", "movie", "casablanca 1942", "tmdbId"}}

func (tc testTitle) base() string { return arrhub + "/api/i/" + tc.id + "/api/v3/" }

func patientLookup(t *testing.T, c *http.Client, url string) answer {
	t.Helper()
	a := fetch(t, c, http.MethodGet, url, nil, nil)
	for try := 1; a.status == http.StatusServiceUnavailable && try < 5; try++ {
		time.Sleep(2 * time.Second)
		a = fetch(t, c, http.MethodGet, url, nil, nil)
	}
	return a
}

func (tc testTitle) lookup(t *testing.T, c *http.Client) []map[string]any {
	t.Helper()
	var found []map[string]any
	a := patientLookup(t, c, tc.base()+tc.list+"/lookup?term="+strings.ReplaceAll(tc.term, " ", "%20"))
	if a.status != http.StatusOK || json.Unmarshal(a.body, &found) != nil {
		t.Fatalf("%s lookup answered %d %.300s (503: the metadata server of the app, e.g. SkyHook, failed five times)", tc.id, a.status, a.body)
	}
	if len(found) == 0 || found[0][tc.idField] == nil {
		t.Fatalf("%s lookup of %q found nothing usable", tc.id, tc.term)
	}
	return found
}

func (tc testTitle) add(t *testing.T, c *http.Client) (id int, path, root string) {
	t.Helper()
	body := tc.lookup(t, c)[0]
	if id, _ := body["id"].(float64); id != 0 {
		t.Fatalf("%s: %q is already in the library (id %v), the test needs a title that is not there", tc.id, tc.term, id)
	}
	var roots []struct{ Path string }
	var profiles []struct{ ID int }
	if a := fetch(t, c, http.MethodGet, tc.base()+"rootfolder", nil, nil); json.Unmarshal(a.body, &roots) != nil || len(roots) == 0 {
		t.Fatalf("%s rootfolder answered %d %s", tc.id, a.status, a.body)
	}
	if a := fetch(t, c, http.MethodGet, tc.base()+"qualityprofile", nil, nil); json.Unmarshal(a.body, &profiles) != nil || len(profiles) == 0 {
		t.Fatalf("%s qualityprofile answered %d %s", tc.id, a.status, a.body)
	}
	delete(body, "path")
	delete(body, "added")
	delete(body, "id")
	body["qualityProfileId"] = profiles[0].ID
	body["rootFolderPath"] = roots[0].Path
	body["monitored"] = false
	body["tags"] = []int{}
	if tc.id == "sonarr" {
		body["seasonFolder"], body["seriesType"] = true, "anime"
		body["addOptions"] = map[string]any{"monitor": "none", "searchForMissingEpisodes": false, "searchForCutoffUnmetEpisodes": false}
	} else {
		body["minimumAvailability"] = "inCinemas"
		body["addOptions"] = map[string]any{"monitor": "movieOnly", "searchForMovie": false}
	}
	a := fetch(t, c, http.MethodPost, tc.base()+tc.list, body, nil)
	var created struct {
		ID   int
		Path string
	}
	if json.Unmarshal(a.body, &created) != nil || a.status >= 300 || created.ID == 0 {
		t.Fatalf("%s add answered %d %s", tc.id, a.status, a.body)
	}
	t.Cleanup(func() { tc.remove(t, c, created.ID, false) })
	tc.waitForRefresh(t, c, created.ID)
	return created.ID, created.Path, roots[0].Path
}

func (tc testTitle) waitForRefresh(t *testing.T, c *http.Client, id int) {
	t.Helper()
	name, ids := "RefreshSeries", "seriesIds"
	if tc.id == "radarr" {
		name, ids = "RefreshMovie", "movieIds"
	}
	deadline := time.Now().Add(60 * time.Second)
	for time.Now().Before(deadline) {
		var commands []struct {
			Name, Status string
			Body         map[string]any
		}
		_ = json.Unmarshal(fetch(t, c, http.MethodGet, tc.base()+"command", nil, nil).body, &commands)
		for _, cmd := range commands {
			list, _ := cmd.Body[ids].([]any)
			if cmd.Name == name && slices.Contains(list, any(float64(id))) && cmd.Status != "queued" && cmd.Status != "started" {
				return
			}
		}
		time.Sleep(250 * time.Millisecond)
	}
	t.Errorf("%s: the refresh after adding title %d did not end within 60 seconds", tc.id, id)
}

func (tc testTitle) remove(t *testing.T, c *http.Client, id int, deleteFiles bool) answer {
	t.Helper()
	return tc.removeWithExclusion(t, c, id, deleteFiles, false)
}

func (tc testTitle) removeWithExclusion(t *testing.T, c *http.Client, id int, deleteFiles, exclusion bool) answer {
	t.Helper()
	flag := "addImportListExclusion"
	if tc.id == "radarr" {
		flag = "addImportExclusion"
	}
	return fetch(t, c, http.MethodDelete, fmt.Sprintf("%s%s/%d?deleteFiles=%t&%s=%t", tc.base(), tc.list, id, deleteFiles, flag, exclusion), nil, nil)
}

func (tc testTitle) key(t *testing.T, c *http.Client) int {
	t.Helper()
	return int(tc.lookup(t, c)[0][tc.idField].(float64))
}

func (tc testTitle) watchExclusions(t *testing.T, c *http.Client, key int, wait time.Duration, stopWhenFound bool) []int {
	t.Helper()
	list, path := "importlistexclusion", "importlistexclusion"
	if tc.id == "radarr" {
		list, path = "exclusions/paged?page=1&pageSize=100", "exclusions"
	}
	seen := map[int]bool{}
	var ids []int
	deadline := time.Now().Add(wait)
	for {
		var records []map[string]any
		a := fetch(t, c, http.MethodGet, tc.base()+list, nil, nil)
		if tc.id == "radarr" {
			var page struct{ Records []map[string]any }
			if json.Unmarshal(a.body, &page) != nil && a.status == http.StatusOK {
				t.Fatalf("%s %s answered a page that cannot be read: %s", tc.id, path, a.body)
			}
			records = page.Records
		} else if json.Unmarshal(a.body, &records) != nil && a.status == http.StatusOK {
			t.Fatalf("%s %s answered a list that cannot be read: %s", tc.id, path, a.body)
		}
		if a.status != http.StatusOK {
			t.Fatalf("%s %s answered %d %s", tc.id, path, a.status, a.body)
		}
		for _, r := range records {
			id, _ := r["id"].(float64)
			if got, _ := r[tc.idField].(float64); int(got) == key && !seen[int(id)] {
				seen[int(id)] = true
				ids = append(ids, int(id))
				t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%s%s/%d", tc.base(), path, int(id)), nil, nil) })
			}
		}
		if (stopWhenFound && len(ids) > 0) || time.Now().After(deadline) {
			return ids
		}
		time.Sleep(250 * time.Millisecond)
	}
}

func TestTitlesAreLookedUpAddedAndRemovedThroughTheProxy(t *testing.T) {
	c := session(t)
	for _, tc := range testTitles {
		id, path, root := tc.add(t, c)
		t.Cleanup(func() { tc.remove(t, c, id, true) })
		if !strings.HasPrefix(path, root+"/") {
			t.Errorf("%s: path %q is not below the chosen root folder %q", tc.id, path, root)
		}
		if again, ok := tc.lookup(t, c)[0]["id"].(float64); !ok || int(again) != id {
			t.Errorf("%s: after adding, the lookup says id %v instead of %d", tc.id, again, id)
		}
		var profiles []struct{ ID int }
		if a := fetch(t, c, http.MethodGet, tc.base()+"qualityprofile", nil, nil); json.Unmarshal(a.body, &profiles) != nil || len(profiles) == 0 {
			t.Fatalf("%s qualityprofile answered %d %s", tc.id, a.status, a.body)
		}
		var stored map[string]any
		if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%s%s/%d", tc.base(), tc.list, id), nil, nil); json.Unmarshal(a.body, &stored) != nil {
			t.Fatalf("%s: reading the added title answered %d %s", tc.id, a.status, a.body)
		}
		want := map[string]any{"qualityProfileId": float64(profiles[0].ID)}
		if tc.id == "sonarr" {
			want["seasonFolder"], want["seriesType"] = true, "anime"
		} else {
			want["minimumAvailability"] = "inCinemas"
		}
		for field, v := range want {
			if stored[field] != v {
				t.Errorf("%s: the added title has %s %v, want %v", tc.id, field, stored[field], v)
			}
		}
	}
}

func TestDeletingWithTheExclusionFlagOffLeavesNoExclusionForTheTitle(t *testing.T) {
	c := session(t)
	for _, tc := range testTitles {
		key := tc.key(t, c)
		id, _, _ := tc.add(t, c)
		deleted := false
		t.Cleanup(func() {
			if !deleted {
				tc.remove(t, c, id, true)
			}
		})
		if a := tc.removeWithExclusion(t, c, id, false, false); a.status >= 300 {
			t.Fatalf("%s delete answered %d %s", tc.id, a.status, a.body)
		}
		deleted = true
		if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%s%s/%d", tc.base(), tc.list, id), nil, nil); a.status != http.StatusNotFound {
			t.Errorf("%s: the title still answers %d after the delete", tc.id, a.status)
		}
		if found := tc.watchExclusions(t, c, key, 10*time.Second, false); len(found) != 0 {
			t.Errorf("%s: a delete with the exclusion flag off created %d exclusions for %s %d", tc.id, len(found), tc.idField, key)
		}
	}
}

func TestRadarrSingleDeleteWithExclusionFlagAddsTheExclusion(t *testing.T) {
	c := session(t)
	tc := testTitles[1]
	tmdb := tc.key(t, c)
	id, _, _ := tc.add(t, c)
	deleted := false
	t.Cleanup(func() {
		if !deleted {
			tc.remove(t, c, id, true)
		}
	})
	if a := tc.removeWithExclusion(t, c, id, false, true); a.status >= 300 {
		t.Fatalf("radarr delete answered %d %s", a.status, a.body)
	}
	deleted = true
	if found := tc.watchExclusions(t, c, tmdb, 10*time.Second, true); len(found) != 1 {
		t.Errorf("radarr: a single delete with addImportExclusion=true left %d exclusions for tmdb %d, want 1", len(found), tmdb)
	}
}

func TestLookupMarksTitlesThatAreAlreadyInTheLibrary(t *testing.T) {
	c := session(t)
	for _, tc := range []struct{ id, list, idField, prefix string }{{"sonarr", "series", "tvdbId", "tvdb"}, {"radarr", "movie", "tmdbId", "tmdb"}} {
		base := arrhub + "/api/i/" + tc.id + "/api/v3/"
		var library []map[string]any
		if a := fetch(t, c, http.MethodGet, base+tc.list, nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &library) != nil || len(library) == 0 {
			t.Fatalf("%s %s answered %d %s", tc.id, tc.list, a.status, a.body)
		}
		var found []map[string]any
		term := fmt.Sprintf("%s:%.0f", tc.prefix, library[0][tc.idField])
		if a := patientLookup(t, c, base+tc.list+"/lookup?term="+term); a.status != http.StatusOK || json.Unmarshal(a.body, &found) != nil || len(found) == 0 {
			t.Fatalf("%s lookup %s answered %d %s", tc.id, term, a.status, a.body)
		}
		if found[0]["id"] != library[0]["id"] {
			t.Errorf("%s: lookup %s says id %v, the library has %v", tc.id, term, found[0]["id"], library[0]["id"])
		}
	}
}

func TestEditingATitleSavesTheWholeObjectAndTheHistoryAnswers(t *testing.T) {
	c := session(t)
	for _, tc := range testTitles {
		id, path, _ := tc.add(t, c)
		t.Cleanup(func() { tc.remove(t, c, id, true) })
		url := fmt.Sprintf("%s%s/%d", tc.base(), tc.list, id)
		var item map[string]any
		if a := fetch(t, c, http.MethodGet, url, nil, nil); json.Unmarshal(a.body, &item) != nil || a.status != http.StatusOK {
			t.Fatalf("%s get answered %d %s", tc.id, a.status, a.body)
		}
		item["monitored"] = true
		if tc.id == "sonarr" {
			item["seriesType"] = "anime"
		} else {
			item["minimumAvailability"] = "released"
		}
		if a := fetch(t, c, http.MethodPut, url+"?moveFiles=false", item, nil); a.status >= 300 {
			t.Fatalf("%s put answered %d %s", tc.id, a.status, a.body)
		}
		var saved map[string]any
		if a := fetch(t, c, http.MethodGet, url, nil, nil); json.Unmarshal(a.body, &saved) != nil {
			t.Fatalf("%s get answered %d %s", tc.id, a.status, a.body)
		}
		if saved["monitored"] != true || saved["path"] != path {
			t.Errorf("%s: after the edit monitored=%v path=%v, want true and %s", tc.id, saved["monitored"], saved["path"], path)
		}
		if tc.id == "sonarr" && saved["seriesType"] != "anime" || tc.id == "radarr" && saved["minimumAvailability"] != "released" {
			t.Errorf("%s: the type-specific field was not saved: %v", tc.id, saved)
		}
		history := "history/movie?movieId=%d"
		if tc.id == "sonarr" {
			history = "history/series?seriesId=%d"
		}
		var rows []map[string]any
		if a := fetch(t, c, http.MethodGet, tc.base()+fmt.Sprintf(history, id), nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &rows) != nil {
			t.Errorf("%s history answered %d %s", tc.id, a.status, a.body)
		}
	}
}

func inContainer(t *testing.T, container, script string) string {
	t.Helper()
	out, err := exec.Command("limactl", "shell", "arrhubtest", "docker", "exec", container, "sh", "-c", script).CombinedOutput()
	if err != nil {
		t.Fatalf("in %s %q: %v %s", container, script, err, out)
	}
	return string(out)
}

func runCommand(t *testing.T, c *http.Client, base string, body map[string]any) {
	t.Helper()
	a := fetch(t, c, http.MethodPost, base+"command", body, nil)
	var cmd struct{ ID int }
	if err := json.Unmarshal(a.body, &cmd); err != nil || a.status >= 300 || cmd.ID == 0 {
		t.Fatalf("command %v answered %d %s", body["name"], a.status, a.body)
	}
	for i := 0; i < 60; i++ {
		var st struct{ Status, Message string }
		a = fetch(t, c, http.MethodGet, fmt.Sprintf("%scommand/%d", base, cmd.ID), nil, nil)
		if err := json.Unmarshal(a.body, &st); err != nil || a.status != http.StatusOK {
			t.Fatalf("command status answered %d %s", a.status, a.body)
		}
		switch st.Status {
		case "completed":
			return
		case "failed":
			t.Fatalf("command %v failed: %s", body["name"], st.Message)
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatalf("command %v did not complete within 30 seconds", body["name"])
}

type fileCase struct {
	title                                  testTitle
	container, subdir, original            string
	idKey, filesPath, namingKey, fileIDKey string
	rescan                                 func(id int) map[string]any
}

func TestFilesCanBeListedRenamedAndDeletedThroughTheProxy(t *testing.T) {
	for _, fc := range []fileCase{
		{testTitles[1], "arrhubtest-radarr-1", "", "Casablanca.1942.1080p.BluRay.x264-TEST.mkv", "movieId", "moviefile", "renameMovies", "movieFileId", func(id int) map[string]any { return map[string]any{"name": "RescanMovie", "movieIds": []int{id}} }},
		{testTitles[0], "arrhubtest-sonarr-1", "Season 1/", "Seinfeld.S01E02.720p.HDTV.x264-TEST.mkv", "seriesId", "episodefile", "renameEpisodes", "episodeFileId", func(id int) map[string]any { return map[string]any{"name": "RescanSeries", "seriesId": id} }},
	} {
		t.Run(fc.title.id, func(t *testing.T) { checkFileLifecycle(t, fc) })
	}
}

type dummyFile struct {
	c        *http.Client
	base     string
	id       int
	path     string
	relative string
	files    func() []fileRecord
}

type fileRecord struct {
	ID           int
	RelativePath string
}

func setupDummyFile(t *testing.T, fc fileCase) dummyFile {
	c := session(t)
	base := fc.title.base()
	id, path, _ := fc.title.add(t, c)
	t.Cleanup(func() { fc.title.remove(t, c, id, true) })
	t.Cleanup(func() { inContainer(t, fc.container, "rm -rf '"+path+"'") })

	relative := fc.subdir + fc.original
	inContainer(t, fc.container, "mkdir -p '"+path+"/"+fc.subdir+"' && echo dummy > '"+path+"/"+relative+"'")
	files := func() []fileRecord {
		var list []fileRecord
		if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%s%s?%s=%d", base, fc.filesPath, fc.idKey, id), nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &list) != nil {
			t.Fatalf("%s answered %d %s", fc.filesPath, a.status, a.body)
		}
		return list
	}
	runCommand(t, c, base, fc.rescan(id))
	if list := files(); len(list) != 1 || list[0].RelativePath != relative {
		t.Fatalf("after the rescan there are files %+v", list)
	}
	return dummyFile{c, base, id, path, relative, files}
}

func checkFileLifecycle(t *testing.T, fc fileCase) {
	d := setupDummyFile(t, fc)
	c, base, id, path, relative, files := d.c, d.base, d.id, d.path, d.relative, d.files
	exists := func(rel string) bool {
		return strings.TrimSpace(inContainer(t, fc.container, "[ -e '"+path+"/"+rel+"' ] && echo yes; true")) == "yes"
	}

	var naming map[string]any
	if a := fetch(t, c, http.MethodGet, base+"config/naming", nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &naming) != nil {
		t.Fatalf("config/naming answered %d %s", a.status, a.body)
	}
	namingURL := fmt.Sprintf("%sconfig/naming/%v", base, naming["id"])
	previous := naming[fc.namingKey]
	setRename := func(value any) {
		naming[fc.namingKey] = value
		if a := fetch(t, c, http.MethodPut, namingURL, naming, nil); a.status >= 300 {
			t.Fatalf("config/naming update answered %d %s", a.status, a.body)
		}
	}
	setRename(true)
	t.Cleanup(func() { setRename(previous) })

	var proposals []map[string]any
	if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%srename?%s=%d", base, fc.idKey, id), nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &proposals) != nil {
		t.Fatalf("rename answered %d %s", a.status, a.body)
	}
	if len(proposals) != 1 || proposals[0][fc.fileIDKey] == nil || proposals[0]["existingPath"] == proposals[0]["newPath"] {
		t.Fatalf("rename proposals %v", proposals)
	}
	newPath := proposals[0]["newPath"].(string)
	runCommand(t, c, base, map[string]any{"name": "RenameFiles", fc.idKey: id, "files": []any{proposals[0][fc.fileIDKey]}})

	list := files()
	if len(list) != 1 || list[0].RelativePath != newPath || newPath == relative {
		t.Fatalf("after the rename there are files %+v, want %q", list, newPath)
	}
	if !exists(newPath) || exists(relative) {
		t.Errorf("in the container %q should exist and %q should not", newPath, relative)
	}

	if a := fetch(t, c, http.MethodDelete, fmt.Sprintf("%s%s/%d", base, fc.filesPath, list[0].ID), nil, nil); a.status >= 300 {
		t.Fatalf("%s delete answered %d %s", fc.filesPath, a.status, a.body)
	}
	if left := files(); len(left) != 0 {
		t.Errorf("after the delete there are still files %+v", left)
	}
	if exists(newPath) {
		t.Errorf("%q still exists in the container", newPath)
	}
}

func TestReleaseListsAndGrabsGoThroughTheProxyWithoutIndexers(t *testing.T) {
	c := session(t)
	sonarr, radarr := testTitles[0].base(), testTitles[1].base()
	list := func(url string) {
		t.Helper()
		var releases []struct {
			GUID      string
			IndexerID *int
			Title     string
		}
		a := fetch(t, c, http.MethodGet, url, nil, nil)
		if a.status != http.StatusOK || json.Unmarshal(a.body, &releases) != nil || releases == nil {
			t.Fatalf("%s answered %d %s", url, a.status, a.body)
		}
		for _, r := range releases {
			if r.GUID == "" || r.IndexerID == nil || r.Title == "" {
				t.Errorf("%s: release %+v lacks guid, indexerId or title", url, r)
			}
		}
		t.Logf("%s: %d releases", url, len(releases))
	}

	var series []struct{ ID int }
	if a := fetch(t, c, http.MethodGet, sonarr+"series", nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &series) != nil || len(series) == 0 {
		t.Fatalf("series answered %d %s", a.status, a.body)
	}
	var episodes []struct{ ID, SeasonNumber int }
	if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%sepisode?seriesId=%d", sonarr, series[0].ID), nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &episodes) != nil || len(episodes) == 0 {
		t.Fatalf("episode answered %d %s", a.status, a.body)
	}
	list(fmt.Sprintf("%srelease?episodeId=%d", sonarr, episodes[0].ID))
	list(fmt.Sprintf("%srelease?seriesId=%d&seasonNumber=%d", sonarr, series[0].ID, episodes[0].SeasonNumber))

	var movies []struct{ ID int }
	if a := fetch(t, c, http.MethodGet, radarr+"movie", nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &movies) != nil || len(movies) == 0 {
		t.Fatalf("movie answered %d %s", a.status, a.body)
	}
	list(fmt.Sprintf("%srelease?movieId=%d", radarr, movies[0].ID))

	before := fmt.Sprintf("%+v", sabState1(t, c))
	for _, base := range []string{sonarr, radarr} {
		a := fetch(t, c, http.MethodPost, base+"release", map[string]any{"guid": "arrhub-test-unknown", "indexerId": 1}, nil)
		if a.status != http.StatusNotFound {
			t.Errorf("%s grab of an unknown release answered %d %s, want 404", base, a.status, a.body)
		}
		t.Logf("%s grab answered %d", base, a.status)
	}
	if after := fmt.Sprintf("%+v", sabState1(t, c)); after != before {
		t.Errorf("the SAB queue changed from %s to %s", before, after)
	}
}

type importCase struct {
	title     testTitle
	container string
	name      string
}

var importCases = []importCase{
	{testTitles[1], "arrhubtest-radarr-1", "Casablanca.1942.1080p.BluRay.x264-TEST.mkv"},
	{testTitles[0], "arrhubtest-sonarr-1", "Seinfeld.S01E02.720p.HDTV.x264-TEST.mkv"},
}

func TestManualImportCopiesAndMovesADummyFileThroughTheProxy(t *testing.T) {
	for _, ic := range importCases {
		for _, mode := range []string{"copy", "move"} {
			t.Run(ic.title.id+"/"+mode, func(t *testing.T) { checkManualImport(t, ic, mode) })
		}
	}
}

func checkManualImport(t *testing.T, ic importCase, mode string) {
	c := session(t)
	base := ic.title.base()
	id, path, _ := ic.title.add(t, c)
	t.Cleanup(func() { ic.title.remove(t, c, id, true) })
	t.Cleanup(func() { inContainer(t, ic.container, "rm -rf '"+path+"'") })

	folder := "/tmp/arrhub-import-" + mode
	t.Cleanup(func() { inContainer(t, ic.container, "rm -rf '"+folder+"'") })
	inContainer(t, ic.container, "rm -rf '"+folder+"' && mkdir -p '"+folder+"' && echo dummy > '"+folder+"/"+ic.name+"'")
	source := folder + "/" + ic.name
	exists := func(p string) bool {
		return strings.TrimSpace(inContainer(t, ic.container, "[ -e '"+p+"' ] && echo yes; true")) == "yes"
	}

	var found []map[string]any
	if a := fetch(t, c, http.MethodGet, base+"manualimport?folder="+strings.ReplaceAll(folder, "/", "%2F"), nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &found) != nil {
		t.Fatalf("manualimport answered %d %s", a.status, a.body)
	}
	if len(found) != 1 || found[0]["path"] != source {
		t.Fatalf("manualimport found %v, want only %s", found, source)
	}
	rec := found[0]

	file := map[string]any{"path": source, "quality": rec["quality"], "languages": rec["languages"], "releaseGroup": "", "downloadId": "", "indexerFlags": 0}
	if ic.title.id == "sonarr" {
		var episodes []struct{ ID, SeasonNumber, EpisodeNumber int }
		var episodeID int
		for deadline := time.Now().Add(30 * time.Second); episodeID == 0; time.Sleep(500 * time.Millisecond) {
			if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%sepisode?seriesId=%d", base, id), nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &episodes) != nil {
				t.Fatalf("episode answered %d %s", a.status, a.body)
			}
			for _, e := range episodes {
				if e.SeasonNumber == 1 && e.EpisodeNumber == 2 {
					episodeID = e.ID
				}
			}
			if episodeID == 0 && time.Now().After(deadline) {
				t.Fatalf("no S01E02 in %d episodes after 30 seconds", len(episodes))
			}
		}
		file["seriesId"], file["episodeIds"], file["releaseType"] = id, []int{episodeID}, "singleEpisode"
	} else {
		file["movieId"] = id
	}
	runCommand(t, c, base, map[string]any{"name": "ManualImport", "files": []any{file}, "importMode": mode})

	imported := strings.TrimSpace(inContainer(t, ic.container, "find '"+path+"' -type f"))
	if imported == "" || strings.Contains(imported, "\n") {
		t.Fatalf("below %s there should be exactly one file, got %q", path, imported)
	}
	if got := exists(source); got != (mode == "copy") {
		t.Errorf("%s: source exists is %v", mode, got)
	}
}

func TestUnassignedFilesOfATitleAreListedAndAssignedInPlace(t *testing.T) {
	for _, ic := range importCases {
		t.Run(ic.title.id, func(t *testing.T) {
			c := session(t)
			base := ic.title.base()
			id, path, _ := ic.title.add(t, c)
			t.Cleanup(func() { inContainer(t, ic.container, "rm -rf '"+path+"'") })
			source := path + "/arrhubtest-odd-name.mkv"
			inContainer(t, ic.container, "mkdir -p '"+path+"' && echo dummy > '"+source+"'")

			key, list, own := "movieId", "moviefile", "movieFileId"
			if ic.title.id == "sonarr" {
				key, list, own = "seriesId", "episodefile", "episodeFileId"
			}
			unassigned := func() []map[string]any {
				return slices.DeleteFunc(listOf(t, c, fmt.Sprintf("%smanualimport?%s=%d", base, key, id)), func(r map[string]any) bool {
					n, _ := r[own].(float64)
					return n > 0
				})
			}
			found := unassigned()
			if len(found) != 1 || found[0]["path"] != source {
				t.Fatalf("unassigned files %v, want only %s", found, source)
			}
			rec := found[0]
			file := map[string]any{"path": source, "quality": rec["quality"], "languages": rec["languages"], "releaseGroup": "", "downloadId": "", "indexerFlags": 0, key: id}
			if ic.title.id == "sonarr" {
				file["episodeIds"], file["releaseType"] = []int{episodeOf(t, c, base, id, 1, 2)}, "singleEpisode"
			}
			runCommand(t, c, base, map[string]any{"name": "ManualImport", "files": []any{file}, "importMode": "auto"})
			if files := listOf(t, c, fmt.Sprintf("%s%s?%s=%d", base, list, key, id)); len(files) != 1 || files[0]["path"] != source {
				t.Errorf("files of the title after assigning: %v", files)
			}
			if left := unassigned(); len(left) != 0 {
				t.Errorf("still unassigned: %v", left)
			}
			if got := strings.TrimSpace(inContainer(t, ic.container, "find '"+path+"' -type f")); got != source {
				t.Errorf("files on disk %q, want %q untouched", got, source)
			}
		})
	}
}

func TestBulkEditAndDeleteChangeAllChosenTitlesInOneCallEach(t *testing.T) {
	c := session(t)
	pairs := [][2]testTitle{
		{testTitles[0], {"sonarr", "series", "frasier", "tvdbId"}},
		{testTitles[1], {"radarr", "movie", "metropolis 1927", "tmdbId"}},
	}
	for _, pair := range pairs {
		tc := pair[0]
		t.Run(tc.id, func(t *testing.T) {
			idsKey := "seriesIds"
			if tc.id == "radarr" {
				idsKey = "movieIds"
			}
			first, _, _ := tc.add(t, c)
			t.Cleanup(func() { tc.remove(t, c, first, false) })
			second, _, _ := pair[1].add(t, c)
			t.Cleanup(func() { tc.remove(t, c, second, false) })
			ids := []int{first, second}

			var tag struct{ ID int }
			if a := fetch(t, c, http.MethodPost, tc.base()+"tag", map[string]any{"label": "arrhub-bulk-test"}, nil); a.status >= 300 || json.Unmarshal(a.body, &tag) != nil || tag.ID == 0 {
				t.Fatalf("tag create answered %d %s", a.status, a.body)
			}
			t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%stag/%d", tc.base(), tag.ID), nil, nil) })

			if a := fetch(t, c, http.MethodPut, tc.base()+tc.list+"/editor", map[string]any{idsKey: ids, "monitored": true, "tags": []int{tag.ID}, "applyTags": "replace"}, nil); a.status >= 300 {
				t.Fatalf("editor update answered %d %s", a.status, a.body)
			}
			for _, id := range ids {
				var got struct {
					Monitored bool
					Tags      []int
				}
				if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%s%s/%d", tc.base(), tc.list, id), nil, nil); json.Unmarshal(a.body, &got) != nil || !got.Monitored || !slices.Equal(got.Tags, []int{tag.ID}) {
					t.Errorf("%s %d after the bulk edit: %d %s", tc.id, id, a.status, a.body)
				}
			}

			exclusions := func() []int {
				var page struct{ Records []struct{ ID int } }
				if a := fetch(t, c, http.MethodGet, tc.base()+"exclusions/paged?page=1&pageSize=100", nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &page) != nil {
					t.Fatalf("exclusions/paged answered %d %s", a.status, a.body)
				}
				var found []int
				for _, r := range page.Records {
					found = append(found, r.ID)
				}
				return found
			}
			var before []int
			if tc.id == "radarr" {
				before = exclusions()
			}
			body := map[string]any{idsKey: ids, "deleteFiles": false, "addImportListExclusion": false}
			if tc.id == "radarr" {
				body = map[string]any{idsKey: ids, "deleteFiles": false, "addImportExclusion": true}
			}
			if a := fetch(t, c, http.MethodDelete, tc.base()+tc.list+"/editor", body, nil); a.status >= 300 {
				t.Fatalf("editor delete answered %d %s", a.status, a.body)
			}
			if tc.id == "radarr" {
				var added []int
				for i := 0; i < 20 && len(added) != len(ids); i++ {
					added = added[:0]
					for _, id := range exclusions() {
						if !slices.Contains(before, id) {
							added = append(added, id)
						}
					}
					time.Sleep(250 * time.Millisecond)
				}
				for _, id := range added {
					t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%sexclusions/%d", tc.base(), id), nil, nil) })
				}
				if len(added) != len(ids) {
					t.Errorf("radarr bulk delete with the exclusion flag added %d exclusions, want %d", len(added), len(ids))
				}
			}
			for _, id := range ids {
				if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%s%s/%d", tc.base(), tc.list, id), nil, nil); a.status != http.StatusNotFound {
					t.Errorf("%s %d after the bulk delete answered %d", tc.id, id, a.status)
				}
			}
		})
	}
}

func setField(t *testing.T, provider map[string]any, name string, value any) {
	t.Helper()
	for _, f := range provider["fields"].([]any) {
		if field := f.(map[string]any); field["name"] == name {
			field["value"] = value
			return
		}
	}
	t.Fatalf("provider has no field %s", name)
}

func fieldValue(provider map[string]any, name string) any {
	for _, f := range provider["fields"].([]any) {
		if field := f.(map[string]any); field["name"] == name {
			return field["value"]
		}
	}
	return nil
}

func TestDownloadClientIsTestedAddedAndEditedThroughTheProxy(t *testing.T) {
	c := session(t)
	base := arrhub + "/api/i/sonarr/api/v3/downloadclient"
	sabKey := instances[4].key
	var schemas []map[string]any
	if err := json.Unmarshal(fetch(t, c, http.MethodGet, base+"/schema", nil, nil).body, &schemas); err != nil {
		t.Fatal(err)
	}
	i := slices.IndexFunc(schemas, func(s map[string]any) bool { return s["implementation"] == "Sabnzbd" })
	if i < 0 {
		t.Fatal("schema has no Sabnzbd")
	}
	sab := schemas[i]
	sab["name"] = fmt.Sprintf("arrhub test %d", time.Now().UnixNano())
	sab["enable"] = false
	setField(t, sab, "host", "")
	setField(t, sab, "apiKey", sabKey)

	a := fetch(t, c, http.MethodPost, base+"/test", sab, nil)
	if a.status != http.StatusBadRequest || !strings.Contains(string(a.body), `"propertyName": "Host"`) && !strings.Contains(string(a.body), `"propertyName":"Host"`) {
		t.Fatalf("test with an empty host answered %d %s, want 400 with a failure for Host", a.status, a.body)
	}

	setField(t, sab, "host", "sabnzbd")
	if a := fetch(t, c, http.MethodPost, base+"/test", sab, nil); a.status != http.StatusOK {
		t.Fatalf("test answered %d %s", a.status, a.body)
	}

	a = fetch(t, c, http.MethodPost, base, sab, nil)
	var saved map[string]any
	if a.status != http.StatusCreated || json.Unmarshal(a.body, &saved) != nil {
		t.Fatalf("save answered %d %s", a.status, a.body)
	}
	id := int(saved["id"].(float64))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%s/%d", base, id), nil, nil) })

	var stored map[string]any
	_ = json.Unmarshal(fetch(t, c, http.MethodGet, fmt.Sprintf("%s/%d", base, id), nil, nil).body, &stored)
	if v := fieldValue(stored, "apiKey"); v != "********" {
		t.Fatalf("stored API key comes back as %v, want the mask", v)
	}

	setField(t, stored, "host", "newznab")
	setField(t, stored, "port", 8000)
	setField(t, stored, "urlBase", "nope")
	for _, call := range []struct{ method, url string }{{http.MethodPost, base + "/test"}, {http.MethodPost, arrhub + "/api/i/sonarr/API/V3/DOWNLOADCLIENT/TEST"}} {
		a = fetch(t, c, call.method, call.url, stored, nil)
		if a.status != http.StatusBadRequest || strings.Contains(string(a.body), sabKey) || !strings.Contains(string(a.body), "apikey=(hidden)") {
			t.Fatalf("%s %s with the masked key and a wrong URL base answered %d %s, want 400 without the stored key", call.method, call.url, a.status, a.body)
		}
	}

	setField(t, stored, "host", "sabnzbd")
	setField(t, stored, "port", 8080)
	setField(t, stored, "urlBase", "")
	stored["name"] = stored["name"].(string) + " edited"
	if a := fetch(t, c, http.MethodPut, fmt.Sprintf("%s/%d", base, id), stored, nil); a.status != http.StatusAccepted && a.status != http.StatusOK {
		t.Fatalf("edit answered %d %s", a.status, a.body)
	}
	var again map[string]any
	_ = json.Unmarshal(fetch(t, c, http.MethodGet, fmt.Sprintf("%s/%d", base, id), nil, nil).body, &again)
	if again["name"] != stored["name"] {
		t.Errorf("name after edit = %v, want %v", again["name"], stored["name"])
	}
	if a := fetch(t, c, http.MethodPost, base+"/test", again, nil); a.status != http.StatusOK {
		t.Errorf("test with the masked key after edit answered %d %s, the app must keep the stored key", a.status, a.body)
	}
}

func TestOwnKeysNeverReachTheBrowser(t *testing.T) {
	c := session(t)
	for _, in := range instances {
		for _, p := range []string{"/initialize.json", "/api/v3/config/host", "/API/V1/Config/Host", "/api?mode=get_config&output=json", "/api?mode=get_config&output=xml"} {
			a := fetch(t, c, http.MethodGet, arrhub+"/api/i/"+in.id+p, nil, http.Header{"Range": {"bytes=0-100"}})
			if bytes.Contains(a.body, []byte(in.key)) {
				t.Errorf("%s %s answered %d with the key of the instance", in.id, p, a.status)
			}
		}
	}
	a := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/api?mode=get_config&section=misc&output=json", nil, nil)
	var misc struct {
		Config struct {
			Misc map[string]any `json:"misc"`
		} `json:"config"`
	}
	if err := json.Unmarshal(a.body, &misc); err != nil || misc.Config.Misc["api_key"] != "(hidden)" || misc.Config.Misc["nzb_key"] != "(hidden)" {
		t.Errorf("SABnzbd misc answered %d %s, want both keys hidden", a.status, a.body)
	}
	if a := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/config/general/", nil, nil); a.status != http.StatusForbidden {
		t.Errorf("SABnzbd config/general answered %d, want 403 because arrhub passes on only the pages it uses", a.status)
	}
	if a := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/config", nil, nil); a.status != http.StatusOK || bytes.Contains(a.body, []byte(sabNzbKey)) {
		t.Errorf("SABnzbd config answered %d or shows the NZB key", a.status)
	}
}

func TestHostConfigSavedWithThePlaceholderKeepsTheKey(t *testing.T) {
	c := session(t)
	for _, in := range instances[:4] {
		t.Run(in.id, func(t *testing.T) {
			version := "v3"
			if in.id == "prowlarr" {
				version = "v1"
			}
			url := arrhub + "/api/i/" + in.id + "/api/" + version + "/config/host"
			var host map[string]any
			if a := fetch(t, c, http.MethodGet, url, nil, nil); json.Unmarshal(a.body, &host) != nil || host["apiKey"] != "(hidden)" {
				t.Fatalf("config/host answered %d %s, want apiKey (hidden)", a.status, a.body)
			}
			a := fetch(t, c, http.MethodPut, fmt.Sprintf("%s/%v", url, host["id"]), host, nil)
			if a.status != http.StatusAccepted && a.status != http.StatusOK || bytes.Contains(a.body, []byte(in.key)) {
				t.Fatalf("saving config/host answered %d %s", a.status, a.body)
			}
			req, _ := http.NewRequest(http.MethodGet, in.url+"/api/"+version+"/system/status", nil)
			req.Header.Set("X-Api-Key", in.key)
			resp, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			_ = resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				t.Errorf("%s answers %d to its stored key after saving config/host", in.id, resp.StatusCode)
			}
		})
	}
}

func TestHostConfigSecretsAndLockedFields(t *testing.T) {
	c := session(t)
	for _, in := range instances {
		if in.id != "sonarr" && in.id != "radarr" && in.id != "prowlarr" {
			continue
		}
		t.Run(in.id, func(t *testing.T) {
			version := "v3"
			if in.id == "prowlarr" {
				version = "v1"
			}
			direct := in.url + "/api/" + version + "/config/host"
			viaProxy := arrhub + "/api/i/" + in.id + "/api/" + version + "/config/host"
			header := http.Header{"X-Api-Key": {in.key}}
			read := func() (map[string]any, answer) {
				a := fetch(t, http.DefaultClient, http.MethodGet, direct, nil, header)
				var m map[string]any
				if err := json.Unmarshal(a.body, &m); err != nil {
					t.Fatalf("GET %s answered %d %s", direct, a.status, a.body)
				}
				return m, a
			}
			before, raw := read()
			t.Cleanup(func() {
				a := fetch(t, http.DefaultClient, http.MethodPut, fmt.Sprintf("%s/%v", direct, before["id"]), before, header)
				if a.status < 200 || a.status > 299 {
					t.Errorf("restoring config/host answered %d %s", a.status, a.body)
				}
				after, _ := read()
				b1, _ := json.Marshal(before)
				b2, _ := json.Marshal(after)
				if !bytes.Equal(b1, b2) {
					t.Errorf("config/host differs after the test: before %s, after %s (first read %s)", b1, b2, raw.body)
				}
			})
			const certSecret, proxySecret = "itest-cert-secret", "itest-proxy-secret"
			seeded := map[string]any{}
			for k, v := range before {
				seeded[k] = v
			}
			seeded["sslCertPassword"] = certSecret
			seeded["proxyPassword"] = proxySecret
			if a := fetch(t, http.DefaultClient, http.MethodPut, fmt.Sprintf("%s/%v", direct, before["id"]), seeded, header); a.status < 200 || a.status > 299 {
				t.Fatalf("seeding config/host answered %d %s", a.status, a.body)
			}
			var host map[string]any
			a := fetch(t, c, http.MethodGet, viaProxy, nil, nil)
			if json.Unmarshal(a.body, &host) != nil || host["sslCertPassword"] != "(hidden)" || host["proxyPassword"] != "(hidden)" {
				t.Fatalf("config/host answered %d %s, want both secrets (hidden)", a.status, a.body)
			}
			if bytes.Contains(a.body, []byte(certSecret)) || bytes.Contains(a.body, []byte(proxySecret)) {
				t.Errorf("GET config/host leaks a secret: %s", a.body)
			}
			put := fetch(t, c, http.MethodPut, fmt.Sprintf("%s/%v", viaProxy, host["id"]), host, nil)
			if put.status != http.StatusAccepted && put.status != http.StatusOK {
				t.Fatalf("saving config/host answered %d %s", put.status, put.body)
			}
			if bytes.Contains(put.body, []byte(certSecret)) || bytes.Contains(put.body, []byte(proxySecret)) {
				t.Errorf("PUT config/host leaks a secret: %s", put.body)
			}
			now, _ := read()
			if now["sslCertPassword"] != certSecret || now["proxyPassword"] != proxySecret {
				t.Errorf("app holds sslCertPassword %v and proxyPassword %v after saving the placeholders, want the test values", now["sslCertPassword"], now["proxyPassword"])
			}
			host["port"] = host["port"].(float64) + 1
			if a := fetch(t, c, http.MethodPut, fmt.Sprintf("%s/%v", viaProxy, host["id"]), host, nil); a.status != http.StatusForbidden {
				t.Errorf("changing the port answered %d %s, want 403", a.status, a.body)
			}
			now, _ = read()
			if now["port"] != before["port"] {
				t.Errorf("port of the app = %v, want %v", now["port"], before["port"])
			}
		})
	}
}

const testPrefix = "arrhubtest-"

func appBase(app string) string { return arrhub + "/api/i/" + app + "/api/v3/" }

func send(t *testing.T, c *http.Client, method, url string, body any) []byte {
	t.Helper()
	a := fetch(t, c, method, url, body, nil)
	if a.status < 200 || a.status > 299 {
		t.Fatalf("%s %s answered %d %s", method, url, a.status, a.body)
	}
	return a.body
}

func sendMap(t *testing.T, c *http.Client, method, url string, body any) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(send(t, c, method, url, body), &m); err != nil {
		t.Fatalf("%s %s: %v", method, url, err)
	}
	return m
}

func listOf(t *testing.T, c *http.Client, url string) []map[string]any {
	t.Helper()
	var l []map[string]any
	if err := json.Unmarshal(send(t, c, http.MethodGet, url, nil), &l); err != nil {
		t.Fatalf("GET %s: %v", url, err)
	}
	return l
}

func numberID(m map[string]any) int { return int(m["id"].(float64)) }

func itemKey(item map[string]any) int {
	if q, ok := item["quality"].(map[string]any); ok {
		return int(q["id"].(float64))
	}
	return numberID(item)
}

func sweepTestData(t *testing.T, c *http.Client) {
	t.Helper()
	for _, app := range []string{"sonarr", "radarr"} {
		base := appBase(app)
		del := func(area string, id any) {
			fetch(t, c, http.MethodDelete, fmt.Sprintf("%s%s/%v", base, area, id), nil, nil)
		}
		for _, area := range []string{"autotagging", "downloadclient"} {
			for _, p := range listOf(t, c, base+area) {
				if strings.HasPrefix(p["name"].(string), testPrefix) {
					del(area, numberID(p))
				}
			}
		}
		for _, p := range listOf(t, c, base+"qualityprofile") {
			if strings.HasPrefix(p["name"].(string), testPrefix) {
				del("qualityprofile", numberID(p))
			}
		}
		for _, f := range listOf(t, c, base+"customformat") {
			if strings.HasPrefix(f["name"].(string), testPrefix) {
				del("customformat", numberID(f))
			}
		}
		var tagIDs []int
		for _, tag := range listOf(t, c, base+"tag") {
			if strings.HasPrefix(tag["label"].(string), testPrefix) {
				tagIDs = append(tagIDs, numberID(tag))
			}
		}
		for _, d := range listOf(t, c, base+"delayprofile") {
			for _, id := range d["tags"].([]any) {
				if slices.Contains(tagIDs, int(id.(float64))) {
					del("delayprofile", numberID(d))
				}
			}
		}
		for _, id := range tagIDs {
			del("tag", id)
		}
	}
	for _, app := range []string{"sonarr", "radarr"} {
		for _, p := range listOf(t, c, appBase(app)+"releaseprofile") {
			if strings.HasPrefix(p["name"].(string), testPrefix) {
				fetch(t, c, http.MethodDelete, fmt.Sprintf("%sreleaseprofile/%d", appBase(app), numberID(p)), nil, nil)
			}
		}
	}
	base := appBase("sonarr")
	for _, m := range listOf(t, c, base+"remotepathmapping") {
		if strings.HasPrefix(m["host"].(string), "arrhubtest") {
			fetch(t, c, http.MethodDelete, fmt.Sprintf("%sremotepathmapping/%d", base, numberID(m)), nil, nil)
		}
	}
	for _, e := range listOf(t, c, base+"importlistexclusion") {
		if e["title"] == "arrhubtest" {
			fetch(t, c, http.MethodDelete, fmt.Sprintf("%simportlistexclusion/%d", base, numberID(e)), nil, nil)
		}
	}
	for _, e := range listOf(t, c, appBase("radarr")+"exclusions") {
		if e["movieTitle"] == "arrhubtest" {
			fetch(t, c, http.MethodDelete, fmt.Sprintf("%sexclusions/%d", appBase("radarr"), numberID(e)), nil, nil)
		}
	}
}

func createTestFormat(t *testing.T, c *http.Client, app, name string) (map[string]any, string) {
	t.Helper()
	base := appBase(app)
	var schema []map[string]any
	for _, s := range listOf(t, c, base+"customformat/schema") {
		if s["implementation"] == "ReleaseTitleSpecification" {
			schema = append(schema, s)
		}
	}
	if len(schema) != 1 {
		t.Fatalf("%s custom format schema has no ReleaseTitleSpecification", app)
	}
	spec := schema[0]
	delete(spec, "presets")
	spec["name"] = testPrefix + "title"
	setField(t, spec, "value", "arrhubtest")
	cf := sendMap(t, c, http.MethodPost, base+"customformat", map[string]any{
		"name":                            name,
		"includeCustomFormatWhenRenaming": false,
		"specifications":                  []any{spec},
	})
	url := fmt.Sprintf("%scustomformat/%d", base, numberID(cf))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, url, nil, nil) })
	return cf, url
}

func checkQualityProfileLifecycle(t *testing.T, app string) {
	c := session(t)
	sweepTestData(t, c)
	base := appBase(app)
	name := fmt.Sprintf("%s%d", testPrefix, time.Now().UnixNano())
	cf, _ := createTestFormat(t, c, app, name)
	cfID := numberID(cf)

	profile := sendMap(t, c, http.MethodGet, base+"qualityprofile/schema", nil)
	profile["name"] = name
	profile["upgradeAllowed"] = true
	profile["cutoffFormatScore"] = 100
	items := profile["items"].([]any)
	var singles []int
	for i, it := range items {
		m := it.(map[string]any)
		m["allowed"] = false
		if q, ok := m["quality"].(map[string]any); ok && q["id"].(float64) != 0 {
			singles = append(singles, i)
		}
	}
	if len(singles) < 3 {
		t.Fatalf("%s quality profile schema has fewer than three single qualities", app)
	}
	a, b, third := singles[0], singles[1], singles[2]
	items[a].(map[string]any)["allowed"] = true
	items[b].(map[string]any)["allowed"] = true
	profile["cutoff"] = itemKey(items[b].(map[string]any))
	scored := false
	for _, f := range profile["formatItems"].([]any) {
		if fm := f.(map[string]any); int(fm["format"].(float64)) == cfID {
			fm["score"] = 25
			scored = true
		}
	}
	if !scored {
		t.Fatalf("%s quality profile schema has no format item for the custom format %d", app, cfID)
	}

	created := sendMap(t, c, http.MethodPost, base+"qualityprofile", profile)
	url := fmt.Sprintf("%squalityprofile/%d", base, numberID(created))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, url, nil, nil) })

	shape := func(p map[string]any) (order []int, allowed []bool, score float64) {
		for _, it := range p["items"].([]any) {
			m := it.(map[string]any)
			order = append(order, itemKey(m))
			allowed = append(allowed, m["allowed"].(bool))
		}
		for _, f := range p["formatItems"].([]any) {
			if fm := f.(map[string]any); int(fm["format"].(float64)) == cfID {
				score = fm["score"].(float64)
			}
		}
		return
	}

	stored := sendMap(t, c, http.MethodGet, url, nil)
	order, allowed, score := shape(stored)
	wantOrder, wantAllowed := slices.Clone(order), slices.Clone(allowed)
	if score != 25 || stored["cutoff"].(float64) != float64(itemKey(items[b].(map[string]any))) || !allowed[a] || !allowed[b] || allowed[third] {
		t.Fatalf("%s stored profile has score %v cutoff %v allowed %v", app, score, stored["cutoff"], allowed)
	}

	storedItems := stored["items"].([]any)
	storedItems[a], storedItems[b] = storedItems[b], storedItems[a]
	wantOrder[a], wantOrder[b] = wantOrder[b], wantOrder[a]
	wantAllowed[a], wantAllowed[b] = wantAllowed[b], wantAllowed[a]
	storedItems[third].(map[string]any)["allowed"] = true
	wantAllowed[third] = true
	wantCutoff := itemKey(storedItems[a].(map[string]any))
	stored["cutoff"] = wantCutoff
	for _, f := range stored["formatItems"].([]any) {
		if fm := f.(map[string]any); int(fm["format"].(float64)) == cfID {
			fm["score"] = -30
		}
	}
	send(t, c, http.MethodPut, url, stored)

	again := sendMap(t, c, http.MethodGet, url, nil)
	order, allowed, score = shape(again)
	if !slices.Equal(order, wantOrder) {
		t.Errorf("%s order after edit = %v, want %v", app, order, wantOrder)
	}
	if !slices.Equal(allowed, wantAllowed) {
		t.Errorf("%s allowed after edit = %v, want %v", app, allowed, wantAllowed)
	}
	if int(again["cutoff"].(float64)) != wantCutoff {
		t.Errorf("%s cutoff after edit = %v, want %d", app, again["cutoff"], wantCutoff)
	}
	if score != -30 {
		t.Errorf("%s score after edit = %v, want -30", app, score)
	}
	if again["name"] != name || again["upgradeAllowed"] != true {
		t.Errorf("%s name or upgradeAllowed changed: %v %v", app, again["name"], again["upgradeAllowed"])
	}
}

func checkQualityGroupLifecycle(t *testing.T, app string) {
	c := session(t)
	sweepTestData(t, c)
	base := appBase(app)
	name := fmt.Sprintf("%s%d", testPrefix, time.Now().UnixNano())

	profile := sendMap(t, c, http.MethodGet, base+"qualityprofile/schema", nil)
	profile["name"] = name
	items := profile["items"].([]any)
	groupID := 999
	var singles []int
	for i, it := range items {
		m := it.(map[string]any)
		m["allowed"] = false
		if _, ok := m["quality"].(map[string]any); ok {
			if itemKey(m) != 0 {
				singles = append(singles, i)
			}
		} else {
			groupID = max(groupID, numberID(m))
		}
	}
	groupID++
	if len(singles) < 3 {
		t.Fatalf("%s quality profile schema has fewer than three single qualities", app)
	}
	a, b := singles[0], singles[1]
	first, second := items[a].(map[string]any), items[b].(map[string]any)
	first["allowed"], second["allowed"] = true, true
	profile["cutoff"] = itemKey(first)

	created := sendMap(t, c, http.MethodPost, base+"qualityprofile", profile)
	url := fmt.Sprintf("%squalityprofile/%d", base, numberID(created))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, url, nil, nil) })

	stored := sendMap(t, c, http.MethodGet, url, nil)
	storedItems := stored["items"].([]any)
	before := slices.Clone(storedItems)
	var members, rest []any
	for i, it := range storedItems {
		if i == a || i == b {
			members = append(members, it)
		} else {
			rest = append(rest, it)
		}
	}
	group := map[string]any{"id": groupID, "name": "Group " + name, "items": members, "allowed": true}
	for why, wrong := range map[string]map[string]any{
		"a group with one quality": {"id": groupID, "name": "Group", "items": members[:1], "allowed": true},
		"a group without a name":   {"id": groupID, "name": "", "items": members, "allowed": true},
	} {
		refused := maps.Clone(stored)
		refused["items"], refused["cutoff"] = append(slices.Clone(rest), wrong), groupID
		if why == "a group with one quality" {
			refused["items"] = append(refused["items"].([]any), members[1])
		}
		if a := fetch(t, c, http.MethodPut, url, refused, nil); a.status != http.StatusBadRequest {
			t.Errorf("%s: %s answered %d %.300s, want 400", app, why, a.status, a.body)
		}
	}
	stored["items"] = append(append(slices.Clone(rest[:a]), group), rest[a:]...)
	stored["cutoff"] = groupID
	send(t, c, http.MethodPut, url, stored)

	again := sendMap(t, c, http.MethodGet, url, nil)
	var got map[string]any
	for _, it := range again["items"].([]any) {
		if m := it.(map[string]any); len(m["items"].([]any)) > 0 && numberID(m) == groupID {
			got = m
		}
	}
	if got == nil {
		t.Fatalf("%s group %d is missing after saving: %v", app, groupID, again["items"])
	}
	var names []int
	for _, m := range got["items"].([]any) {
		names = append(names, itemKey(m.(map[string]any)))
	}
	if got["name"] != "Group "+name || got["allowed"] != true || !slices.Equal(names, []int{itemKey(first), itemKey(second)}) {
		t.Errorf("%s stored group = %v", app, got)
	}
	if int(again["cutoff"].(float64)) != groupID {
		t.Errorf("%s cutoff after grouping = %v, want %d", app, again["cutoff"], groupID)
	}

	var flat []any
	for _, it := range again["items"].([]any) {
		if m := it.(map[string]any); len(m["items"].([]any)) > 0 && numberID(m) == groupID {
			flat = append(flat, m["items"].([]any)...)
		} else {
			flat = append(flat, it)
		}
	}
	again["items"] = flat
	again["cutoff"] = itemKey(second)
	send(t, c, http.MethodPut, url, again)

	final := sendMap(t, c, http.MethodGet, url, nil)
	var finalKeys, wantKeys []int
	for _, it := range final["items"].([]any) {
		finalKeys = append(finalKeys, itemKey(it.(map[string]any)))
	}
	for _, it := range slices.Concat(before[:a+1], before[b:b+1], slices.Delete(slices.Clone(before[a+1:]), b-a-1, b-a)) {
		wantKeys = append(wantKeys, itemKey(it.(map[string]any)))
	}
	if !slices.Equal(finalKeys, wantKeys) {
		t.Errorf("%s order after ungrouping = %v, want %v", app, finalKeys, wantKeys)
	}
	if int(final["cutoff"].(float64)) != itemKey(second) {
		t.Errorf("%s cutoff after ungrouping = %v, want %d", app, final["cutoff"], itemKey(second))
	}

	low := itemKey(first)
	trio := []int{itemKey(first), itemKey(second), itemKey(items[singles[2]].(map[string]any))}
	var kept, outer []any
	for _, it := range final["items"].([]any) {
		m := it.(map[string]any)
		switch k := itemKey(m); {
		case k == low:
			outer = append(outer, m)
		case slices.Contains(trio, k):
			m["allowed"] = true
			kept = append(kept, m)
		default:
			outer = append(outer, m)
		}
	}
	at := slices.IndexFunc(outer, func(it any) bool { return itemKey(it.(map[string]any)) == low })
	final["items"] = slices.Insert(outer, at+1, any(map[string]any{"id": low, "name": "Low " + name, "items": kept, "allowed": true}))
	spare := outer[slices.IndexFunc(outer, func(it any) bool { return itemKey(it.(map[string]any)) != low })].(map[string]any)
	spare["allowed"] = true
	final["cutoff"] = itemKey(spare)
	if lang, ok := final["language"].(map[string]any); ok {
		for _, l := range listOf(t, c, base+"language") {
			if numberID(l) > 0 && numberID(l) != numberID(lang) {
				final["language"] = map[string]any{"id": l["id"], "name": l["name"]}
				break
			}
		}
	}
	send(t, c, http.MethodPut, url, final)

	twins := sendMap(t, c, http.MethodGet, url, nil)
	var groupLow, qualityLow int
	for _, it := range twins["items"].([]any) {
		m := it.(map[string]any)
		if len(m["items"].([]any)) > 0 && numberID(m) == low {
			groupLow++
		} else if len(m["items"].([]any)) == 0 && itemKey(m) == low {
			qualityLow++
		}
	}
	if groupLow != 1 || qualityLow != 1 {
		t.Errorf("%s keeps a group and a quality that share the number %d: groups %d, qualities %d", app, low, groupLow, qualityLow)
	}
	if want, ok := final["language"].(map[string]any); ok && numberID(twins["language"].(map[string]any)) != numberID(want) {
		t.Errorf("%s language after saving = %v, want %v", app, twins["language"], want)
	}
}

func TestSonarrQualityGroupIsCreatedSavedAndDissolvedThroughTheProxy(t *testing.T) {
	checkQualityGroupLifecycle(t, "sonarr")
}

func TestRadarrQualityGroupIsCreatedSavedAndDissolvedThroughTheProxy(t *testing.T) {
	checkQualityGroupLifecycle(t, "radarr")
}

func TestSonarrQualityProfileOrderAllowedCutoffAndScoreAreSavedThroughTheProxy(t *testing.T) {
	checkQualityProfileLifecycle(t, "sonarr")
}

func TestRadarrQualityProfileOrderAllowedCutoffAndScoreAreSavedThroughTheProxy(t *testing.T) {
	checkQualityProfileLifecycle(t, "radarr")
}

func TestCustomFormatIsReadBackAndCanBeCreatedAgainFromItsExportedFields(t *testing.T) {
	c := session(t)
	sweepTestData(t, c)
	for _, app := range []string{"sonarr", "radarr"} {
		t.Run(app, func(t *testing.T) {
			base := appBase(app)
			name := fmt.Sprintf("%s%d", testPrefix, time.Now().UnixNano())
			cf, url := createTestFormat(t, c, app, name)
			got := sendMap(t, c, http.MethodGet, url, nil)
			specs := got["specifications"].([]any)
			if got["name"] != name || len(specs) != 1 {
				t.Fatalf("custom format came back as %v", got)
			}
			spec := specs[0].(map[string]any)
			exported := map[string]any{}
			for _, f := range spec["fields"].([]any) {
				field := f.(map[string]any)
				exported[field["name"].(string)] = field["value"]
			}
			if exported["value"] != "arrhubtest" || spec["implementation"] != "ReleaseTitleSpecification" {
				t.Fatalf("exported fields = %v, implementation %v", exported, spec["implementation"])
			}

			var fresh map[string]any
			for _, s := range listOf(t, c, base+"customformat/schema") {
				if s["implementation"] == spec["implementation"] {
					fresh = s
				}
			}
			delete(fresh, "presets")
			fresh["name"] = spec["name"]
			fresh["negate"] = spec["negate"]
			fresh["required"] = spec["required"]
			for k, v := range exported {
				setField(t, fresh, k, v)
			}
			imported := sendMap(t, c, http.MethodPost, base+"customformat", map[string]any{
				"name":                            name + "-import",
				"includeCustomFormatWhenRenaming": cf["includeCustomFormatWhenRenaming"],
				"specifications":                  []any{fresh},
			})
			importedURL := fmt.Sprintf("%scustomformat/%d", base, numberID(imported))
			t.Cleanup(func() { fetch(t, c, http.MethodDelete, importedURL, nil, nil) })
			back := sendMap(t, c, http.MethodGet, importedURL, nil)
			value := fieldValue(back["specifications"].([]any)[0].(map[string]any), "value")
			if value != "arrhubtest" {
				t.Errorf("imported format has value %v, want arrhubtest", value)
			}
		})
	}
}

func TestSonarrTagDelayProfileAndReleaseProfileAreCreatedFoundEditedAndDeletedThroughTheProxy(t *testing.T) {
	c := session(t)
	sweepTestData(t, c)
	base := appBase("sonarr")

	tag := sendMap(t, c, http.MethodPost, base+"tag", map[string]any{"label": testPrefix + "tag"})
	tagURL := fmt.Sprintf("%stag/%d", base, numberID(tag))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, tagURL, nil, nil) })
	if got := sendMap(t, c, http.MethodGet, tagURL, nil); got["label"] != testPrefix+"tag" {
		t.Fatalf("tag came back as %v", got)
	}

	delay := sendMap(t, c, http.MethodPost, base+"delayprofile", map[string]any{
		"enableUsenet": true, "enableTorrent": true, "preferredProtocol": "usenet",
		"usenetDelay": 5, "torrentDelay": 0, "bypassIfHighestQuality": false,
		"bypassIfAboveCustomFormatScore": false, "minimumCustomFormatScore": 0,
		"tags": []any{tag["id"]},
	})
	delayURL := fmt.Sprintf("%sdelayprofile/%d", base, numberID(delay))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, delayURL, nil, nil) })
	found := false
	for _, d := range listOf(t, c, base+"delayprofile") {
		if numberID(d) == numberID(delay) {
			found = slices.Equal(d["tags"].([]any), []any{tag["id"]})
		}
	}
	if !found {
		t.Fatal("delay profile with the test tag is not in the list")
	}
	delay["usenetDelay"] = 9
	send(t, c, http.MethodPut, delayURL, delay)
	if got := sendMap(t, c, http.MethodGet, delayURL, nil); got["usenetDelay"].(float64) != 9 {
		t.Errorf("usenetDelay after edit = %v, want 9", got["usenetDelay"])
	}
	send(t, c, http.MethodDelete, delayURL, nil)
	if a := fetch(t, c, http.MethodGet, delayURL, nil, nil); a.status != http.StatusNotFound {
		t.Errorf("deleted delay profile answered %d, want 404", a.status)
	}

	release := sendMap(t, c, http.MethodPost, base+"releaseprofile", map[string]any{
		"name": testPrefix + "release", "enabled": true, "required": []any{"arrhubword"},
		"ignored": []any{}, "indexerId": 0, "tags": []any{},
	})
	releaseURL := fmt.Sprintf("%sreleaseprofile/%d", base, numberID(release))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, releaseURL, nil, nil) })
	if got := sendMap(t, c, http.MethodGet, releaseURL, nil); !slices.Equal(got["required"].([]any), []any{"arrhubword"}) {
		t.Fatalf("release profile came back as %v", got)
	}
	release["required"] = []any{"arrhubword", "second"}
	release["enabled"] = false
	send(t, c, http.MethodPut, releaseURL, release)
	got := sendMap(t, c, http.MethodGet, releaseURL, nil)
	if !slices.Equal(got["required"].([]any), []any{"arrhubword", "second"}) || got["enabled"] != false {
		t.Errorf("release profile after edit = %v", got)
	}
	send(t, c, http.MethodDelete, releaseURL, nil)
	if a := fetch(t, c, http.MethodGet, releaseURL, nil, nil); a.status != http.StatusNotFound {
		t.Errorf("deleted release profile answered %d, want 404", a.status)
	}

	send(t, c, http.MethodDelete, tagURL, nil)
	for _, tg := range listOf(t, c, base+"tag") {
		if tg["label"] == testPrefix+"tag" {
			t.Error("deleted tag is still listed")
		}
	}
}

func TestSonarrRemotePathMappingAndImportListExclusionAreCreatedFoundEditedAndDeletedThroughTheProxy(t *testing.T) {
	c := session(t)
	sweepTestData(t, c)
	base := appBase("sonarr")

	mapping := sendMap(t, c, http.MethodPost, base+"remotepathmapping", map[string]any{"host": "arrhubtest", "remotePath": "/r/", "localPath": "/tmp/media/"})
	mappingURL := fmt.Sprintf("%sremotepathmapping/%d", base, numberID(mapping))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, mappingURL, nil, nil) })
	if got := sendMap(t, c, http.MethodGet, mappingURL, nil); got["host"] != "arrhubtest" || got["remotePath"] != "/r/" || got["localPath"] != "/tmp/media/" {
		t.Fatalf("remote path mapping came back as %v", got)
	}
	mapping["remotePath"] = "/r2/"
	send(t, c, http.MethodPut, mappingURL, mapping)
	if got := sendMap(t, c, http.MethodGet, mappingURL, nil); got["remotePath"] != "/r2/" {
		t.Errorf("remotePath after edit = %v, want /r2/", got["remotePath"])
	}
	listed := false
	for _, m := range listOf(t, c, base+"remotepathmapping") {
		listed = listed || numberID(m) == numberID(mapping)
	}
	if !listed {
		t.Error("remote path mapping is not in the list")
	}
	send(t, c, http.MethodDelete, mappingURL, nil)
	if a := fetch(t, c, http.MethodGet, mappingURL, nil, nil); a.status != http.StatusNotFound {
		t.Errorf("deleted remote path mapping answered %d, want 404", a.status)
	}

	exclusion := sendMap(t, c, http.MethodPost, base+"importlistexclusion", map[string]any{"tvdbId": 1, "title": "arrhubtest"})
	exclusionURL := fmt.Sprintf("%simportlistexclusion/%d", base, numberID(exclusion))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, exclusionURL, nil, nil) })
	listed = false
	for _, e := range listOf(t, c, base+"importlistexclusion") {
		listed = listed || numberID(e) == numberID(exclusion) && e["tvdbId"].(float64) == 1 && e["title"] == "arrhubtest"
	}
	if !listed {
		t.Error("import list exclusion is not in the list")
	}
	exclusion["title"] = "arrhubtest"
	exclusion["tvdbId"] = 2
	send(t, c, http.MethodPut, exclusionURL, exclusion)
	if got := sendMap(t, c, http.MethodGet, exclusionURL, nil); got["tvdbId"].(float64) != 2 {
		t.Errorf("tvdbId after edit = %v, want 2", got["tvdbId"])
	}
	send(t, c, http.MethodDelete, exclusionURL, nil)
	if a := fetch(t, c, http.MethodGet, exclusionURL, nil, nil); a.status != http.StatusNotFound {
		t.Errorf("deleted exclusion answered %d, want 404", a.status)
	}
}

func TestRadarrExclusionIsCreatedFoundEditedAndDeletedThroughTheProxy(t *testing.T) {
	c := session(t)
	sweepTestData(t, c)
	base := appBase("radarr")

	exclusion := sendMap(t, c, http.MethodPost, base+"exclusions", map[string]any{"tmdbId": 1, "movieTitle": "arrhubtest", "movieYear": 2000})
	url := fmt.Sprintf("%sexclusions/%d", base, numberID(exclusion))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, url, nil, nil) })
	if got := sendMap(t, c, http.MethodGet, url, nil); got["tmdbId"].(float64) != 1 || got["movieTitle"] != "arrhubtest" {
		t.Fatalf("exclusion came back as %v", got)
	}
	listed := false
	for _, e := range listOf(t, c, base+"exclusions") {
		listed = listed || numberID(e) == numberID(exclusion)
	}
	if !listed {
		t.Error("exclusion is not in the list")
	}
	exclusion["movieYear"] = 2001
	send(t, c, http.MethodPut, url, exclusion)
	if got := sendMap(t, c, http.MethodGet, url, nil); got["movieYear"].(float64) != 2001 {
		t.Errorf("movieYear after edit = %v, want 2001", got["movieYear"])
	}
	send(t, c, http.MethodDelete, url, nil)
	if a := fetch(t, c, http.MethodGet, url, nil, nil); a.status != http.StatusNotFound {
		t.Errorf("deleted exclusion answered %d, want 404", a.status)
	}
}

func namingExamples(t *testing.T, c *http.Client, app string, naming map[string]any, withID bool) map[string]any {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, appBase(app)+"config/naming/examples", nil)
	if err != nil {
		t.Fatal(err)
	}
	q := req.URL.Query()
	for k, v := range naming {
		if k != "id" || withID {
			q.Set(k, fmt.Sprint(v))
		}
	}
	req.URL.RawQuery = q.Encode()
	return sendMap(t, c, http.MethodGet, req.URL.String(), nil)
}

func TestNamingExamplesChangeWithTheFormatInTheQueryWhenTheIdIsSent(t *testing.T) {
	c := session(t)
	for _, tc := range []struct{ app, rename, format, value, example string }{
		{"sonarr", "renameEpisodes", "standardEpisodeFormat", "{Series Title} S{season:00}E{episode:00}", "singleEpisodeExample"},
		{"radarr", "renameMovies", "standardMovieFormat", "{Movie Title}", "movieExample"},
	} {
		t.Run(tc.app, func(t *testing.T) {
			naming := sendMap(t, c, http.MethodGet, appBase(tc.app)+"config/naming", nil)
			naming[tc.rename] = true
			before := namingExamples(t, c, tc.app, naming, true)
			text, _ := before[tc.example].(string)
			if text == "" {
				t.Fatalf("examples answered %v, want a text for %s", before, tc.example)
			}
			naming[tc.format] = tc.value
			after := namingExamples(t, c, tc.app, naming, true)
			changed, _ := after[tc.example].(string)
			if changed == "" || changed == text {
				t.Errorf("%s stays %q after the format became %s, got %q", tc.example, text, tc.value, changed)
			}
			stored := sendMap(t, c, http.MethodGet, appBase(tc.app)+"config/naming", nil)
			if stored[tc.format] == tc.value {
				t.Errorf("the stored naming changed its %s to %v", tc.format, stored[tc.format])
			}
		})
	}
}

func TestNamingExamplesIgnoreTheQueryWhenTheIdIsLeftOut(t *testing.T) {
	c := session(t)
	for _, tc := range []struct{ app, rename, format, value, example string }{
		{"sonarr", "renameEpisodes", "standardEpisodeFormat", "{Series Title}", "singleEpisodeExample"},
		{"radarr", "renameMovies", "standardMovieFormat", "{Movie Title}", "movieExample"},
	} {
		t.Run(tc.app, func(t *testing.T) {
			naming := sendMap(t, c, http.MethodGet, appBase(tc.app)+"config/naming", nil)
			stored := namingExamples(t, c, tc.app, naming, false)
			naming[tc.rename] = true
			naming[tc.format] = tc.value
			if got := namingExamples(t, c, tc.app, naming, false); got[tc.example] != stored[tc.example] {
				t.Errorf("%s without id = %v, want the example of the stored naming %v", tc.example, got[tc.example], stored[tc.example])
			}
		})
	}
}

func TestSystemEndpointsAnswerThroughTheProxy(t *testing.T) {
	c := session(t)
	for _, tc := range []struct{ app, name string }{{"sonarr", "Sonarr"}, {"radarr", "Radarr"}} {
		t.Run(tc.app, func(t *testing.T) {
			base := appBase(tc.app)
			if status := sendMap(t, c, http.MethodGet, base+"system/status", nil); status["appName"] != tc.name {
				t.Errorf("appName = %v, want %s", status["appName"], tc.name)
			}
			for _, path := range []string{"health", "diskspace", "system/task", "command", "log/file"} {
				if listOf(t, c, base+path) == nil {
					t.Errorf("%s answered null, want a list", path)
				}
			}
			for _, path := range []string{"blocklist?page=1&pageSize=50", "log?page=1&pageSize=5"} {
				if page := sendMap(t, c, http.MethodGet, base+path, nil); page["records"] == nil {
					t.Errorf("%s has no records: %v", path, page)
				}
			}
			if a := fetch(t, c, http.MethodGet, base+"update", nil, nil); a.status < 500 {
				var updates []struct{ Version string }
				if a.status != http.StatusOK || json.Unmarshal(a.body, &updates) != nil {
					t.Errorf("update answered %d %.200s", a.status, a.body)
				}
			}
			found := false
			for _, task := range listOf(t, c, base+"system/task") {
				if task["taskName"] == "RefreshMonitoredDownloads" {
					found = task["interval"].(float64) > 0
				}
			}
			if !found {
				t.Error("tasks have no RefreshMonitoredDownloads with an interval")
			}
		})
	}
}

func TestRunNowStartsATaskAndItEnds(t *testing.T) {
	c := session(t)
	for _, app := range []string{"sonarr", "radarr"} {
		t.Run(app, func(t *testing.T) {
			base := appBase(app)
			a := fetch(t, c, http.MethodPost, base+"command", map[string]any{"name": "RefreshMonitoredDownloads"}, nil)
			var started struct{ ID int }
			if a.status != http.StatusCreated || json.Unmarshal(a.body, &started) != nil || started.ID == 0 {
				t.Fatalf("run now answered %d %s, want 201 with an id", a.status, a.body)
			}
			for i := 0; i < 60; i++ {
				for _, cmd := range listOf(t, c, base+"command") {
					if numberID(cmd) != started.ID || cmd["status"] != "completed" {
						continue
					}
					if cmd["result"] != "successful" {
						t.Fatalf("command ended with result %v", cmd["result"])
					}
					return
				}
				time.Sleep(500 * time.Millisecond)
			}
			t.Fatalf("command %d did not complete within 30 seconds", started.ID)
		})
	}
}

func TestLogFilesAreListedAndReadThroughTheProxy(t *testing.T) {
	c := session(t)
	for _, app := range []string{"sonarr", "radarr"} {
		t.Run(app, func(t *testing.T) {
			base := appBase(app)
			files := listOf(t, c, base+"log/file")
			if len(files) == 0 {
				t.Fatal("no log files listed")
			}
			for _, f := range files {
				if name, _ := f["filename"].(string); name == "" {
					t.Fatalf("log file without filename: %v", f)
				}
			}
			a := fetch(t, c, http.MethodGet, base+"log/file/"+files[0]["filename"].(string), nil, nil)
			if a.status != http.StatusOK || !strings.HasPrefix(a.contentType, "text/") || len(a.body) == 0 {
				t.Fatalf("log file answered %d %q with %d bytes", a.status, a.contentType, len(a.body))
			}
			for _, name := range []string{"..%2Fconfig.xml", "../config.xml", "%2e%2e/config.xml"} {
				if a := fetch(t, c, http.MethodGet, base+"log/file/"+name, nil, nil); a.status == http.StatusOK && strings.Contains(string(a.body), "<Config>") {
					t.Errorf("%s returned the app configuration", name)
				}
			}
		})
	}
}

func TestBackupIsCreatedListedAndDeleted(t *testing.T) {
	c := session(t)
	for _, app := range []string{"sonarr", "radarr"} {
		t.Run(app, func(t *testing.T) {
			base := appBase(app)
			known := map[int]bool{}
			for _, b := range listOf(t, c, base+"system/backup") {
				known[numberID(b)] = true
			}
			send(t, c, http.MethodPost, base+"command", map[string]any{"name": "Backup"})
			var created map[string]any
			for i := 0; i < 60 && created == nil; i++ {
				for _, b := range listOf(t, c, base+"system/backup") {
					if !known[numberID(b)] {
						created = b
					}
				}
				if created == nil {
					time.Sleep(500 * time.Millisecond)
				}
			}
			if created == nil {
				t.Fatal("no new backup within 30 seconds")
			}
			url := fmt.Sprintf("%ssystem/backup/%d", base, numberID(created))
			t.Cleanup(func() { fetch(t, c, http.MethodDelete, url, nil, nil) })
			for _, key := range []string{"name", "type", "size", "time"} {
				if created[key] == nil {
					t.Errorf("backup has no %s: %v", key, created)
				}
			}
			if created["type"] != "manual" {
				t.Errorf("type = %v, want manual", created["type"])
			}
			send(t, c, http.MethodDelete, url, nil)
			for _, b := range listOf(t, c, base+"system/backup") {
				if numberID(b) == numberID(created) {
					t.Error("deleted backup is still listed")
				}
			}
		})
	}
}

func TestImportListIsCreatedWithRootProfileMonitorAndTagsAndDeleted(t *testing.T) {
	c := session(t)
	sweepTestData(t, c)
	type kind struct {
		app, implementation string
		link                string
		first, second       map[string]any
	}
	for _, tc := range []kind{
		{"sonarr", "CustomImport", "baseUrl",
			map[string]any{"enableAutomaticAdd": false, "shouldMonitor": "future", "monitorNewItems": "none", "seriesType": "anime", "seasonFolder": true, "searchForMissingEpisodes": true},
			map[string]any{"shouldMonitor": "none"}},
		{"radarr", "RSSImport", "link",
			map[string]any{"enabled": false, "enableAuto": false, "monitor": "none", "minimumAvailability": "released", "searchOnAdd": true},
			map[string]any{"monitor": "movieAndCollection"}},
	} {
		t.Run(tc.app, func(t *testing.T) {
			base := appBase(tc.app)
			var schema map[string]any
			for _, s := range listOf(t, c, base+"importlist/schema") {
				if s["implementation"] == tc.implementation {
					schema = s
				}
			}
			if schema == nil {
				t.Fatalf("schema has no %s", tc.implementation)
			}
			roots := listOf(t, c, base+"rootfolder")
			profiles := listOf(t, c, base+"qualityprofile")
			if len(roots) == 0 || len(profiles) == 0 {
				t.Fatal("the instance has no root folder or quality profile")
			}
			tag := sendMap(t, c, http.MethodPost, base+"tag", map[string]any{"label": testPrefix + "list"})
			tagURL := fmt.Sprintf("%stag/%d", base, numberID(tag))
			t.Cleanup(func() { fetch(t, c, http.MethodDelete, tagURL, nil, nil) })

			setField(t, schema, tc.link, "http://127.0.0.1:1/arrhubtest")
			schema["name"] = testPrefix + "list"
			schema["rootFolderPath"] = roots[0]["path"]
			schema["qualityProfileId"] = profiles[len(profiles)-1]["id"]
			schema["tags"] = []any{tag["id"]}
			delete(schema, "presets")
			for k, v := range tc.first {
				schema[k] = v
			}

			saved := sendMap(t, c, http.MethodPost, base+"importlist", schema)
			url := fmt.Sprintf("%simportlist/%d", base, numberID(saved))
			t.Cleanup(func() { fetch(t, c, http.MethodDelete, url, nil, nil) })

			got := sendMap(t, c, http.MethodGet, url, nil)
			want := map[string]any{"rootFolderPath": roots[0]["path"], "qualityProfileId": profiles[len(profiles)-1]["id"], "tags": []any{tag["id"]}}
			for k, v := range tc.first {
				want[k] = v
			}
			for k, v := range want {
				if fmt.Sprint(got[k]) != fmt.Sprint(v) {
					t.Errorf("%s = %v, want %v", k, got[k], v)
				}
			}

			for k, v := range tc.second {
				got[k] = v
			}
			send(t, c, http.MethodPut, url, got)
			again := sendMap(t, c, http.MethodGet, url, nil)
			for k, v := range tc.second {
				if again[k] != v {
					t.Errorf("%s after edit = %v, want %v", k, again[k], v)
				}
			}

			send(t, c, http.MethodDelete, url, nil)
			for _, l := range listOf(t, c, base+"importlist") {
				if numberID(l) == numberID(saved) {
					t.Error("deleted import list is still listed")
				}
			}
			if a := fetch(t, c, http.MethodGet, url, nil, nil); a.status != http.StatusNotFound {
				t.Errorf("deleted import list answered %d, want 404", a.status)
			}
		})
	}
}

type download struct {
	status int
	header http.Header
	length int64
	body   []byte
	url    string
}

func downloadFile(t *testing.T, c *http.Client, url string, header http.Header) download {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	for k, v := range header {
		req.Header[k] = v
	}
	req.Header.Set("X-Arrhub", "1")
	resp, err := c.Do(req)
	if err != nil {
		t.Fatalf("GET %s: %v", url, err)
	}
	defer func() { _ = resp.Body.Close() }()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return download{resp.StatusCode, resp.Header, resp.ContentLength, b, resp.Request.URL.String()}
}

func createAPIToken(t *testing.T, c *http.Client, scope string) string {
	t.Helper()
	var tok struct{ ID, Token string }
	a := fetch(t, c, http.MethodPost, arrhub+"/api/tokens", map[string]string{"name": testPrefix + "backup-" + scope, "scope": scope}, nil)
	if err := json.Unmarshal(a.body, &tok); a.status != http.StatusCreated || err != nil || tok.Token == "" {
		t.Fatalf("creating a %s token answered %d %s", scope, a.status, a.body)
	}
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, arrhub+"/api/tokens/"+tok.ID, nil, nil) })
	return tok.Token
}

func TestBackupZipIsDownloadedThroughTheProxyForSessionAndFullTokenOnly(t *testing.T) {
	c := session(t)
	plain := &http.Client{Timeout: 60 * time.Second}
	for _, app := range []struct{ id, api string }{{"sonarr", "v3"}, {"radarr", "v3"}, {"prowlarr", "v1"}} {
		t.Run(app.id, func(t *testing.T) {
			api := arrhub + "/api/i/" + app.id + "/api/" + app.api + "/"
			known := map[int]bool{}
			for _, b := range listOf(t, c, api+"system/backup") {
				known[numberID(b)] = true
			}
			runCommand(t, c, api, map[string]any{"name": "Backup"})
			var created map[string]any
			for _, b := range listOf(t, c, api+"system/backup") {
				if !known[numberID(b)] {
					created = b
				}
			}
			if created == nil {
				t.Fatal("the finished Backup command left no new backup")
			}
			entry := fmt.Sprintf("%ssystem/backup/%d", api, numberID(created))
			t.Cleanup(func() { fetch(t, c, http.MethodDelete, entry, nil, nil) })
			name, _ := created["name"].(string)
			kind, _ := created["type"].(string)
			if name == "" || kind == "" {
				t.Fatalf("backup entry has no name or type: %v", created)
			}
			url := arrhub + "/api/i/" + app.id + "/backup/" + kind + "/" + name

			got := downloadFile(t, c, url, nil)
			if got.status != http.StatusOK {
				t.Fatalf("download answered %d %.200s", got.status, got.body)
			}
			if !bytes.HasPrefix(got.body, []byte("PK")) {
				t.Errorf("body starts with %q, want a ZIP (PK)", got.body[:min(4, len(got.body))])
			}
			if want := `attachment; filename="` + name + `"`; got.header.Get("Content-Disposition") != want {
				t.Errorf("Content-Disposition = %q, want %q", got.header.Get("Content-Disposition"), want)
			}
			if got.length != int64(len(got.body)) {
				t.Errorf("Content-Length = %d, body has %d bytes", got.length, len(got.body))
			}
			for _, key := range []string{"apikey", "11111111111111111111111111111111", "33333333333333333333333333333333", "44444444444444444444444444444444"} {
				if strings.Contains(strings.ToLower(got.url), key) {
					t.Errorf("request URL %s carries %q", got.url, key)
				}
			}

			read := http.Header{"Authorization": {"Bearer " + createAPIToken(t, c, "read")}}
			if a := downloadFile(t, plain, url, read); a.status != http.StatusForbidden || bytes.HasPrefix(a.body, []byte("PK")) {
				t.Errorf("read token answered %d %.100s, want 403", a.status, a.body)
			}
			full := http.Header{"Authorization": {"Bearer " + createAPIToken(t, c, "full")}}
			a := downloadFile(t, plain, url, full)
			if a.status != http.StatusOK || !bytes.Equal(a.body, got.body) {
				t.Errorf("full token answered %d with %d bytes, want 200 with the same %d bytes", a.status, len(a.body), len(got.body))
			}
		})
	}
}

func TestSavingWithAWarningNeedsForceSaveAndThenWorksThroughTheProxy(t *testing.T) {
	c := session(t)
	base := arrhub + "/api/i/sonarr/api/v3/downloadclient"
	var schemas []map[string]any
	if err := json.Unmarshal(fetch(t, c, http.MethodGet, base+"/schema", nil, nil).body, &schemas); err != nil {
		t.Fatal(err)
	}
	i := slices.IndexFunc(schemas, func(s map[string]any) bool { return s["implementation"] == "Sabnzbd" })
	if i < 0 {
		t.Fatal("schema has no Sabnzbd")
	}
	sab := schemas[i]
	sab["name"] = fmt.Sprintf("arrhub warning %d", time.Now().UnixNano())
	sab["enable"] = true
	setField(t, sab, "host", "sabnzbd")
	setField(t, sab, "apiKey", instances[4].key)
	setField(t, sab, "tvCategory", "")

	a := fetch(t, c, http.MethodPost, base, sab, nil)
	var failures []map[string]any
	if a.status != http.StatusBadRequest || json.Unmarshal(a.body, &failures) != nil || len(failures) == 0 {
		t.Fatalf("save without force answered %d %s, want 400 with failures", a.status, a.body)
	}
	for _, f := range failures {
		if f["isWarning"] != true {
			t.Fatalf("failure %v is not a warning, the case needs warnings only", f)
		}
	}

	a = fetch(t, c, http.MethodPost, base+"?forceSave=true", sab, nil)
	var saved map[string]any
	if a.status != http.StatusCreated || json.Unmarshal(a.body, &saved) != nil {
		t.Fatalf("save with forceSave answered %d %s", a.status, a.body)
	}
	id := int(saved["id"].(float64))
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, fmt.Sprintf("%s/%d", base, id), nil, nil) })
	var stored map[string]any
	_ = json.Unmarshal(fetch(t, c, http.MethodGet, fmt.Sprintf("%s/%d", base, id), nil, nil).body, &stored)
	if stored["name"] != sab["name"] {
		t.Errorf("stored name = %v, want %v", stored["name"], sab["name"])
	}

	stored["name"] = sab["name"].(string) + " edited"
	if a := fetch(t, c, http.MethodPut, fmt.Sprintf("%s/%d", base, id), stored, nil); a.status != http.StatusBadRequest {
		t.Errorf("edit without force answered %d %s, want 400 for the warning", a.status, a.body)
	}
	if a := fetch(t, c, http.MethodPut, fmt.Sprintf("%s/%d?forceSave=true", base, id), stored, nil); a.status != http.StatusAccepted && a.status != http.StatusOK {
		t.Errorf("edit with forceSave answered %d %s", a.status, a.body)
	}
}

func TestLogsOfTheAppsCarryNoKeysAfterAFailedConnectionTest(t *testing.T) {
	c := session(t)
	marker := fmt.Sprintf("arrhubprobe%d", time.Now().UnixNano())
	sabKey := instances[4].key
	probe := func(app, api, kind, implementation string, set map[string]any) {
		base := arrhub + "/api/i/" + app + "/api/" + api + "/" + kind
		var schemas []map[string]any
		if err := json.Unmarshal(fetch(t, c, http.MethodGet, base+"/schema", nil, nil).body, &schemas); err != nil {
			t.Fatal(err)
		}
		i := slices.IndexFunc(schemas, func(s map[string]any) bool {
			return s["implementation"] == implementation && (s["definitionName"] == nil || s["definitionName"] == implementation)
		})
		if i < 0 {
			t.Fatalf("%s %s schema has no %s", app, kind, implementation)
		}
		item := schemas[i]
		item["name"] = marker
		item["appProfileId"] = 1
		for k, v := range set {
			setField(t, item, k, v)
		}
		if a := fetch(t, c, http.MethodPost, base+"/test", item, nil); a.status != http.StatusBadRequest {
			t.Fatalf("%s %s test with a wrong URL answered %d %s, want 400", app, kind, a.status, a.body)
		}
	}
	for _, app := range []string{"sonarr", "radarr"} {
		probe(app, "v3", "downloadclient", "Sabnzbd", map[string]any{"host": "newznab", "port": 8000, "urlBase": marker, "apiKey": sabKey})
	}
	probe("prowlarr", "v1", "indexer", "Newznab", map[string]any{"baseUrl": "http://newznab:8000/" + marker, "apiKey": sabKey})

	leak := func(where string, body []byte, keys ...string) {
		for _, key := range keys {
			if strings.Contains(string(body), key) {
				t.Errorf("%s contains a key or the start of one (%d characters)", where, len(key))
			}
		}
	}
	var all []string
	for _, in := range instances {
		all = append(all, in.key)
	}
	for _, app := range []struct {
		id, api string
		probed  bool
	}{{"sonarr", "v3", true}, {"sonarr2", "v3", false}, {"radarr", "v3", true}, {"prowlarr", "v1", true}} {
		root := arrhub + "/api/i/" + app.id + "/api/" + app.api + "/log"
		a := fetch(t, c, http.MethodGet, root+"?page=1&pageSize=1000&sortKey=time&sortDirection=descending", nil, nil)
		if a.status != http.StatusOK {
			t.Fatalf("%s log table answered %d", app.id, a.status)
		}
		leak(app.id+" log table", a.body, all...)
		logs := string(a.body)
		for _, f := range listOf(t, c, root+"/file") {
			name := f["filename"].(string)
			a := fetch(t, c, http.MethodGet, root+"/file/"+name, nil, nil)
			if a.status != http.StatusOK {
				t.Fatalf("%s %s answered %d", app.id, name, a.status)
			}
			leak(app.id+" "+name, a.body, all...)
			logs += string(a.body)
		}
		if app.probed && !regexp.MustCompile(marker+`/api\?[^\s\]]*apikey=\(removed\)`).MatchString(logs) {
			t.Errorf("%s logs do not show the provoked request with apikey=(removed)", app.id)
		}
	}
	a := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/api?mode=warnings&output=json", nil, nil)
	if a.status != http.StatusOK {
		t.Fatalf("sabnzbd warnings answered %d", a.status)
	}
	leak("sabnzbd warnings", a.body, append(all, sabKey[:7])...)
}

func TestHistoryThroughTheProxyMatchesTheAppForSessionAndReadToken(t *testing.T) {
	c := session(t)
	plain := &http.Client{Timeout: 30 * time.Second}
	read := http.Header{"Authorization": {"Bearer " + createAPIToken(t, c, "read")}}
	for _, p := range []struct {
		in   instance
		path string
	}{
		{instances[0], "/api/v3/history?page=1&pageSize=7"},
		{instances[2], "/api/v3/history?page=1&pageSize=7"},
		{instances[3], "/api/v1/history?page=1&pageSize=7"},
		{instances[4], "/api?mode=history&output=json&limit=7"},
	} {
		direct := p.in.url + p.path
		if p.in.id == "sabnzbd" {
			direct += "&apikey=" + p.in.key
		}
		want := fetch(t, http.DefaultClient, http.MethodGet, direct, nil, http.Header{"X-Api-Key": {p.in.key}})
		var w any
		if json.Unmarshal(want.body, &w) != nil {
			t.Fatalf("%s%s directly answered %d %.200s", p.in.id, p.path, want.status, want.body)
		}
		for name, via := range map[string]struct {
			c *http.Client
			h http.Header
		}{"session": {c, nil}, "read token": {plain, read}} {
			a := fetch(t, via.c, http.MethodGet, arrhub+"/api/i/"+p.in.id+p.path, nil, via.h)
			var g any
			if a.status != http.StatusOK || json.Unmarshal(a.body, &g) != nil {
				t.Errorf("%s %s%s answered %d %.200s", name, p.in.id, p.path, a.status, a.body)
				continue
			}
			if fmt.Sprint(g) != fmt.Sprint(w) {
				t.Errorf("%s %s%s differs from the direct answer", name, p.in.id, p.path)
			}
			if bytes.Contains(a.body, []byte(p.in.key)) {
				t.Errorf("%s %s%s carries the key of the instance", name, p.in.id, p.path)
			}
		}
	}
}

func TestCommandNamesOutsideASCIIAreRefusedBeforeTheApp(t *testing.T) {
	c := session(t)
	for _, app := range []struct{ id, api string }{{"sonarr", "v3"}, {"radarr", "v3"}, {"prowlarr", "v1"}} {
		url := arrhub + "/api/i/" + app.id + "/api/" + app.api + "/command"
		if a := fetch(t, c, http.MethodPost, url, map[string]string{"name": "ⒸheckHealth"}, nil); a.status != http.StatusBadRequest {
			t.Errorf("%s: CheckHealth with a circled C answered %d %s, want 400", app.id, a.status, a.body)
		}
		if a := fetch(t, c, http.MethodPost, url, map[string]string{"name": "CheckHealth"}, nil); a.status != http.StatusCreated {
			t.Errorf("%s: CheckHealth answered %d %s, want 201", app.id, a.status, a.body)
		}
	}
}

func TestMediaCoversReachReadTokensUnchanged(t *testing.T) {
	c := session(t)
	plain := &http.Client{Timeout: 30 * time.Second}
	read := http.Header{"Authorization": {"Bearer " + createAPIToken(t, c, "read")}}
	for _, app := range []struct{ id, list string }{{"sonarr", "series"}, {"radarr", "movie"}} {
		items := listOf(t, c, arrhub+"/api/i/"+app.id+"/api/v3/"+app.list)
		if len(items) == 0 {
			t.Fatalf("%s has no titles", app.id)
		}
		compared := 0
		for _, name := range []string{"poster.jpg", "fanart.jpg", "banner.jpg"} {
			url := fmt.Sprintf("%s/api/i/%s/MediaCover/%d/%s", arrhub, app.id, numberID(items[0]), name)
			s := fetch(t, c, http.MethodGet, url, nil, nil)
			if s.status != http.StatusOK {
				continue
			}
			compared++
			if r := fetch(t, plain, http.MethodGet, url, nil, read); r.status != http.StatusOK || !bytes.Equal(r.body, s.body) {
				t.Errorf("%s %s: read token got %d with %d bytes, session %d bytes", app.id, name, r.status, len(r.body), len(s.body))
			}
		}
		if compared == 0 {
			t.Errorf("%s: no media cover of %d answered", app.id, numberID(items[0]))
		}
	}
}

func TestHangingImportShowsInTheQueueAndImportsFromThere(t *testing.T) {
	for _, h := range []struct {
		in        instance
		title     testTitle
		container string
		release   string
	}{
		{instances[0], testTitles[0], "arrhubtest-sonarr-1", "Zzz.Hanging.Show.S01E02.720p.HDTV.x264-TEST"},
		{instances[2], testTitles[1], "arrhubtest-radarr-1", "Zzz.Hanging.Movie.2001.720p.BluRay.x264-TEST"},
	} {
		t.Run(h.in.id, func(t *testing.T) {
			checkHangingImport(t, h.in, h.title, h.container, h.release)
		})
	}
}

func checkHangingImport(t *testing.T, app instance, tc testTitle, container, release string) {
	c := session(t)
	auth := http.Header{"X-Api-Key": {app.key}}
	root := "/tmp/arrhub-hanging"
	clientName := "arrhub-test-blackhole"
	clients := app.url + "/api/v3/downloadclient"

	var leftovers []struct {
		ID   int
		Name string
	}
	_ = json.Unmarshal(fetch(t, http.DefaultClient, http.MethodGet, clients, nil, auth).body, &leftovers)
	for _, l := range leftovers {
		if l.Name == clientName {
			fetch(t, http.DefaultClient, http.MethodDelete, fmt.Sprintf("%s/%d", clients, l.ID), nil, auth)
		}
	}
	if old, _ := tc.lookup(t, c)[0]["id"].(float64); old != 0 {
		tc.remove(t, c, int(old), true)
	}

	client := map[string]any{
		"enable": true, "name": clientName, "implementation": "UsenetBlackhole", "configContract": "UsenetBlackholeSettings", "protocol": "usenet", "priority": 2,
		"fields": []map[string]any{{"name": "nzbFolder", "value": root + "/nzb"}, {"name": "watchFolder", "value": root + "/watch"}},
	}
	t.Cleanup(func() { inContainer(t, container, "rm -rf '"+root+"'") })
	inContainer(t, container, "rm -rf '"+root+"' && mkdir -p '"+root+"/nzb' '"+root+"/watch/"+release+"' && echo dummy > '"+root+"/watch/"+release+"/"+release+".mkv' && touch -d @"+strconv.FormatInt(time.Now().Add(-time.Hour).Unix(), 10)+" '"+root+"/watch/"+release+"/"+release+".mkv' '"+root+"/watch/"+release+"'")
	created := fetch(t, http.DefaultClient, http.MethodPost, clients, client, auth)
	var made struct{ ID int }
	if err := json.Unmarshal(created.body, &made); err != nil || created.status != http.StatusCreated {
		t.Fatalf("%s did not take the blackhole client: %d %s", app.id, created.status, created.body)
	}
	t.Cleanup(func() {
		fetch(t, http.DefaultClient, http.MethodDelete, fmt.Sprintf("%s/%d", clients, made.ID), nil, auth)
	})

	type row struct {
		Instance, Type, Title, DownloadID, State, TrackedStatus string
		Warnings                                                []string
	}
	find := func() *row {
		runCommand(t, c, tc.base(), map[string]any{"name": "RefreshMonitoredDownloads"})
		var q struct{ Items []row }
		if err := json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/activity/queue", nil, nil).body, &q); err != nil {
			t.Fatal(err)
		}
		for _, r := range q.Items {
			if r.Instance == app.id && r.Title == release {
				return &r
			}
		}
		return nil
	}
	var hanging *row
	for deadline := time.Now().Add(2 * time.Minute); time.Now().Before(deadline); time.Sleep(time.Second) {
		if hanging = find(); hanging != nil && hanging.State == "importBlocked" {
			break
		}
	}
	if hanging == nil || hanging.State != "importBlocked" || hanging.TrackedStatus != "warning" || len(hanging.Warnings) == 0 || hanging.DownloadID == "" {
		t.Fatalf("the queue row of %s = %+v, want importBlocked with trackedStatus warning, a message and a download id", release, hanging)
	}

	id, path, _ := tc.add(t, c)
	t.Cleanup(func() { tc.remove(t, c, id, true) })
	t.Cleanup(func() { inContainer(t, container, "rm -rf '"+path+"'") })

	base := tc.base()
	var found []map[string]any
	if a := fetch(t, c, http.MethodGet, base+"manualimport?downloadId="+url.QueryEscape(hanging.DownloadID), nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &found) != nil {
		t.Fatalf("manualimport of the download answered %d %s", a.status, a.body)
	}
	if len(found) != 1 || !strings.HasSuffix(found[0]["path"].(string), release+".mkv") {
		t.Fatalf("manualimport of the download found %v, want only %s.mkv", found, release)
	}
	rec := found[0]
	file := map[string]any{"path": rec["path"], "quality": rec["quality"], "languages": rec["languages"], "releaseGroup": "", "downloadId": hanging.DownloadID, "indexerFlags": 0}
	if tc.id == "radarr" {
		file["movieId"] = id
	} else {
		file["seriesId"], file["episodeIds"], file["releaseType"] = id, []int{episodeOf(t, c, base, id, 1, 2)}, "singleEpisode"
	}
	runCommand(t, c, base, map[string]any{"name": "ManualImport", "files": []any{file}, "importMode": "copy"})

	if imported := strings.TrimSpace(inContainer(t, container, "find '"+path+"' -type f")); imported == "" || strings.Contains(imported, "\n") {
		t.Fatalf("below %s there should be exactly one file, got %q", path, imported)
	}
	for deadline := time.Now().Add(time.Minute); ; time.Sleep(time.Second) {
		after := find()
		if after == nil || after.State != "importBlocked" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("the queue row still needs attention after the import: %+v", after)
		}
	}
}

func episodeOf(t *testing.T, c *http.Client, base string, seriesID, season, episode int) int {
	t.Helper()
	for deadline := time.Now().Add(30 * time.Second); ; time.Sleep(500 * time.Millisecond) {
		var episodes []struct{ ID, SeasonNumber, EpisodeNumber int }
		if a := fetch(t, c, http.MethodGet, fmt.Sprintf("%sepisode?seriesId=%d", base, seriesID), nil, nil); a.status != http.StatusOK || json.Unmarshal(a.body, &episodes) != nil {
			t.Fatalf("episode answered %d %s", a.status, a.body)
		}
		for _, e := range episodes {
			if e.SeasonNumber == season && e.EpisodeNumber == episode {
				return e.ID
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("no S%02dE%02d in %d episodes after 30 seconds", season, episode, len(episodes))
		}
	}
}

func TestFileLanguageQualityAndReleaseGroupAreEditedInBulkThroughTheProxy(t *testing.T) {
	for _, fc := range []fileCase{
		{testTitles[1], "arrhubtest-radarr-1", "", "Casablanca.1942.1080p.BluRay.x264-TEST.mkv", "movieId", "moviefile", "renameMovies", "movieFileId", func(id int) map[string]any { return map[string]any{"name": "RescanMovie", "movieIds": []int{id}} }},
		{testTitles[0], "arrhubtest-sonarr-1", "Season 1/", "Seinfeld.S01E02.720p.HDTV.x264-TEST.mkv", "seriesId", "episodefile", "renameEpisodes", "episodeFileId", func(id int) map[string]any { return map[string]any{"name": "RescanSeries", "seriesId": id} }},
	} {
		t.Run(fc.title.id, func(t *testing.T) {
			d := setupDummyFile(t, fc)
			list := listOf(t, d.c, fmt.Sprintf("%s%s?%s=%d", d.base, fc.filesPath, fc.idKey, d.id))
			languages := listOf(t, d.c, d.base+"language")
			definitions := listOf(t, d.c, d.base+"qualitydefinition")
			var german, bluray map[string]any
			for _, l := range languages {
				if l["name"] == "German" {
					german = map[string]any{"id": l["id"], "name": l["name"]}
				}
			}
			for _, q := range definitions {
				if quality, _ := q["quality"].(map[string]any); quality["name"] == "Bluray-1080p" {
					bluray = map[string]any{"quality": quality, "revision": map[string]any{"version": 1, "real": 0, "isRepack": false}}
				}
			}
			if german == nil || bluray == nil {
				t.Fatalf("no German in %d languages or no Bluray-1080p in %d definitions", len(languages), len(definitions))
			}
			list[0]["languages"] = []any{german}
			list[0]["quality"] = bluray
			list[0]["releaseGroup"] = "ARRHUBTEST"
			if a := fetch(t, d.c, http.MethodPut, fmt.Sprintf("%s%s/bulk", d.base, fc.filesPath), list, nil); a.status >= 300 {
				t.Fatalf("%s/bulk answered %d %s", fc.filesPath, a.status, a.body)
			}
			got := listOf(t, d.c, fmt.Sprintf("%s%s?%s=%d", d.base, fc.filesPath, fc.idKey, d.id))
			if len(got) != 1 || got[0]["releaseGroup"] != "ARRHUBTEST" {
				t.Fatalf("after the bulk edit the file is %v", got)
			}
			if langs, _ := got[0]["languages"].([]any); len(langs) != 1 || langs[0].(map[string]any)["name"] != "German" {
				t.Errorf("languages after the edit %v", got[0]["languages"])
			}
			if q := got[0]["quality"].(map[string]any)["quality"].(map[string]any); q["name"] != "Bluray-1080p" {
				t.Errorf("quality after the edit %v", q)
			}
		})
	}
}

func TestWidgetAnswersWithAReadTokenForAllInstances(t *testing.T) {
	c := session(t)
	var created struct{ ID, Token string }
	if a := fetch(t, c, http.MethodPost, arrhub+"/api/tokens", map[string]string{"name": "widget-test", "scope": "read"}, nil); a.status >= 300 || json.Unmarshal(a.body, &created) != nil {
		t.Fatalf("token creation answered %d %s", a.status, a.body)
	}
	t.Cleanup(func() { fetch(t, c, http.MethodDelete, arrhub+"/api/tokens/"+created.ID, nil, nil) })

	listed := listOf(t, c, arrhub+"/api/instances")
	a := fetch(t, http.DefaultClient, http.MethodGet, arrhub+"/api/widget", nil, http.Header{"Authorization": {"Bearer " + created.Token}})
	if a.status != http.StatusOK {
		t.Fatalf("/api/widget with a read token answered %d %s", a.status, a.body)
	}
	var w map[string]any
	if err := json.Unmarshal(a.body, &w); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"downloadsActive", "downloadsTotal", "downloadSpeed", "downloadTimeLeft", "series", "episodes", "episodesMissing", "movies", "moviesMissing", "healthWarnings", "healthErrors", "instancesOnline", "instancesTotal", "nextTitle", "nextDate"} {
		if _, ok := w[key]; !ok {
			t.Errorf("/api/widget has no %s: %s", key, a.body)
		}
	}
	if total := int(w["instancesTotal"].(float64)); total != len(listed) {
		t.Errorf("instancesTotal = %d, want the %d instances", total, len(listed))
	}
	if strings.Contains(string(a.body), "apikey") || strings.Contains(string(a.body), "http://") {
		t.Errorf("/api/widget carries an address or a key: %s", a.body)
	}
}

func TestCommandWithBodyFieldIsStoppedBeforeTheApp(t *testing.T) {
	c := session(t)
	for _, tc := range []struct{ id, path string }{{"sonarr", "/api/v3/"}, {"prowlarr", "/api/v1/"}} {
		var before, after struct{ StartTime string }
		_ = json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/i/"+tc.id+tc.path+"system/status", nil, nil).body, &before)
		a := fetch(t, c, http.MethodPost, arrhub+"/api/i/"+tc.id+tc.path+"command", map[string]any{"name": "CheckHealth", "body": map[string]string{"name": "CheckHealth"}}, nil)
		if a.status != http.StatusBadRequest {
			t.Errorf("%s command with body answered %d %s, want 400", tc.id, a.status, a.body)
		}
		_ = json.Unmarshal(fetch(t, c, http.MethodGet, arrhub+"/api/i/"+tc.id+tc.path+"system/status", nil, nil).body, &after)
		if before.StartTime == "" || after.StartTime != before.StartTime {
			t.Errorf("%s start time %q before, %q after, want the app running on unchanged", tc.id, before.StartTime, after.StartTime)
		}
	}
}

func TestSabConfigRestoreIsStoppedBeforeTheApp(t *testing.T) {
	c := session(t)
	if a := fetch(t, c, http.MethodPost, arrhub+"/api/i/sabnzbd/config/general/uploadConfig", nil, nil); a.status != http.StatusForbidden || !bytes.Contains(a.body, []byte("SABnzbd itself")) {
		t.Errorf("uploadConfig answered %d %s, want 403 from the proxy", a.status, a.body)
	}
	if a := fetch(t, c, http.MethodGet, arrhub+"/api/i/sabnzbd/api?mode=version&output=json", nil, nil); a.status != http.StatusOK {
		t.Errorf("version answered %d %s", a.status, a.body)
	}
}
