package proxy_test

import (
	"net/http"
	"strings"
	"testing"
)

func TestSabCallsThatChangeSomethingAreLoggedWithTheUser(t *testing.T) {
	u := newUpstream(t, nil)
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	for target, write := range map[string]bool{
		"api?mode=queue&output=json&start=0&limit=20":                   false,
		"api?mode=history&output=json&archive=1":                        false,
		"api?mode=get_config&output=json&section=misc":                  false,
		"api?mode=get_cats&output=json":                                 false,
		"api?mode=version":                                              false,
		"api?mode=warnings&output=json":                                 false,
		"api?mode=server_stats&output=json":                             false,
		"api?mode=fullstatus&output=json":                               false,
		"api?mode=eval_sort&sort_string=%25t&output=json":               false,
		"api?mode=%20QUEUE&output=json":                                 false,
		"config/":                                                       false,
		"config/rss/?feed=one":                                          false,
		"api?mode=pause":                                                true,
		"api?mode=resume":                                               true,
		"api?MODE=Pause":                                                true,
		"api?mode=queue&name=delete&value=SABnzbd_nzo_1":                true,
		"api?mode=queue;name=delete;value=SABnzbd_nzo_1":                true,
		"api?mode=history&name=delete&value=SABnzbd_nzo_1&archive=0":    true,
		"api?mode=warnings&name=clear":                                  true,
		"api?mode=set_config&section=misc&keyword=refresh_rate&value=1": true,
		"api?mode=set_config_default&keyword=refresh_rate":              true,
		"api?mode=addurl&name=https://nzb.example.com/x.nzb":            true,
		"api?mode=change_cat&value=SABnzbd_nzo_1&value2=tv":             true,
		"api?mode=retry&value=SABnzbd_nzo_1":                            true,
		"api?mode=restart":                                              true,
		"api?mode=queue&x=1;name=delete&value=SABnzbd_nzo_1":            true,
		"api?mode=queue&mode=pause":                                     true,
		"api":                                                           true,
		"config/rss/download_rss_feed?feed=one":                         true,
		"config/server/clrServer?server=news.example.com":               true,
	} {
		e.logs.Reset()
		if rec := e.do(http.MethodGet, "/api/i/sab/"+target, nil); rec.Code != http.StatusOK {
			t.Fatalf("%s: status = %d", target, rec.Code)
		}
		logs := e.logs.String()
		if got := strings.Contains(logs, "level=INFO") && strings.Contains(logs, " user="); got != write {
			t.Errorf("%s: logged at INFO with user = %v, want %v: %s", target, got, write, logs)
		}
	}
}
