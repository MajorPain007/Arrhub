package proxy_test

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

const (
	viaSession = "session"
	viaFull    = "full"
	viaRead    = "read"
)

var urlSecrets = []string{
	"88888888888888888888888888888888", "abcdef0123456789abcdef", "INFOKEY987654321", "SECRETKEY1234567890",
	"PASSKEY1234", "pw1234", "ADDPARAMSECRET99", "PROBEINDEXERKEY0123456789abcdef", "SECRETRKEY0123456789",
	"abcdefabcdefabcdefabcdefabcdef12", "zzzSecretKeyNotHex", "QSECRET1234567890", "TEXTSECRET4321",
}

type stack struct {
	t    *testing.T
	h    http.Handler
	read string
	full string
}

func newStack(t *testing.T, instances ...config.Instance) *stack {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	for _, in := range instances {
		if err := cfg.Add(in); err != nil {
			t.Fatalf("Add %s: %v", in.ID, err)
		}
	}
	if err := cfg.SetAuth(config.Auth{Mode: config.ModeNone}); err != nil {
		t.Fatal(err)
	}
	s := &stack{t: t, read: "ah_readtokenvalue0123456789", full: "ah_fulltokenvalue0123456789"}
	for scope, secret := range map[string]string{config.ScopeRead: s.read, config.ScopeFull: s.full} {
		sum := sha256.Sum256([]byte(secret))
		tok := config.Token{ID: scope, Name: scope, Scope: scope, Hash: hex.EncodeToString(sum[:]), Created: time.Now().UTC()}
		if err := cfg.AddToken(tok); err != nil {
			t.Fatal(err)
		}
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	mux := http.NewServeMux()
	mux.Handle("/api/i/", proxy.New(cfg, log))
	s.h = auth.New(cfg, log).Middleware(mux)
	return s
}

func (s *stack) call(via, method, target, body string, opts ...func(*http.Request)) *httptest.ResponseRecorder {
	s.t.Helper()
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	r := httptest.NewRequest(method, target, rd)
	switch via {
	case viaSession:
		r.Header.Set("X-Arrhub", "1")
	case viaFull:
		r.Header.Set("Authorization", "Bearer "+s.full)
	case viaRead:
		r.Header.Set("Authorization", "Bearer "+s.read)
	}
	for _, o := range opts {
		o(r)
	}
	rec := httptest.NewRecorder()
	s.h.ServeHTTP(rec, r)
	return rec
}

func serving(t *testing.T, ctype, body string) *upstream {
	return newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", ctype)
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

func encode(t *testing.T, v any, escaped bool) string {
	t.Helper()
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(escaped)
	if err := enc.Encode(v); err != nil {
		t.Fatal(err)
	}
	return strings.TrimSpace(b.String())
}

func sameJSON(t *testing.T, got, want string) {
	t.Helper()
	var g, w any
	if err := json.Unmarshal([]byte(got), &g); err != nil {
		t.Errorf("answer is no JSON: %v: %s", err, got)
		return
	}
	if err := json.Unmarshal([]byte(want), &w); err != nil {
		t.Fatalf("expectation is no JSON: %v", err)
	}
	if !reflect.DeepEqual(g, w) {
		t.Errorf("answer differs\n got: %s\nwant: %s", got, want)
	}
}

func wantNoSecrets(t *testing.T, body string) {
	t.Helper()
	for _, s := range urlSecrets {
		if strings.Contains(body, s) {
			t.Errorf("answer still contains the secret %q: %s", s, body)
		}
	}
}

func readable(path string) bool {
	return strings.HasPrefix(path, "api/v3/history") || strings.HasPrefix(path, "api/v1/history")
}

var urlCases = []struct{ name, in, out string }{
	{"apikey", "http://h/x?apikey=SEC1&link=abc&file=f", "http://h/x?apikey=(hidden)&link=abc&file=f"},
	{"api_key", "http://h/x?t=search&api_key=SEC1&page=1", "http://h/x?t=search&api_key=(hidden)&page=1"},
	{"passkey", "http://h/x?passkey=SEC1&i=7", "http://h/x?passkey=(hidden)&i=7"},
	{"rsskey", "http://h/x?i=7&rsskey=SEC1", "http://h/x?i=7&rsskey=(hidden)"},
	{"token", "http://h/x?token=SEC1&i=7", "http://h/x?token=(hidden)&i=7"},
	{"authkey", "http://h/x?authkey=SEC1&i=7", "http://h/x?authkey=(hidden)&i=7"},
	{"name with key", "http://h/x?downloadkey=SEC1&i=7", "http://h/x?downloadkey=(hidden)&i=7"},
	{"name with pass", "http://h/x?userpass=SEC1&i=7", "http://h/x?userpass=(hidden)&i=7"},
	{"name with secret", "http://h/x?my_secret=SEC1&i=7", "http://h/x?my_secret=(hidden)&i=7"},
	{"name with auth", "http://h/x?oauth=SEC1&i=7", "http://h/x?oauth=(hidden)&i=7"},
	{"name with token", "http://h/x?accesstoken=SEC1&i=7", "http://h/x?accesstoken=(hidden)&i=7"},
	{"upper case names", "http://h/x?APIKEY=SEC1&Token=SEC2&i=7", "http://h/x?APIKEY=(hidden)&Token=(hidden)&i=7"},
	{"newznab r in the middle", "http://h/x.nzb?i=7&r=SEC1&t=search", "http://h/x.nzb?i=7&r=(hidden)&t=search"},
	{"newznab r first", "http://h/x.nzb?r=SEC1&i=7", "http://h/x.nzb?r=(hidden)&i=7"},
	{"semicolon separator", "http://h/x;apikey=SEC1;i=7", "http://h/x;apikey=(hidden);i=7"},
	{"userinfo", "http://bob:SEC1@h/x?i=7", "http://(hidden)@h/x?i=7"},
	{"key as path segment", "https://idx.example/api/0123456789abcdefABCD/getnzb/1", "https://idx.example/api/(hidden)/getnzb/1"},
	{"key of 16 as path segment", "https://idx.example/api/0123456789abcdef/getnzb/1", "https://idx.example/api/(hidden)/getnzb/1"},
	{"short path segment after api", "https://idx.example/api/0123456789abcde/getnzb/1", "https://idx.example/api/0123456789abcde/getnzb/1"},
	{"key as last path segment after api", "https://idx.example/api/0123456789abcdefABCD", "https://idx.example/api/(hidden)"},
	{"key after api before the query", "https://idx.example/api/0123456789abcdefABCD?t=get&id=1", "https://idx.example/api/(hidden)?t=get&id=1"},
	{"hex passkey as path segment", "https://tracker.example/rss/download/123/0123456789abcdef0123456789abcdef/x.torrent", "https://tracker.example/rss/download/123/(hidden)/x.torrent"},
	{"hex passkey as last path segment", "https://tracker.example/announce/0123456789abcdef0123", "https://tracker.example/announce/(hidden)"},
	{"long passkey as path segment", "https://tracker.example/AbCdEfGhIjKlMnOpQrStUvWxYz012345/announce", "https://tracker.example/(hidden)/announce"},
	{"hex path segment of 16", "https://t.example/a/0123456789abcdef/x", "https://t.example/a/(hidden)/x"},
	{"harmless path segment of 31 letters and digits", "https://t.example/a/AbCdEfGhIjKlMnOpQrStUvWxYz01234/x", "https://t.example/a/AbCdEfGhIjKlMnOpQrStUvWxYz01234/x"},
	{"two secrets in one path", "https://t.example/0123456789abcdef0123/0123456789ABCDEF4567/x", "https://t.example/(hidden)/(hidden)/x"},
	{"magnet trackers", "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Show.S01E03&tr=https%3A%2F%2Ftracker.example%2F0123%2Fannounce&tr.1=udp://open.example:1337/announce", "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Show.S01E03&tr=(hidden)&tr.1=(hidden)"},
	{"harmless short path segments", "https://tracker.example/rss/download/123/0123456789abcde/Show.S01E03.720p.torrent", "https://tracker.example/rss/download/123/0123456789abcde/Show.S01E03.720p.torrent"},
	{"harmless tr outside a magnet", "http://h/x?tr=en&i=7", "http://h/x?tr=en&i=7"},
	{"harmless file path", "/downloads/complete/0123456789abcdef0123456789abcdef/x.mkv", "/downloads/complete/0123456789abcdef0123456789abcdef/x.mkv"},
	{"url inside a sentence", "Failed to fetch http://h/x?apikey=SEC1&i=7 after 3 tries", "Failed to fetch http://h/x?apikey=(hidden)&i=7 after 3 tries"},
	{"harmless parameters", "http://h/x?t=search&i=7&page=1&link=UHJVWFpl&file=a.b&q=Seinfeld", "http://h/x?t=search&i=7&page=1&link=UHJVWFpl&file=a.b&q=Seinfeld"},
	{"harmless api path", "http://sonarr:8989/api/v3/episode/5", "http://sonarr:8989/api/v3/episode/5"},
}

func historyOf(url string) string {
	return `{"page":1,"records":[{"id":1,"eventType":"grabbed","data":{"downloadUrl":` + url + `}}]}`
}

func TestSonarrHistoryHidesUrlSecretsInEveryParameterStyle(t *testing.T) {
	for _, c := range urlCases {
		for _, escaped := range []bool{true, false} {
			t.Run(c.name+"/escaped="+strconv.FormatBool(escaped), func(t *testing.T) {
				u := serving(t, "application/json", historyOf(encode(t, c.in, escaped)))
				s := newStack(t, instance("tv", "sonarr", u.URL, sonarrKey))
				rec := s.call(viaSession, http.MethodGet, "/api/i/tv/api/v3/history", "")
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
				}
				sameJSON(t, rec.Body.String(), historyOf(encode(t, c.out, escaped)))
			})
		}
	}
}

const sonarrHistoryRecord = `{"id":1,"eventType":"grabbed","data":{"downloadUrl":"http://prowlarr:9696/1/download?apikey=88888888888888888888888888888888&link=UHJVWFpl&file=Seinfeld.S01E03.720p","guid":"PUSH-http://probe-web/1/download?apikey=abcdef0123456789abcdef&link=UHJVWFpl&file=X","nzbInfoUrl":"https://indexer.example/details/abc?apikey=INFOKEY987654321&page=1","message":"plain"}}`

const sonarrHistoryHidden = `{"id":1,"eventType":"grabbed","data":{"downloadUrl":"http://prowlarr:9696/1/download?apikey=(hidden)&link=UHJVWFpl&file=Seinfeld.S01E03.720p","guid":"PUSH-http://probe-web/1/download?apikey=(hidden)&link=UHJVWFpl&file=X","nzbInfoUrl":"https://indexer.example/details/abc?apikey=(hidden)&page=1","message":"plain"}}`

func TestHistoryAnswersHideUrlSecretsForEveryPathAndCaller(t *testing.T) {
	paths := []string{
		"api/v3/history", "api/v3/history?page=1&pageSize=50", "api/v3/history/since?date=2026-01-01",
		"api/v3/history/series?seriesId=1", "api/v3/history/movie?movieId=1", "api/v3/History/Since",
		"API/V3/HISTORY", "api/v5/history", "api/v3/history/",
	}
	for _, typ := range []string{"sonarr", "radarr"} {
		for _, p := range paths {
			for _, via := range []string{viaSession, viaFull, viaRead} {
				if via == viaRead && !readable(p) {
					continue
				}
				t.Run(typ+" "+p+" "+via, func(t *testing.T) {
					u := serving(t, "application/json", `{"page":1,"records":[`+sonarrHistoryRecord+`]}`)
					s := newStack(t, instance("x", typ, u.URL, sonarrKey))
					rec := s.call(via, http.MethodGet, "/api/i/x/"+p, "")
					if rec.Code != http.StatusOK {
						t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
					}
					wantNoSecrets(t, rec.Body.String())
					sameJSON(t, rec.Body.String(), `{"page":1,"records":[`+sonarrHistoryHidden+`]}`)
				})
			}
		}
	}
}

func releaseItem(guid, info string) map[string]any {
	return map[string]any{
		"guid": guid, "indexerId": 1, "title": "Show.S01E03.720p",
		"downloadUrl": "http://prowlarr:9696/1/download?apikey=88888888888888888888888888888888&link=UHJVWFpl&file=Show.S01E03.720p",
		"infoUrl":     info,
		"commentUrl":  "https://bob:pw1234@indexer.example/comments/abc?passkey=PASSKEY1234",
	}
}

func hiddenRelease(guid, info string) map[string]any {
	return map[string]any{
		"guid": guid, "indexerId": 1, "title": "Show.S01E03.720p",
		"downloadUrl": "http://prowlarr:9696/1/download?apikey=(hidden)&link=UHJVWFpl&file=Show.S01E03.720p",
		"infoUrl":     info,
		"commentUrl":  "https://(hidden)@indexer.example/comments/abc?passkey=(hidden)",
	}
}

func TestReleaseListHidesUrlSecretsForEveryPathAndCaller(t *testing.T) {
	const info = "https://indexer.example/details/abc?apikey=INFOKEY987654321&page=1"
	const infoHidden = "https://indexer.example/details/abc?apikey=(hidden)&page=1"
	for _, typ := range []string{"sonarr", "radarr"} {
		for _, p := range []string{"api/v3/release?episodeId=10", "API/V3/Release?movieId=3", "api/v5/release?episodeId=10"} {
			for _, via := range []string{viaSession, viaFull} {
				for _, escaped := range []bool{true, false} {
					t.Run(typ+" "+p+" "+via+" escaped="+strconv.FormatBool(escaped), func(t *testing.T) {
						list := []any{releaseItem("http://idx.example/get?id=5&apikey=SECRETKEY1234567890", info), releaseItem("plain-guid-1", "https://indexer.example/details/plain")}
						u := serving(t, "application/json", encode(t, list, escaped))
						s := newStack(t, instance("x", typ, u.URL, sonarrKey))
						rec := s.call(via, http.MethodGet, "/api/i/x/"+p, "")
						if rec.Code != http.StatusOK {
							t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
						}
						wantNoSecrets(t, rec.Body.String())
						want := []any{hiddenRelease("http://idx.example/get?id=5&apikey=(hidden)", infoHidden), hiddenRelease("plain-guid-1", "https://indexer.example/details/plain")}
						sameJSON(t, rec.Body.String(), encode(t, want, escaped))
					})
				}
			}
		}
	}
}

func TestReleasePostAnswerHidesUrlSecrets(t *testing.T) {
	for _, typ := range []string{"sonarr", "radarr"} {
		for _, via := range []string{viaSession, viaFull} {
			t.Run(typ+" "+via, func(t *testing.T) {
				item := releaseItem("plain-guid-1", "https://indexer.example/details/abc?apikey=INFOKEY987654321&page=1")
				u := serving(t, "application/json", encode(t, item, false))
				s := newStack(t, instance("x", typ, u.URL, sonarrKey))
				rec := s.call(via, http.MethodPost, "/api/i/x/api/v3/release", `{"guid":"plain-guid-1","indexerId":1}`, withHeader("Content-Type", "application/json"))
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
				}
				wantNoSecrets(t, rec.Body.String())
				sameJSON(t, rec.Body.String(), encode(t, hiddenRelease("plain-guid-1", "https://indexer.example/details/abc?apikey=(hidden)&page=1"), false))
			})
		}
	}
}

