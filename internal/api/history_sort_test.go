package api_test

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"testing"
)

type sortFake struct {
	mu      sync.Mutex
	queries []url.Values
}

func (f *sortFake) handle(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	f.queries = append(f.queries, r.URL.Query())
	f.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	_, _ = fmt.Fprint(w, historyArrBody(2,
		historySonarrRec(101, "grabbed", historyBase(20, 10, 0), "A", 1),
		historySonarrRec(102, "downloadFolderImported", historyBase(20, 12, 0), "B", 2)))
}

func TestHistorySortIsAskedFromTheAppAndItsOrderIsKept(t *testing.T) {
	for _, tc := range []struct{ kind, sort, order, key, direction string }{
		{"sonarr", "title", "ascending", "series.sortTitle", "ascending"},
		{"sonarr", "date", "ascending", "date", "ascending"},
		{"radarr", "title", "", "movieMetadata.sortTitle", "descending"},
		{"radarr", "languages", "descending", "languages", "descending"},
		{"radarr", "quality", "ascending", "quality", "ascending"},
	} {
		e, f := newEnv(t), &sortFake{}
		addInstance(t, e, "a", tc.kind, "App", newUpstream(t, f.handle).URL, sonarrKey)
		r := getHistory(t, e, "instance=a&sort="+tc.sort+"&order="+tc.order)
		if got := strings.Join(historyTitles(r.Items), ","); got != "a/grabbed,a/imported" {
			t.Errorf("%s %s: items = %s, want the order of the app", tc.kind, tc.sort, got)
		}
		if len(f.queries) != 1 {
			t.Fatalf("%s %s: %d requests, want 1", tc.kind, tc.sort, len(f.queries))
		}
		q := f.queries[0]
		if len(q["sortKey"]) != 1 || q.Get("sortKey") != tc.key || q.Get("sortDirection") != tc.direction {
			t.Errorf("%s %s: query = %v", tc.kind, tc.sort, q)
		}
	}
}

func TestHistorySortDoesNotReachTheKeptNewestEvents(t *testing.T) {
	e, f := newEnv(t), &sortFake{}
	addInstance(t, e, "a", "sonarr", "App", newUpstream(t, f.handle).URL, sonarrKey)
	getHistory(t, e, "instance=a&sort=title&order=ascending")
	if r := getHistory(t, e, "instance=a"); historyTitles(r.Items)[0] != "a/imported" {
		t.Errorf("items = %v, want newest first", historyTitles(r.Items))
	}
	if q := f.queries[1]; q.Get("sortKey") != "date" || q.Get("sortDirection") != "descending" {
		t.Errorf("default query = %v, want date descending", q)
	}
}

func TestHistoryRejectsASortTheSourceCannotDo(t *testing.T) {
	s := newHistorySetup(t)
	for _, q := range []string{"sort=title", "instance=sab&sort=date", "instance=tv&sort=quality", "instance=tv&sort=size", "instance=movies&sort=title&order=up"} {
		s.e.want(s.e.do(http.MethodGet, "/api/activity/history?"+q, ""), http.StatusBadRequest)
	}
}
