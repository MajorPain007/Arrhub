package proxy_test

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
)

func originalOf(t *testing.T, typ, base string, h http.HandlerFunc) (*proxy.Proxy, *upstream) {
	t.Helper()
	u := newUpstream(t, h)
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir(), "ARRHUB_TV_TYPE=" + typ, "ARRHUB_TV_URL=" + u.URL + base, "ARRHUB_TV_APIKEY=" + sonarrKey})
	if err != nil {
		t.Fatal(err)
	}
	return proxy.New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil))), u
}

func answer(ctype, body string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", ctype)
		_, _ = io.WriteString(w, body)
	}
}

func original(p *proxy.Proxy, method, target, body string, headers ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	for i := 0; i < len(headers); i += 2 {
		r.Header.Add(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	p.Original(rec, r)
	return rec
}

func TestOriginalMovesAddresses(t *testing.T) {
	for _, c := range []struct{ name, typ, base, path, ctype, in, want string }{
		{"arr page", "sonarr", "", "", "text/html", `<link href="/Content/a.css"><script>window.Sonarr = { urlBase: '' };</script><script src="/index.js">`, `<link href="/app/tv/Content/a.css"><script>window.Sonarr = { urlBase: '/app/tv' };</script><script src="/app/tv/index.js">`},
		{"arr page with its own base", "sonarr", "/tv", "", "text/html", `<link href="/tv/Content/a.css"> urlBase: '/tv'`, `<link href="/app/tv/Content/a.css"> urlBase: '/app/tv'`},
		{"foreign links stay", "sonarr", "", "", "text/html", `<a href="//cdn.example/x"><a href="https://example.com/">`, `<a href="//cdn.example/x"><a href="https://example.com/">`},
		{"start values", "sonarr", "/tv", "initialize.json", "application/json", `{"apiRoot":"/tv/api/v3","apiKey":"` + sonarrKey + `","urlBase":"/tv"}`, `{"apiKey":"(hidden)","apiRoot":"/app/tv/api/v3","urlBase":"/app/tv"}`},
		{"covers", "sonarr", "", "api/v3/series", "application/json", `[{"url":"/MediaCover/1/poster.jpg","path":"/data/MediaCover"}]`, `[{"url":"/app/tv/MediaCover/1/poster.jpg","path":"/data/MediaCover"}]`},
		{"search helper", "sonarr", "", "1-a.js", "text/javascript", `r.p="/";importScripts(r.p+r.u(e))`, `r.p="/app/tv/";importScripts(r.p+r.u(e))`},
		{"sab page", "sabnzbd", "", "config", "text/html; charset=utf-8", `<a href="/"><form action="/config/save"> url: "/api", rootURL = '/'; folderBrowseUrl = "/api?mode=browse"`, `<a href="/app/tv/"><form action="/app/tv/config/save"> url: "/app/tv/api", rootURL = '/app/tv/'; folderBrowseUrl = "/app/tv/api?mode=browse"`},
		{"sab folders stay", "sabnzbd", "", "config", "text/html", `<input value="/downloads" data-initialdir="/config">`, `<input value="/downloads" data-initialdir="/config">`},
	} {
		t.Run(c.name, func(t *testing.T) {
			p, _ := originalOf(t, c.typ, c.base, answer(c.ctype, c.in))
			if got := original(p, http.MethodGet, "/app/tv/"+c.path, "").Body.String(); got != c.want {
				t.Errorf("got  %s\nwant %s", got, c.want)
			}
		})
	}
}

func TestOriginalSendsKeyAndKeepsCoversOnSave(t *testing.T) {
	p, u := originalOf(t, "sonarr", "", answer("application/json", `{}`))
	original(p, http.MethodPut, "/app/tv/api/v3/series/1?access_token=x&a=b&apikey=y", `{"url":"/app/tv/MediaCover/1/poster.jpg"}`,
		"Content-Type", "application/json", "X-Api-Key", "(hidden)", "Cookie", browserCookie, "Origin", "http://example.com")
	got := u.reqs[0]
	if got.header.Get("X-Api-Key") != sonarrKey || got.rawQuery != "a=b" || got.path != "/api/v3/series/1" {
		t.Errorf("key sent = %v, query %q, path %q", got.header.Get("X-Api-Key") == sonarrKey, got.rawQuery, got.path)
	}
	if string(got.body) != `{"url":"/MediaCover/1/poster.jpg"}` {
		t.Errorf("body = %s", got.body)
	}
	if got.header.Get("Cookie") != "" || got.header.Get("Origin") != "" {
		t.Errorf("cookie %q and origin %q must not reach the app", got.header.Get("Cookie"), got.header.Get("Origin"))
	}
}

func TestOriginalKeepsCookiesApart(t *testing.T) {
	p, u := originalOf(t, "sabnzbd", "", func(w http.ResponseWriter, _ *http.Request) {
		http.SetCookie(w, &http.Cookie{Name: "session", Value: "abc", Path: "/"})
	})
	rec := original(p, http.MethodGet, "/app/tv/", "", "Cookie", browserCookie+"; app.tv.session=abc; app.other.session=zzz")
	if got := u.reqs[0].header.Get("Cookie"); got != "session=abc" {
		t.Errorf("cookie sent = %q", got)
	}
	if got := rec.Header().Get("Set-Cookie"); got != "app.tv.session=abc; Path=/app/tv/" {
		t.Errorf("cookie set = %q", got)
	}
	if strings.Contains(u.reqs[0].rawQuery, "apikey") {
		t.Error("the key of SABnzbd must not be added to its pages")
	}
}

func TestOriginalMovesRedirects(t *testing.T) {
	to := ""
	p, u := originalOf(t, "sabnzbd", "", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Location", to)
		w.WriteHeader(http.StatusFound)
	})
	for in, want := range map[string]string{
		"/config?x=1#top":               "/app/tv/config?x=1#top",
		u.URL + "/config":               "/app/tv/config",
		"https://example.com/elsewhere": "https://example.com/elsewhere",
	} {
		to = in
		if got := original(p, http.MethodGet, "/app/tv/config/", "").Header().Get("Location"); got != want {
			t.Errorf("%s: got %s, want %s", in, got, want)
		}
	}
}

func TestCoverFollowsTheOpenApp(t *testing.T) {
	p, _ := originalOf(t, "sonarr", "", answer("image/jpeg", ""))
	for referer, want := range map[string]string{
		"http://example.com/app/tv/series/x": "/app/tv/MediaCover/1/poster.jpg?h=1",
		"http://evil.example/app/tv/":        "",
		"http://example.com/app/other/":      "",
		"":                                   "",
	} {
		r := httptest.NewRequest(http.MethodGet, "/MediaCover/1/poster.jpg?h=1", nil)
		r.Header.Set("Referer", referer)
		rec := httptest.NewRecorder()
		p.Cover(rec, r)
		if got := rec.Header().Get("Location"); got != want {
			t.Errorf("%q: got %q, want %q", referer, got, want)
		}
	}
}