func TestProwlarrHistoryHidesUrlSecretsForEveryCaller(t *testing.T) {
	rec1 := map[string]any{"id": 1, "eventType": "indexerQuery", "data": map[string]any{
		"url": "http://probe-web/cgi-bin/api?t=tvsearch&extended=1&cat=5000&r=ADDPARAMSECRET99&apikey=PROBEINDEXERKEY0123456789abcdef&season=1&ep=3&q=Seinfeld", "query": "Seinfeld"}}
	hid1 := map[string]any{"id": 1, "eventType": "indexerQuery", "data": map[string]any{
		"url": "http://probe-web/cgi-bin/api?t=tvsearch&extended=1&cat=5000&r=(hidden)&apikey=(hidden)&season=1&ep=3&q=Seinfeld", "query": "Seinfeld"}}
	rec2 := map[string]any{"id": 2, "eventType": "releaseGrabbed", "data": map[string]any{"url": "http://probe-web/getnzb/abc.nzb?i=7&r=SECRETRKEY0123456789", "source": "Prowlarr"}}
	hid2 := map[string]any{"id": 2, "eventType": "releaseGrabbed", "data": map[string]any{"url": "http://probe-web/getnzb/abc.nzb?i=7&r=(hidden)", "source": "Prowlarr"}}
	for _, p := range []string{"api/v1/history", "api/v1/history?page=1&pageSize=50", "api/v1/history/indexer?indexerId=1", "API/V1/History"} {
		for _, via := range []string{viaSession, viaFull, viaRead} {
			if via == viaRead && !readable(p) {
				continue
			}
			for _, escaped := range []bool{true, false} {
				t.Run(p+" "+via+" escaped="+strconv.FormatBool(escaped), func(t *testing.T) {
					u := serving(t, "application/json", encode(t, map[string]any{"page": 1, "records": []any{rec1, rec2}}, escaped))
					s := newStack(t, instance("idx", "prowlarr", u.URL, prowlarrKey))
					rec := s.call(via, http.MethodGet, "/api/i/idx/"+p, "")
					if rec.Code != http.StatusOK {
						t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
					}
					wantNoSecrets(t, rec.Body.String())
					sameJSON(t, rec.Body.String(), encode(t, map[string]any{"page": 1, "records": []any{hid1, hid2}}, escaped))
				})
			}
		}
	}
}

