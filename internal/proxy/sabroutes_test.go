package proxy_test

import (
	"net/http"
	"strings"
	"testing"
)

func TestSabnzbdPassesTheAPIAndTheWebRoutesArrhubUses(t *testing.T) {
	for _, p := range []string{
		"api?mode=version&output=json",
		"api/?mode=version",
		"config/",
		"config",
		"config/server/clear_server?server=news",
		"config/rss/?feed=Feed",
		"config/rss/test_rss_feed?feed=Feed",
		"config/rss/download_rss_feed?feed=Feed",
		"config/rss/clean_rss_jobs?feed=Feed",
		"config/rss/download?feed=Feed&url=https%3A%2F%2Fidx.example%2Fa.nzb",
		"config/rss/add_rss_feed?feed=Feed&uri=https%3A%2F%2Fidx.example%2Frss",
		"config/rss/del_rss_feed?feed=Feed",
	} {
		t.Run(p, func(t *testing.T) {
			u := newUpstream(t, nil)
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			if rec := e.do(http.MethodGet, "/api/i/sab/"+p, nil); rec.Code != http.StatusOK {
				t.Errorf("status = %d, want 200: %s", rec.Code, rec.Body)
			}
			path, query, _ := strings.Cut(p, "?")
			if rec := e.do(http.MethodPost, "/api/i/sab/"+path, strings.NewReader(query+"&csrf_token=abc"), withHeader("Content-Type", "application/x-www-form-urlencoded")); rec.Code != http.StatusOK {
				t.Errorf("POST status = %d, want 200: %s", rec.Code, rec.Body)
			}
			if u.count() != 2 {
				t.Errorf("upstream requests = %d, want 2", u.count())
			}
		})
	}
}

func TestSabnzbdRejectsEveryOtherWebRoute(t *testing.T) {
	for _, p := range []string{
		"",
		"queue/",
		"history/",
		"config/general/",
		"config/general/generateAPIKey",
		"config/notify/",
		"config/server/",
		"config/server/delServer?server=news",
		"config/server/clrServer?server=news",
		"config/rss/upd_rss_feed?feed=Feed",
		"config/rss/download/extra",
		"config/scheduling/addSchedule",
		"status/",
		"sabnzbd/api?mode=version",
		"apix",
		"config/rss/../../shutdown",
	} {
		for _, method := range []string{http.MethodGet, http.MethodPost} {
			t.Run(method+" "+p, func(t *testing.T) {
				u := newUpstream(t, nil)
				e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
				rec := e.do(method, "/api/i/sab/"+p, strings.NewReader("x=1"), withHeader("Content-Type", "application/x-www-form-urlencoded"))
				if msg := jsonError(t, rec, http.StatusForbidden); !strings.Contains(msg, "SABnzbd itself") {
					t.Errorf("message %q does not say where to go instead", msg)
				}
				if u.count() != 0 {
					t.Errorf("upstream requests = %d, want 0", u.count())
				}
			})
		}
	}
}
