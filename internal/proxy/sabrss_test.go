package proxy_test

import (
	"net/http"
	"net/url"
	"strings"
	"testing"
)

const (
	sabItemKey  = "ITEMKEY99"
	sabItemURL  = "https://idx.example/get.nzb?id=1&apikey=" + sabItemKey
	sabItemPage = `<form action="download" method="get"><input type="hidden" value="Feed" name="feed" />` +
		`<input type="hidden" name="url" value="https://idx.example/get.nzb?id=1&amp;apikey=` + sabItemKey + `" />` +
		`<input type="hidden" name="nzbname" value="Show.S01E01" /></form>`
	sabItemShown = "https://idx.example/get.nzb?id=1&apikey=(hidden)"
)

func sabRSSServe(t *testing.T) (*env, *upstream) {
	t.Helper()
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/download") {
			http.Redirect(w, r, "/config/rss?feed=Feed", http.StatusSeeOther)
			return
		}
		w.Header().Set("Content-Type", "text/html;charset=utf-8")
		_, _ = w.Write([]byte(sabItemPage))
	})
	return newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey)), u
}

func downloadQuery(shown string) string {
	return "/api/i/sab/config/rss/download?" + url.Values{"feed": {"Feed"}, "url": {shown}, "nzbname": {"Show.S01E01"}}.Encode()
}

func TestSabnzbdRSSResultLinksAreHidden(t *testing.T) {
	e, _ := sabRSSServe(t)
	e.secrets = append(e.secrets, sabItemKey)
	rec := e.do(http.MethodGet, "/api/i/sab/config/rss/?feed=Feed", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", rec.Code, rec.Body)
	}
	if strings.Contains(rec.Body.String(), sabItemKey) {
		t.Fatalf("indexer key still in the page: %s", rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "apikey=(hidden)") || !strings.Contains(rec.Body.String(), "Show.S01E01") {
		t.Errorf("result link not shown hidden: %s", rec.Body)
	}
}

func TestSabnzbdRSSDownloadGetsTheRememberedLink(t *testing.T) {
	e, u := sabRSSServe(t)
	e.do(http.MethodGet, "/api/i/sab/config/rss/?feed=Feed", nil)
	rec := e.do(http.MethodGet, downloadQuery(sabItemShown), nil)
	if rec.Code != http.StatusSeeOther {
		t.Fatalf("status = %d: %s", rec.Code, rec.Body)
	}
	last := u.reqs[len(u.reqs)-1]
	q, _ := url.ParseQuery(last.rawQuery)
	if !strings.HasSuffix(last.path, "/config/rss/download") || q.Get("url") != sabItemURL || q.Get("nzbname") != "Show.S01E01" || q.Get("feed") != "Feed" {
		t.Errorf("forwarded %s ?%s", last.path, last.rawQuery)
	}
}

func TestSabnzbdRSSDownloadOfAnUnknownHiddenLinkIsRejected(t *testing.T) {
	e, u := sabRSSServe(t)
	rec := e.do(http.MethodGet, downloadQuery(sabItemShown), nil)
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "read the feed again") {
		t.Errorf("status = %d: %s", rec.Code, rec.Body)
	}
	if len(u.reqs) != 0 {
		t.Errorf("SABnzbd was asked %d times, want 0", len(u.reqs))
	}
}

func TestSabnzbdRSSLinkIsRememberedPerInstance(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		_, _ = w.Write([]byte(sabItemPage))
	})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey), instance("sab2", "sabnzbd", u.URL, sabKey))
	e.do(http.MethodGet, "/api/i/sab/config/rss/?feed=Feed", nil)
	rec := e.do(http.MethodGet, strings.Replace(downloadQuery(sabItemShown), "/i/sab/", "/i/sab2/", 1), nil)
	if rec.Code != http.StatusBadRequest {
		t.Errorf("status = %d, want 400: a link read through one SABnzbd must not reach another", rec.Code)
	}
}

func TestSabnzbdRSSDownloadWithAPlainLinkPassesUnchanged(t *testing.T) {
	e, u := sabRSSServe(t)
	plain := "https://idx.example/get.nzb?id=7"
	if rec := e.do(http.MethodGet, downloadQuery(plain), nil); rec.Code != http.StatusSeeOther {
		t.Fatalf("status = %d: %s", rec.Code, rec.Body)
	}
	q, _ := url.ParseQuery(u.reqs[len(u.reqs)-1].rawQuery)
	if q.Get("url") != plain {
		t.Errorf("url = %q, want %q", q.Get("url"), plain)
	}
}

func TestSabnzbdDisableAPIKeyIsLocked(t *testing.T) {
	u := sabStoreUpstream(t, sabStore{config: `{"config":{"misc":{}}}`})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	for _, q := range []string{"mode=set_config&section=misc&keyword=disable_api_key&value=1", "mode=set_config_default&keyword=disable_api_key"} {
		if rec := e.do(http.MethodGet, "/api/i/sab/api?output=json&"+q, nil); rec.Code != http.StatusForbidden {
			t.Errorf("%s: status = %d, want 403", q, rec.Code)
		}
	}
	if n := len(sabSetUpstream(u)); n != 0 {
		t.Errorf("SABnzbd was asked %d times, want 0", n)
	}
}