const (
	sabURL       = "http://probe-web/nothing.nzb?i=7&r=SECRETRKEY0123456789&apikey=abcdefabcdefabcdefabcdefabcdef12"
	sabURLHidden = "http://probe-web/nothing.nzb?i=7&r=(hidden)&apikey=(hidden)"
	sabOther     = "http://probe-web/n.nzb?i=8&apikey=zzzSecretKeyNotHex&t=x"
	sabOtherHid  = "http://probe-web/n.nzb?i=8&apikey=(hidden)&t=x"
)

func sabHistoryJSON(a, b string) string {
	return `{"history":{"noofslots":2,"slots":[{"nzo_id":"SABnzbd_nzo_1","name":"` + a + `","url":"` + a + `","status":"Failed"},{"nzo_id":"SABnzbd_nzo_2","name":"` + b + `","url":"` + b + `","status":"Failed"}]}}`
}

func sabQueueJSON(a, b string) string {
	return `{"queue":{"slots":[{"nzo_id":"SABnzbd_nzo_1","filename":"Trying to fetch NZB from ` + a + `","status":"Grabbing"},{"nzo_id":"SABnzbd_nzo_2","filename":"Trying to fetch NZB from ` + b + `","status":"Grabbing"}]}}`
}

func sabXML(tag, a, b string) string {
	x := func(s string) string { return strings.ReplaceAll(s, "&", "&amp;") }
	return `<?xml version="1.0" encoding="UTF-8" ?><result><slots><slot><nzo_id>SABnzbd_nzo_1</nzo_id><` + tag + `>` + x(a) + `</` + tag + `></slot><slot><nzo_id>SABnzbd_nzo_2</nzo_id><` + tag + `>` + x(b) + `</` + tag + `></slot></slots></result>`
}

