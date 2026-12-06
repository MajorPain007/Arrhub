package proxy_test

import (
	"net/http"
	"net/url"
	"strings"
	"testing"
)

func TestBrowserAPIKeyIsRemovedInAnySpelling(t *testing.T) {
	for _, typ := range []string{"sonarr", "sabnzbd"} {
		for _, name := range []string{"apikey", "ApiKey", "APIKEY", "%61pikey", "api%4Bey", "%41%50%49%4b%45%59"} {
			t.Run(typ+" "+name, func(t *testing.T) {
				u := newUpstream(t, nil)
				e := newEnv(t, instance("x", typ, u.URL, sabKey))
				e.do(http.MethodGet, "/api/i/x/api?keep=1&"+name+"="+browserQuery, nil)
				got := u.last(t).rawQuery
				if strings.Contains(got, browserQuery) {
					t.Errorf("upstream query carries the browser key: %q", got)
				}
				q, err := url.ParseQuery(got)
				if err != nil {
					t.Fatal(err)
				}
				if q.Get("keep") != "1" {
					t.Errorf("upstream query lost keep: %q", got)
				}
			})
		}
	}
}

func TestUpstreamGetsHostOfInstanceURL(t *testing.T) {
	for _, typ := range []string{"sonarr", "sabnzbd"} {
		t.Run(typ, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("x", typ, u.URL, sabKey))
			e.do(http.MethodGet, "http://arrhub.example:9797/api/i/x/api/v3/series", nil)
			want := strings.TrimPrefix(u.URL, "http://")
			if got := u.last(t).host; got != want {
				t.Errorf("upstream Host = %q, want %q", got, want)
			}
		})
	}
}

func TestSABnzbdKeyWithSpecialCharactersArrivesUnchanged(t *testing.T) {
	const key = "a&b+c#d e%f=g?h"
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, key))
	e.do(http.MethodGet, "/api/i/sab/api?mode=queue&output=json", nil)
	q, err := url.ParseQuery(u.last(t).rawQuery)
	if err != nil {
		t.Fatal(err)
	}
	if v := q["apikey"]; len(v) != 1 || v[0] != key {
		t.Errorf("upstream apikey = %q, want the configured key unchanged", v)
	}
	if q.Get("mode") != "queue" || q.Get("output") != "json" || len(q) != 3 {
		t.Errorf("upstream query = %v, want mode, output and apikey only", q)
	}
}

func TestBrowserAPIKeyBehindSemicolonIsRemoved(t *testing.T) {
	for _, typ := range []string{"sonarr", "sabnzbd"} {
		for _, query := range []string{"keep=1;apikey=" + browserQuery, "apikey=" + browserQuery + ";keep=1", "keep=1&x=2;%61pikey=" + browserQuery + ";y=3"} {
			t.Run(typ+" "+query, func(t *testing.T) {
				u := newUpstream(t, nil)
				e := newEnv(t, instance("x", typ, u.URL, sabKey))
				e.do(http.MethodGet, "/api/i/x/api?"+query, nil)
				got := u.last(t).rawQuery
				if strings.Contains(got, browserQuery) {
					t.Errorf("upstream query carries the browser key: %q", got)
				}
				q, err := url.ParseQuery(strings.ReplaceAll(got, ";", "&"))
				if err != nil {
					t.Fatal(err)
				}
				if typ == "sabnzbd" && len(q["apikey"]) != 1 {
					t.Errorf("upstream apikey = %v, want only the configured key", q["apikey"])
				}
			})
		}
	}
}