func TestSabnzbdHistoryAndQueueHideUrlSecrets(t *testing.T) {
	cases := []struct {
		name, query, ctype, body, want string
	}{
		{"history json", "mode=history&output=json", "application/json", sabHistoryJSON(sabURL, sabOther), sabHistoryJSON(sabURLHidden, sabOtherHid)},
		{"queue json", "mode=queue&output=json", "application/json", sabQueueJSON(sabURL, sabOther), sabQueueJSON(sabURLHidden, sabOtherHid)},
		{"history xml", "mode=history&output=xml", "text/xml", sabXML("url", sabURL, sabOther), sabXML("url", sabURLHidden, sabOtherHid)},
		{"queue xml", "mode=queue&output=xml", "text/xml", sabXML("filename", sabURL, sabOther), sabXML("filename", sabURLHidden, sabOtherHid)},
	}
	for _, c := range cases {
		for _, how := range []string{"query", "form"} {
			for _, via := range []string{viaSession, viaFull, viaRead} {
				if how == "form" && via == viaRead {
					continue
				}
				t.Run(c.name+" "+how+" "+via, func(t *testing.T) {
					u := serving(t, c.ctype, c.body)
					s := newStack(t, instance("sab", "sabnzbd", u.URL, sabKey))
					var rec *httptest.ResponseRecorder
					if how == "query" {
						rec = s.call(via, http.MethodGet, "/api/i/sab/api?"+c.query, "")
					} else {
						rec = s.call(via, http.MethodPost, "/api/i/sab/api", c.query, withHeader("Content-Type", "application/x-www-form-urlencoded"))
					}
					if rec.Code != http.StatusOK {
						t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
					}
					body := rec.Body.String()
					wantNoSecrets(t, body)
					if strings.HasPrefix(c.ctype, "application/json") {
						sameJSON(t, body, c.want)
					} else if body != c.want {
						t.Errorf("answer differs\n got: %s\nwant: %s", body, c.want)
					}
				})
			}
		}
	}
}

const prowlarrIndexers = `[{"id":1,"name":"Indexer","fields":[{"name":"additionalParameters","value":"&r=ADDPARAMSECRET99"},{"name":"baseUrl","value":"http://idx.example"}]}]`

func TestReadTokenAnswersHideUrlSecretsInEveryAnswer(t *testing.T) {
	cases := []struct {
		name, typ, path, body, want string
	}{
		{"prowlarr indexer", "prowlarr", "api/v1/indexer", prowlarrIndexers,
			`[{"id":1,"name":"Indexer","fields":[{"name":"additionalParameters","value":"&r=(hidden)"},{"name":"baseUrl","value":"http://idx.example"}]}]`},
		{"sonarr queue", "sonarr", "api/v3/queue",
			`{"records":[{"title":"X","downloadId":"d","errorMessage":"fetch http://idx.example/x?apikey=QSECRET1234567890&i=1 failed","outputPath":"/d"}]}`,
			`{"records":[{"title":"X","downloadId":"d","errorMessage":"fetch http://idx.example/x?apikey=(hidden)&i=1 failed","outputPath":"/d"}]}`},
		{"sonarr series text", "sonarr", "api/v3/series",
			`[{"title":"Show","overview":"see http://idx.example/x?token=TEXTSECRET4321&i=1 here"}]`,
			`[{"title":"Show","overview":"see http://idx.example/x?token=(hidden)&i=1 here"}]`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := serving(t, "application/json", c.body)
			s := newStack(t, instance("x", c.typ, u.URL, sonarrKey))
			rec := s.call(viaRead, http.MethodGet, "/api/i/x/"+c.path, "")
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
			}
			wantNoSecrets(t, rec.Body.String())
			sameJSON(t, rec.Body.String(), c.want)
		})
	}
}

func TestSessionKeepsAdditionalParametersOfProwlarrIndexer(t *testing.T) {
	u := serving(t, "application/json", prowlarrIndexers)
	s := newStack(t, instance("idx", "prowlarr", u.URL, prowlarrKey))
	rec := s.call(viaSession, http.MethodGet, "/api/i/idx/api/v1/indexer", "")
	sameJSON(t, rec.Body.String(), prowlarrIndexers)
}

func TestOtherAnswersKeepTheirUrlsForSessionAndFullToken(t *testing.T) {
	const series = `[{"title":"Show","overview":"see http://idx.example/x?apikey=TEXTSECRET4321&i=1 here"}]`
	for _, via := range []string{viaSession, viaFull} {
		t.Run(via, func(t *testing.T) {
			u := serving(t, "application/json", series)
			s := newStack(t, instance("tv", "sonarr", u.URL, sonarrKey))
			rec := s.call(via, http.MethodGet, "/api/i/tv/api/v3/series", "")
			if got := rec.Body.String(); got != series {
				t.Errorf("body = %q, want it unchanged", got)
			}
		})
	}
}

func TestHistoryWithoutSecretsIsByteIdentical(t *testing.T) {
	const body = "{ \"page\": 1,\n  \"records\": [ {\"id\":1,\"data\":{\"downloadUrl\":\"http://h/x?t=search&i=7\\u0026page=1\",\"message\":\"ok\"}} ]\n}\n"
	for _, typ := range []string{"sonarr", "radarr"} {
		for _, via := range []string{viaSession, viaFull, viaRead} {
			t.Run(typ+" "+via, func(t *testing.T) {
				u := serving(t, "application/json", body)
				s := newStack(t, instance("x", typ, u.URL, sonarrKey))
				rec := s.call(via, http.MethodGet, "/api/i/x/api/v3/history", "")
				if got := rec.Body.String(); got != body {
					t.Errorf("body = %q, want it byte-identical", got)
				}
			})
		}
	}
}

func TestGzipAndRangeCannotBypassTheHiding(t *testing.T) {
	cases := []struct {
		name, typ, path, ctype, body, want string
		via                                []string
	}{
		{"sonarr history", "sonarr", "api/v3/history", "application/json", `{"page":1,"records":[` + sonarrHistoryRecord + `]}`, `{"page":1,"records":[` + sonarrHistoryHidden + `]}`, []string{viaSession, viaFull, viaRead}},
		{"sab history", "sabnzbd", "api?mode=history&output=json", "application/json", sabHistoryJSON(sabURL, sabOther), sabHistoryJSON(sabURLHidden, sabOtherHid), []string{viaSession, viaFull, viaRead}},
		{"prowlarr indexer", "prowlarr", "api/v1/indexer", "application/json", prowlarrIndexers, `[{"id":1,"name":"Indexer","fields":[{"name":"additionalParameters","value":"&r=(hidden)"},{"name":"baseUrl","value":"http://idx.example"}]}]`, []string{viaRead}},
	}
	for _, c := range cases {
		for _, via := range c.via {
			t.Run(c.name+" "+via, func(t *testing.T) {
				u := serving(t, c.ctype, c.body)
				s := newStack(t, instance("x", c.typ, u.URL, sonarrKey))
				rec := s.call(via, http.MethodGet, "/api/i/x/"+c.path, "", withHeader("Accept-Encoding", "gzip, deflate"), withHeader("Range", "bytes=10-20"))
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
				}
				if h := u.last(t).header; h.Get("Range") != "" || h.Get("If-Range") != "" {
					t.Errorf("upstream got Range %q / If-Range %q, parts could be read piece by piece", h.Get("Range"), h.Get("If-Range"))
				}
				if got := rec.Header().Get("Content-Encoding"); got != "" {
					t.Errorf("Content-Encoding = %q, the browser gets plain text", got)
				}
				body := rec.Body.String()
				if got := rec.Header().Get("Content-Length"); got != "" && got != strconv.Itoa(len(body)) {
					t.Errorf("Content-Length = %s, body has %d bytes", got, len(body))
				}
				wantNoSecrets(t, body)
				sameJSON(t, body, c.want)
			})
		}
	}
}

const (
	grabGuid       = "http://idx.example/get?id=5&apikey=SECRETKEY1234567890"
	grabGuidHidden = "http://idx.example/get?id=5&apikey=(hidden)"
)

func grabUpstream(t *testing.T) *upstream {
	var u *upstream
	u = newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodGet {
			list := []any{
				map[string]any{"guid": grabGuid, "indexerId": 1, "title": "Secret.Release"},
				map[string]any{"guid": "plain-guid-1", "indexerId": 2, "title": "Plain.Release"},
			}
			_, _ = io.WriteString(w, encode(t, list, false))
			return
		}
		var in map[string]any
		_ = json.Unmarshal(u.last(t).body, &in)
		_, _ = io.WriteString(w, encode(t, map[string]any{"guid": in["guid"], "title": "grabbed"}, false))
	})
	return u
}

func shownGuids(t *testing.T, rec *httptest.ResponseRecorder) []string {
	t.Helper()
	var list []struct{ Guid string }
	if err := json.Unmarshal(rec.Body.Bytes(), &list); err != nil || len(list) != 2 {
		t.Fatalf("list answer %q: %v", rec.Body.String(), err)
	}
	return []string{list[0].Guid, list[1].Guid}
}

func postedGuid(t *testing.T, u *upstream) string {
	t.Helper()
	var in map[string]any
	if err := json.Unmarshal(u.last(t).body, &in); err != nil {
		t.Fatalf("upstream body %q: %v", u.last(t).body, err)
	}
	if in["indexerId"] != float64(1) {
		t.Errorf("upstream got indexerId %v, want 1", in["indexerId"])
	}
	g, _ := in["guid"].(string)
	return g
}

func TestGrabWithHiddenGuidReachesTheAppWithTheOriginalGuid(t *testing.T) {
	for _, typ := range []string{"sonarr", "radarr"} {
		for _, via := range []string{viaSession, viaFull} {
			t.Run(typ+" "+via, func(t *testing.T) {
				u := grabUpstream(t)
				s := newStack(t, instance("x", typ, u.URL, sonarrKey))
				list := s.call(via, http.MethodGet, "/api/i/x/api/v3/release?episodeId=10", "")
				shown := shownGuids(t, list)
				if shown[0] != grabGuidHidden || shown[1] != "plain-guid-1" {
					t.Fatalf("guids shown = %q, want %q and the plain one", shown, grabGuidHidden)
				}
				rec := s.call(via, http.MethodPost, "/api/i/x/api/v3/release", `{"guid":"`+shown[0]+`","indexerId":1}`, withHeader("Content-Type", "application/json"))
				if rec.Code != http.StatusOK {
					t.Fatalf("grab status = %d: %s", rec.Code, rec.Body.String())
				}
				if got := postedGuid(t, u); got != grabGuid {
					t.Errorf("upstream got guid %q, want the original %q", got, grabGuid)
				}
				wantNoSecrets(t, rec.Body.String())
				if !strings.Contains(rec.Body.String(), grabGuidHidden) {
					t.Errorf("grab answer lost the hidden guid: %s", rec.Body.String())
				}
			})
		}
	}
}

func TestGrabWithGuidWithoutSecretPassesUnchanged(t *testing.T) {
	u := grabUpstream(t)
	s := newStack(t, instance("x", "sonarr", u.URL, sonarrKey))
	shown := shownGuids(t, s.call(viaSession, http.MethodGet, "/api/i/x/api/v3/release?episodeId=10", ""))
	rec := s.call(viaSession, http.MethodPost, "/api/i/x/api/v3/release", `{"guid":"`+shown[1]+`","indexerId":1}`, withHeader("Content-Type", "application/json"))
	if rec.Code != http.StatusOK {
		t.Fatalf("grab status = %d: %s", rec.Code, rec.Body.String())
	}
	if got := postedGuid(t, u); got != "plain-guid-1" {
		t.Errorf("upstream got guid %q, want plain-guid-1", got)
	}
}

func TestGrabKeepsTheOtherFieldsOfTheBody(t *testing.T) {
	u := grabUpstream(t)
	s := newStack(t, instance("x", "sonarr", u.URL, sonarrKey))
	shown := shownGuids(t, s.call(viaSession, http.MethodGet, "/api/i/x/api/v3/release?episodeId=10", ""))
	if shown[0] != grabGuidHidden {
		t.Fatalf("guid shown = %q, want %q", shown[0], grabGuidHidden)
	}
	s.call(viaSession, http.MethodPost, "/api/i/x/api/v3/release", fmt.Sprintf(`{"guid":%q,"indexerId":1,"downloadClientId":4}`, shown[0]), withHeader("Content-Type", "application/json"))
	var in map[string]any
	if err := json.Unmarshal(u.last(t).body, &in); err != nil {
		t.Fatal(err)
	}
	if in["guid"] != grabGuid || in["indexerId"] != float64(1) || in["downloadClientId"] != float64(4) || len(in) != 3 {
		t.Errorf("upstream body = %v, want the original guid and the other fields as sent", in)
	}
}

func TestHiddenGuidIsOnlyResolvedForTheInstanceThatShowedIt(t *testing.T) {
	u1, u2 := grabUpstream(t), grabUpstream(t)
	s := newStack(t, instance("tv", "sonarr", u1.URL, sonarrKey), instance("tv2", "sonarr", u2.URL, sonarrKey))
	shown := shownGuids(t, s.call(viaSession, http.MethodGet, "/api/i/tv/api/v3/release?episodeId=10", ""))
	if shown[0] != grabGuidHidden {
		t.Fatalf("guid shown = %q, want %q", shown[0], grabGuidHidden)
	}
	s.call(viaSession, http.MethodPost, "/api/i/tv2/api/v3/release", `{"guid":"`+shown[0]+`","indexerId":1}`, withHeader("Content-Type", "application/json"))
	if got := postedGuid(t, u2); got != grabGuidHidden {
		t.Errorf("other instance got guid %q, want the hidden one %q", got, grabGuidHidden)
	}
}
