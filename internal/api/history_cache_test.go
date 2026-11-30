package api_test

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/api"
	"github.com/MajorPain007/arrhub/internal/config"
)

type histFake struct {
	*upstream
	fmu    sync.Mutex
	sab    bool
	recs   []string
	total  int
	status int
	delays map[int]time.Duration
	sizes  []int
}

func (f *histFake) handle(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	size, _ := strconv.Atoi(q.Get("pageSize") + q.Get("limit"))
	f.fmu.Lock()
	f.sizes = append(f.sizes, size)
	delay := f.delays[size]
	status := f.status
	n := min(size, len(f.recs))
	recs := slices.Clone(f.recs[:n])
	total := f.total
	sab := f.sab
	f.fmu.Unlock()
	if delay > 0 {
		time.Sleep(delay)
	}
	if status != 0 {
		w.WriteHeader(status)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if sab {
		_, _ = fmt.Fprint(w, historySabBody(total, recs...))
		return
	}
	_, _ = fmt.Fprint(w, historyArrBody(total, recs...))
}

func (f *histFake) sizeList() []int {
	f.fmu.Lock()
	defer f.fmu.Unlock()
	return slices.Clone(f.sizes)
}

func (f *histFake) requests() int { return len(f.sizeList()) }

func (f *histFake) setStatus(code int) {
	f.fmu.Lock()
	defer f.fmu.Unlock()
	f.status = code
}

func (f *histFake) setDelay(size int, d time.Duration) {
	f.fmu.Lock()
	defer f.fmu.Unlock()
	f.delays[size] = d
}

func (f *histFake) replace(recs []string, total int) {
	f.fmu.Lock()
	defer f.fmu.Unlock()
	f.recs = recs
	f.total = total
}

type histEv struct {
	key string
	at  time.Time
}

var histBase = time.Date(2026, 11, 20, 12, 0, 0, 0, time.UTC)

func histArrRecs(kind string, off, n int) ([]string, []string) {
	recs := make([]string, n)
	ids := make([]string, n)
	for k := range recs {
		date := histBase.Add(-time.Duration(k*3+off) * time.Minute).Format(time.RFC3339)
		if kind == "radarr" {
			recs[k] = historyRadarrRec(k+1, "grabbed", date, "Film.2024")
		} else {
			recs[k] = historySonarrRec(k+1, "grabbed", date, "Show.S01E01", 1)
		}
		ids[k] = strconv.Itoa(k + 1)
	}
	return recs, ids
}

func histSabRecs(off, n int) ([]string, []string) {
	recs := make([]string, n)
	ids := make([]string, n)
	for k := range recs {
		at := histBase.Add(-time.Duration(k*3+off) * time.Minute).Unix()
		ids[k] = fmt.Sprintf("n%d", k+1)
		recs[k] = historySabSlot(ids[k], "Job", "Completed", at, "")
	}
	return recs, ids
}

func newHistFake(t *testing.T, e *env, id, typ string, recs []string, total int) *histFake {
	t.Helper()
	f := &histFake{sab: typ == "sabnzbd", recs: recs, total: total, delays: map[int]time.Duration{}}
	f.upstream = newUpstream(t, f.handle)
	key := map[string]string{"sonarr": sonarrKey, "radarr": radarrKey, "sabnzbd": sabKey}[typ]
	addInstance(t, e, id, typ, strings.ToUpper(id), f.URL, key)
	return f
}

func histSource(t *testing.T, e *env, id, typ string, off, n, total int) (*histFake, []histEv) {
	t.Helper()
	var recs, ids []string
	if typ == "sabnzbd" {
		recs, ids = histSabRecs(off, n)
	} else {
		recs, ids = histArrRecs(typ, off, n)
	}
	if total < 0 {
		total = n
	}
	f := newHistFake(t, e, id, typ, recs, total)
	var evs []histEv
	for k := 0; k < min(n, 500); k++ {
		evs = append(evs, histEv{id + "/" + ids[k], histBase.Add(-time.Duration(k*3+off) * time.Minute)})
	}
	return f, evs
}

func histExpected(page int, lists ...[]histEv) []string {
	var all []histEv
	for _, l := range lists {
		all = append(all, l...)
	}
	slices.SortFunc(all, func(a, b histEv) int { return b.at.Compare(a.at) })
	from := min((page-1)*50, len(all))
	var keys []string
	for _, ev := range all[from:min(from+50, len(all))] {
		keys = append(keys, ev.key)
	}
	return keys
}

func histKeys(r historyReply) []string {
	keys := []string{}
	for _, it := range r.Items {
		keys = append(keys, it.Key)
	}
	return keys
}

func histWaitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatalf("timeout waiting for %s", what)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func histWaitRequests(t *testing.T, n int, fakes ...*histFake) {
	t.Helper()
	for _, f := range fakes {
		histWaitFor(t, fmt.Sprintf("%d requests at %s", n, f.URL), func() bool { return f.requests() >= n })
	}
}

func histWantSizes(t *testing.T, name string, f *histFake, want ...int) {
	t.Helper()
	if got := f.sizeList(); !slices.Equal(got, want) {
		t.Errorf("%s request sizes = %v, want %v", name, got, want)
	}
}

func histWantCounts(t *testing.T, want int, fakes map[string]*histFake) {
	t.Helper()
	for name, f := range fakes {
		if n := f.requests(); n != want {
			t.Errorf("%s was asked %d times (%v), want %d", name, n, f.sizeList(), want)
		}
	}
}

func histSmallSetup(t *testing.T) (*env, map[string]*histFake, []histEv, []histEv, []histEv) {
	t.Helper()
	e := newEnv(t)
	tv, tvEv := histSource(t, e, "tv", "sonarr", 0, 20, -1)
	mv, mvEv := histSource(t, e, "movies", "radarr", 1, 10, -1)
	sab, sabEv := histSource(t, e, "sab", "sabnzbd", 2, 5, -1)
	return e, map[string]*histFake{"tv": tv, "movies": mv, "sab": sab}, tvEv, mvEv, sabEv
}

func histServe(e *env, target string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, target, nil))
	return rec
}

func TestHistoryFirstPageAsksEachSourceOnlyForFiftyEvents(t *testing.T) {
	e := newEnv(t)
	tv, _ := histSource(t, e, "tv", "sonarr", 0, 120, -1)
	mv, _ := histSource(t, e, "movies", "radarr", 1, 80, -1)
	sab, _ := histSource(t, e, "sab", "sabnzbd", 2, 70, -1)

	getHistory(t, e, "")

	for name, f := range map[string]*histFake{"tv": tv, "movies": mv, "sab": sab} {
		if sizes := f.sizeList(); len(sizes) == 0 || sizes[0] != 50 {
			t.Errorf("%s first request sizes = %v, want it to start with 50", name, sizes)
		}
	}
	histWaitRequests(t, 2, tv, mv, sab)
}

func TestHistoryPageThreeAsksEachSourceForOneHundredFiftyEvents(t *testing.T) {
	e := newEnv(t)
	tv, tvEv := histSource(t, e, "tv", "sonarr", 0, 400, -1)
	mv, mvEv := histSource(t, e, "movies", "radarr", 1, 300, -1)
	sab, sabEv := histSource(t, e, "sab", "sabnzbd", 2, 200, -1)

	r := getHistory(t, e, "page=3")

	for name, f := range map[string]*histFake{"tv": tv, "movies": mv, "sab": sab} {
		if sizes := f.sizeList(); len(sizes) == 0 || sizes[0] != 150 {
			t.Errorf("%s first request sizes = %v, want it to start with 150", name, sizes)
		}
	}
	if want := histExpected(3, tvEv, mvEv, sabEv); !slices.Equal(histKeys(r), want) {
		t.Errorf("page 3 keys = %v, want %v", histKeys(r), want)
	}
	histWaitRequests(t, 2, tv, mv, sab)
}

func TestHistoryAsksForAtMostTheWindowOfFiveHundredEvents(t *testing.T) {
	for page, want := range map[int]int{1: 50, 2: 100, 9: 450, 10: 500, 11: 500, 500: 500} {
		t.Run(fmt.Sprintf("page %d", page), func(t *testing.T) {
			e := newEnv(t)
			tv, _ := histSource(t, e, "tv", "sonarr", 0, 600, -1)
			mv, _ := histSource(t, e, "movies", "radarr", 1, 600, -1)
			sab, _ := histSource(t, e, "sab", "sabnzbd", 2, 600, -1)

			getHistory(t, e, fmt.Sprintf("page=%d", page))

			for name, f := range map[string]*histFake{"tv": tv, "movies": mv, "sab": sab} {
				if sizes := f.sizeList(); len(sizes) == 0 || sizes[0] != want {
					t.Errorf("%s first request sizes = %v, want it to start with %d", name, sizes, want)
				}
			}
			histWaitRequests(t, 1, tv, mv, sab)
			if want == 500 {
				time.Sleep(300 * time.Millisecond)
				for name, f := range map[string]*histFake{"tv": tv, "movies": mv, "sab": sab} {
					histWantSizes(t, name, f, 500)
				}
			}
		})
	}
}

func TestHistoryPartialAnswerEqualsTheFullAnswer(t *testing.T) {
	for _, page := range []int{1, 2, 5, 6, 7} {
		t.Run(fmt.Sprintf("page %d", page), func(t *testing.T) {
			e := newEnv(t)
			tv, tvEv := histSource(t, e, "tv", "sonarr", 0, 120, -1)
			mv, mvEv := histSource(t, e, "movies", "radarr", 1, 80, -1)
			sab, sabEv := histSource(t, e, "sab", "sabnzbd", 2, 70, -1)

			r := getHistory(t, e, fmt.Sprintf("page=%d", page))

			if want := histExpected(page, tvEv, mvEv, sabEv); !slices.Equal(histKeys(r), want) {
				t.Errorf("keys = %v, want %v", histKeys(r), want)
			}
			if r.Total != 270 || r.PageSize != 50 || r.Page != page || r.Truncated || len(r.Errors) != 0 {
				t.Errorf("total/pageSize/page/truncated/errors = %d/%d/%d/%v/%+v", r.Total, r.PageSize, r.Page, r.Truncated, r.Errors)
			}
			histWaitRequests(t, 1, tv, mv, sab)
		})
	}
}

func TestHistoryTotalAndTruncatedFollowTheSourceTotalsEvenForAPartialAnswer(t *testing.T) {
	e := newEnv(t)
	tv, _ := histSource(t, e, "tv", "sonarr", 0, 700, -1)
	mv, _ := histSource(t, e, "movies", "radarr", 1, 80, -1)
	sab, _ := histSource(t, e, "sab", "sabnzbd", 2, 70, -1)

	r := getHistory(t, e, "")

	if r.Total != 650 || !r.Truncated {
		t.Errorf("total/truncated = %d/%v, want 650/true (500 + 80 + 70)", r.Total, r.Truncated)
	}
	histWaitRequests(t, 2, tv)
	histWaitRequests(t, 1, mv, sab)
}

func TestHistoryCountsOnlyDeliveredEventsWhenASourceDeliversLessThanItClaims(t *testing.T) {
	t.Run("arr", func(t *testing.T) {
		e := newEnv(t)
		recs, _ := histArrRecs("sonarr", 0, 30)
		newHistFake(t, e, "tv", "sonarr", recs, 900)
		srecs, _ := histSabRecs(2, 20)
		newHistFake(t, e, "sab", "sabnzbd", srecs, 20)
		r := getHistory(t, e, "")
		if r.Total != 50 || !r.Truncated {
			t.Errorf("total/truncated = %d/%v, want 50/true", r.Total, r.Truncated)
		}
	})
	t.Run("sab", func(t *testing.T) {
		e := newEnv(t)
		srecs, _ := histSabRecs(2, 30)
		newHistFake(t, e, "sab", "sabnzbd", srecs, 777)
		r := getHistory(t, e, "")
		if r.Total != 30 || !r.Truncated {
			t.Errorf("total/truncated = %d/%v, want 30/true", r.Total, r.Truncated)
		}
	})
	t.Run("complete", func(t *testing.T) {
		e := newEnv(t)
		recs, _ := histArrRecs("sonarr", 0, 40)
		newHistFake(t, e, "tv", "sonarr", recs, 40)
		r := getHistory(t, e, "")
		if r.Total != 40 || r.Truncated {
			t.Errorf("total/truncated = %d/%v, want 40/false", r.Total, r.Truncated)
		}
	})
}

func TestHistoryInstanceFilterAsksOnlyThatSourceForFiftyEvents(t *testing.T) {
	e := newEnv(t)
	tv, tvEv := histSource(t, e, "tv", "sonarr", 0, 120, -1)
	mv, _ := histSource(t, e, "movies", "radarr", 1, 80, -1)
	sab, _ := histSource(t, e, "sab", "sabnzbd", 2, 70, -1)

	r := getHistory(t, e, "instance=tv")

	if want := histExpected(1, tvEv); !slices.Equal(histKeys(r), want) || r.Total != 120 {
		t.Errorf("keys = %v total %d", histKeys(r), r.Total)
	}
	if sizes := tv.sizeList(); len(sizes) == 0 || sizes[0] != 50 {
		t.Errorf("tv first request sizes = %v, want it to start with 50", sizes)
	}
	histWaitRequests(t, 2, tv)
	time.Sleep(200 * time.Millisecond)
	if mv.requests() != 0 || sab.requests() != 0 {
		t.Errorf("other sources were asked: movies %v, sab %v", mv.sizeList(), sab.sizeList())
	}
}

func TestHistoryTypeFilterAsksForTheFullWindow(t *testing.T) {
	e := newEnv(t)
	tv, tvEv := histSource(t, e, "tv", "sonarr", 0, 120, -1)
	mv, mvEv := histSource(t, e, "movies", "radarr", 1, 80, -1)
	sab, _ := histSource(t, e, "sab", "sabnzbd", 2, 70, -1)

	r := getHistory(t, e, "type=grabbed")

	if want := histExpected(1, tvEv, mvEv); !slices.Equal(histKeys(r), want) {
		t.Errorf("keys = %v, want the first 50 grabbed of tv and movies", histKeys(r))
	}
	if r.Total != 200 {
		t.Errorf("total = %d, want 200 (120 sonarr + 80 radarr grabbed)", r.Total)
	}
	for name, f := range map[string]*histFake{"tv": tv, "movies": mv, "sab": sab} {
		if sizes := f.sizeList(); len(sizes) == 0 || sizes[0] != 500 {
			t.Errorf("%s first request sizes = %v, want it to start with 500", name, sizes)
		}
	}
	time.Sleep(300 * time.Millisecond)
	for name, f := range map[string]*histFake{"tv": tv, "movies": mv, "sab": sab} {
		histWantSizes(t, name, f, 500)
	}
}

func TestHistoryTypeFilterWithInstanceAsksOnlyThatSourceForTheFullWindow(t *testing.T) {
	e := newEnv(t)
	tv, _ := histSource(t, e, "tv", "sonarr", 0, 120, -1)
	sab, _ := histSource(t, e, "sab", "sabnzbd", 2, 70, -1)

	r := getHistory(t, e, "instance=sab&type=completed")

	if r.Total != 70 || len(r.Items) != 50 {
		t.Errorf("total/items = %d/%d", r.Total, len(r.Items))
	}
	histWantSizes(t, "sab", sab, 500)
	if tv.requests() != 0 {
		t.Errorf("tv was asked %v", tv.sizeList())
	}
}

func TestHistoryRepeatedPageAndFilterCallsWithinTheLifetimeDoNotAskTheAppsAgain(t *testing.T) {
	e, fakes, tvEv, mvEv, sabEv := histSmallSetup(t)

	first := getHistory(t, e, "")
	for _, q := range []string{"", "page=2", "type=grabbed", "type=completed", "instance=tv", "instance=sab&type=completed", "type=failed&page=3"} {
		getHistory(t, e, q)
	}

	histWantCounts(t, 1, fakes)
	if want := histExpected(1, tvEv, mvEv, sabEv); !slices.Equal(histKeys(first), want) {
		t.Errorf("keys = %v, want %v", histKeys(first), want)
	}
	if again := getHistory(t, e, ""); !slices.Equal(histKeys(again), histKeys(first)) || again.Total != first.Total {
		t.Errorf("repeated answer differs: %v vs %v", histKeys(again), histKeys(first))
	}
}

func TestHistoryFetchesTheFullWindowOnceInTheBackgroundAndThenServesEverythingFromRam(t *testing.T) {
	e := newEnv(t)
	tv, tvEv := histSource(t, e, "tv", "sonarr", 0, 700, -1)
	sab, sabEv := histSource(t, e, "sab", "sabnzbd", 2, 300, -1)

	getHistory(t, e, "")
	histWaitRequests(t, 2, tv, sab)

	p10 := getHistory(t, e, "page=10")
	if want := histExpected(10, tvEv, sabEv); !slices.Equal(histKeys(p10), want) {
		t.Errorf("page 10 keys = %v, want %v", histKeys(p10), want)
	}
	if p10.Total != 800 || !p10.Truncated {
		t.Errorf("total/truncated = %d/%v, want 800/true", p10.Total, p10.Truncated)
	}
	getHistory(t, e, "page=3")
	getHistory(t, e, "type=grabbed")
	getHistory(t, e, "type=completed&page=2")
	getHistory(t, e, "instance=sab&page=6")

	time.Sleep(300 * time.Millisecond)
	histWantSizes(t, "tv", tv, 50, 500)
	histWantSizes(t, "sab", sab, 50, 500)
}

func TestHistoryBackgroundFetchUsesTheDocumentedFullWindowRequests(t *testing.T) {
	e := newEnv(t)
	tv, _ := histSource(t, e, "tv", "sonarr", 0, 300, -1)
	sab, _ := histSource(t, e, "sab", "sabnzbd", 2, 300, -1)

	getHistory(t, e, "")
	histWaitRequests(t, 2, tv, sab)

	tv.mu.Lock()
	sab.mu.Lock()
	defer tv.mu.Unlock()
	defer sab.mu.Unlock()
	reqs := tv.reqs
	if len(reqs) != 2 {
		t.Fatalf("tv requests = %d", len(reqs))
	}
	for k, v := range map[string]string{"page": "1", "pageSize": "500", "sortKey": "date", "sortDirection": "descending", "includeSeries": "true", "includeEpisode": "true"} {
		if got := reqs[1].query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("tv background query %s = %v, want %s", k, got, v)
		}
	}
	sreqs := sab.reqs
	if len(sreqs) != 2 {
		t.Fatalf("sab requests = %d", len(sreqs))
	}
	for k, v := range map[string]string{"mode": "history", "output": "json", "limit": "500"} {
		if got := sreqs[1].query[k]; len(got) != 1 || got[0] != v {
			t.Errorf("sab background query %s = %v, want %s", k, got, v)
		}
	}
}

func TestHistoryRequestThatNeedsMoreWaitsForTheRunningBackgroundFetch(t *testing.T) {
	e := newEnv(t)
	tv, tvEv := histSource(t, e, "tv", "sonarr", 0, 300, -1)
	sab, sabEv := histSource(t, e, "sab", "sabnzbd", 2, 200, -1)
	tv.setDelay(500, 500*time.Millisecond)
	sab.setDelay(500, 500*time.Millisecond)

	getHistory(t, e, "")
	r := getHistory(t, e, "page=3")

	if want := histExpected(3, tvEv, sabEv); !slices.Equal(histKeys(r), want) {
		t.Errorf("page 3 keys = %v, want %v", histKeys(r), want)
	}
	if r.Total != 500 {
		t.Errorf("total = %d, want 500", r.Total)
	}
	time.Sleep(300 * time.Millisecond)
	histWantSizes(t, "tv", tv, 50, 500)
	histWantSizes(t, "sab", sab, 50, 500)
}

func TestHistoryConcurrentCallsShareOneBackgroundFetchPerSource(t *testing.T) {
	e := newEnv(t)
	tv, tvEv := histSource(t, e, "tv", "sonarr", 0, 400, -1)
	sab, sabEv := histSource(t, e, "sab", "sabnzbd", 2, 400, -1)
	tv.setDelay(500, 800*time.Millisecond)
	sab.setDelay(500, 800*time.Millisecond)

	getHistory(t, e, "")

	targets := []string{"page=2", "page=3", "page=4", "page=5", "page=6", "type=grabbed", "type=completed&page=2"}
	recs := make([]*httptest.ResponseRecorder, len(targets))
	var wg sync.WaitGroup
	for i, q := range targets {
		wg.Go(func() { recs[i] = histServe(e, "/api/activity/history?"+q) })
	}
	wg.Wait()

	for i, rec := range recs {
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: status %d (%s)", targets[i], rec.Code, rec.Body.String())
		}
	}
	var p4 historyReply
	if err := json.Unmarshal(recs[2].Body.Bytes(), &p4); err != nil {
		t.Fatal(err)
	}
	if want := histExpected(4, tvEv, sabEv); !slices.Equal(histKeys(p4), want) {
		t.Errorf("page 4 keys = %v, want %v", histKeys(p4), want)
	}
	time.Sleep(300 * time.Millisecond)
	histWantSizes(t, "tv", tv, 50, 500)
	histWantSizes(t, "sab", sab, 50, 500)
}

func TestHistoryPageOneIsNotHeldUpByTheRunningBackgroundFetch(t *testing.T) {
	e := newEnv(t)
	tv, _ := histSource(t, e, "tv", "sonarr", 0, 300, -1)
	tv.setDelay(500, 2*time.Second)

	first := getHistory(t, e, "")
	histWaitRequests(t, 2, tv)
	start := time.Now()
	again := getHistory(t, e, "")

	if elapsed := time.Since(start); elapsed > time.Second {
		t.Errorf("page 1 took %v while the background fetch ran, want it served at once", elapsed)
	}
	if !slices.Equal(histKeys(again), histKeys(first)) {
		t.Errorf("answer changed: %v vs %v", histKeys(again), histKeys(first))
	}
	histWantSizes(t, "tv", tv, 50, 500)
}

func TestHistoryAsksAgainAfterTheLifetimeExpired(t *testing.T) {
	api.SetHistoryTTL(t, 200*time.Millisecond)
	e, fakes, _, _, _ := histSmallSetup(t)

	first := getHistory(t, e, "")
	if first.Total != 35 {
		t.Fatalf("total = %d, want 35", first.Total)
	}
	time.Sleep(500 * time.Millisecond)
	newer, _ := histArrRecs("sonarr", 0, 25)
	fakes["tv"].replace(newer, 25)

	second := getHistory(t, e, "")

	histWantCounts(t, 2, fakes)
	if second.Total != 40 {
		t.Errorf("total after expiry = %d, want 40", second.Total)
	}
}

func TestHistoryKeepsTheResultForOneMinuteByDefault(t *testing.T) {
	e, fakes, _, _, _ := histSmallSetup(t)

	getHistory(t, e, "")
	time.Sleep(300 * time.Millisecond)
	getHistory(t, e, "")

	histWantCounts(t, 1, fakes)
}

func TestHistoryDoesNotStoreErrorsAndAsksTheFailedSourceAgain(t *testing.T) {
	e, fakes, tvEv, mvEv, sabEv := histSmallSetup(t)
	fakes["tv"].setStatus(http.StatusInternalServerError)

	r1 := getHistory(t, e, "")
	if _, bad := historyErrorFor(r1, "tv"); !bad || len(r1.Errors) != 1 {
		t.Fatalf("errors = %+v, want only tv", r1.Errors)
	}
	r2 := getHistory(t, e, "")
	if _, bad := historyErrorFor(r2, "tv"); !bad {
		t.Errorf("second call has no tv error: %+v", r2.Errors)
	}
	tvAsked := fakes["tv"].requests()
	if tvAsked < 2 {
		t.Errorf("tv was asked %d times for two failed calls, want it asked again", tvAsked)
	}

	fakes["tv"].setStatus(0)
	r3 := getHistory(t, e, "")

	if len(r3.Errors) != 0 {
		t.Errorf("errors = %+v, want none", r3.Errors)
	}
	if want := histExpected(1, tvEv, mvEv, sabEv); !slices.Equal(histKeys(r3), want) {
		t.Errorf("keys = %v, want %v", histKeys(r3), want)
	}
	if fakes["tv"].requests() <= tvAsked {
		t.Errorf("tv was not asked after it recovered")
	}
	if fakes["movies"].requests() != 1 || fakes["sab"].requests() != 1 {
		t.Errorf("healthy sources were asked again: movies %v, sab %v", fakes["movies"].sizeList(), fakes["sab"].sizeList())
	}
}

func TestHistoryDeliversNothingOldAfterTheUrlOfAnInstanceChanged(t *testing.T) {
	e := newEnv(t)
	oldRecs, _ := histArrRecs("sonarr", 0, 10)
	old := newHistFake(t, e, "tv", "sonarr", oldRecs, 10)
	newRecs, _ := histArrRecs("sonarr", 0, 3)
	fresh := newUpstream(t, jsonHandler(historyArrBody(3, newRecs...)))

	if r := getHistory(t, e, ""); r.Total != 10 {
		t.Fatalf("total = %d, want 10", r.Total)
	}
	if err := e.cfg.Update(config.Instance{ID: "tv", Type: "sonarr", Name: "TV", URL: fresh.URL, APIKey: sonarrKey}); err != nil {
		t.Fatal(err)
	}

	r := getHistory(t, e, "")

	if r.Total != 3 || len(r.Items) != 3 {
		t.Errorf("total/items = %d/%d, want 3/3 from the new URL", r.Total, len(r.Items))
	}
	if len(fresh.reqs) == 0 {
		t.Errorf("the new URL was never asked")
	}
	if old.requests() != 1 {
		t.Errorf("old URL was asked %v, want only the first call", old.sizeList())
	}
}

func TestHistoryFreshBypassesTheCacheAndShowsTheNewState(t *testing.T) {
	e, fakes, _, _, _ := histSmallSetup(t)
	getHistory(t, e, "")

	more, _ := histArrRecs("sonarr", 0, 26)
	fakes["tv"].replace(more, 26)
	moreSab, _ := histSabRecs(2, 9)
	fakes["sab"].replace(moreSab, 9)

	r := getHistory(t, e, "fresh=1")

	histWantCounts(t, 2, fakes)
	if r.Total != 45 {
		t.Errorf("total = %d, want 45 (26 + 10 + 9)", r.Total)
	}
	if again := getHistory(t, e, ""); again.Total != 45 {
		t.Errorf("call after fresh shows total %d, want the new 45", again.Total)
	}
	histWantCounts(t, 2, fakes)

	getHistory(t, e, "instance=tv&fresh=1")
	if fakes["tv"].requests() != 3 || fakes["movies"].requests() != 2 || fakes["sab"].requests() != 2 {
		t.Errorf("counts tv/movies/sab = %d/%d/%d, want 3/2/2", fakes["tv"].requests(), fakes["movies"].requests(), fakes["sab"].requests())
	}
}

func TestHistoryRejectsEveryFreshValueExceptOne(t *testing.T) {
	e, fakes, _, _, _ := histSmallSetup(t)
	for _, v := range []string{"true", "0", "2", "yes", "TRUE", "-1", "01", "1%201"} {
		t.Run(v, func(t *testing.T) {
			rec := e.do(http.MethodGet, "/api/activity/history?fresh="+v, "")
			msg := e.wantError(rec, http.StatusBadRequest)
			if !strings.Contains(msg, "fresh") {
				t.Errorf("message %q does not name the parameter", msg)
			}
		})
	}
	histWantCounts(t, 0, fakes)
	if r := getHistory(t, e, "fresh=1"); r.Total != 35 {
		t.Errorf("fresh=1 total = %d, want 35", r.Total)
	}
}

func TestHistoryHidesSecretsAlsoInAnswersFromTheCache(t *testing.T) {
	e := newEnv(t)
	urlTail := "http://idx.example/api?t=tvsearch&r=NEWZR0123SECRET&apikey=URLKEYSECRET4567"
	secrets := []string{sonarrKey, sabKey, "NEWZR0123SECRET", "URLKEYSECRET4567"}
	rec := fmt.Sprintf(`{"id":1,"eventType":"downloadFailed","date":%q,"sourceTitle":%q,"quality":{"quality":{"name":%q}},"seriesId":5,"series":{"title":%q},"episode":{"seasonNumber":1,"episodeNumber":1},"downloadId":"x","data":{"message":%q}}`,
		historyBase(20, 10, 0), "Rel "+sonarrKey+" "+urlTail, "HDTV-720p "+sonarrKey, "Show "+sonarrKey+" "+urlTail, "Msg "+sonarrKey+" "+urlTail)
	sonarr := newUpstream(t, jsonHandler(historyArrBody(1, rec)))
	slot := fmt.Sprintf(`{"nzo_id":%q,"name":%q,"status":"Failed","completed":%d,"category":%q,"bytes":1048576,"fail_message":%q}`,
		"SABnzbd_nzo_"+sabKey, "Name "+sabKey+" "+urlTail, historyUnix(20, 13, 0), "cat-"+sabKey+"-"+urlTail, "Fail "+sabKey+" "+urlTail)
	sab := newUpstream(t, jsonHandler(historySabBody(1, slot)))
	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)

	for call := 1; call <= 2; call++ {
		raw := e.do(http.MethodGet, "/api/activity/history", "")
		e.want(raw, http.StatusOK)
		body := raw.Body.String()
		for _, s := range secrets {
			if strings.Contains(body, s) {
				t.Errorf("call %d contains the secret %q: %s", call, s, body)
			}
		}
		if !strings.Contains(body, "(hidden)") {
			t.Errorf("call %d has no (hidden): %s", call, body)
		}
	}
	if len(sonarr.reqs) != 1 || len(sab.reqs) != 1 {
		t.Errorf("sonarr/sab were asked %d/%d times, want 1/1 (second call from RAM)", len(sonarr.reqs), len(sab.reqs))
	}
}

func histDirState(t *testing.T, dir string) string {
	t.Helper()
	var sb strings.Builder
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		fmt.Fprintf(&sb, "%s %d %d %v\n", p, info.Size(), info.ModTime().UnixNano(), info.Mode())
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return sb.String()
}

func TestHistoryMakesNoRequestsWithoutAClientCallAndWritesNothing(t *testing.T) {
	api.SetHistoryTTL(t, 100*time.Millisecond)
	e := newEnv(t)
	tv, _ := histSource(t, e, "tv", "sonarr", 0, 300, -1)
	sab, _ := histSource(t, e, "sab", "sabnzbd", 2, 200, -1)
	before := histDirState(t, e.dir)

	getHistory(t, e, "")
	histWaitRequests(t, 2, tv, sab)
	time.Sleep(300 * time.Millisecond)
	tvN, sabN := tv.requests(), sab.requests()

	time.Sleep(time.Second)

	if tv.requests() != tvN || sab.requests() != sabN {
		t.Errorf("apps were asked without a client call: tv %v, sab %v", tv.sizeList(), sab.sizeList())
	}
	if after := histDirState(t, e.dir); after != before {
		t.Errorf("config folder changed:\nbefore:\n%s\nafter:\n%s", before, after)
	}
	if entries, err := os.ReadDir(e.dir); err != nil || len(entries) != 1 {
		t.Errorf("config folder = %v (%v), want only the config file", entries, err)
	}
}

func TestOpenAPIDescribesTheFreshParameterOfTheHistoryOperation(t *testing.T) {
	raw, err := os.ReadFile("openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Paths map[string]map[string]struct {
			Parameters []struct {
				Name        string `json:"name"`
				In          string `json:"in"`
				Description string `json:"description"`
			} `json:"parameters"`
		} `json:"paths"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	op, ok := doc.Paths["/api/activity/history"]["get"]
	if !ok {
		t.Fatal("GET /api/activity/history is missing")
	}
	for _, p := range op.Parameters {
		if p.Name == "fresh" {
			if p.In != "query" || p.Description == "" {
				t.Errorf("fresh = %+v, want a described query parameter", p)
			}
			return
		}
	}
	t.Errorf("GET /api/activity/history has no parameter fresh: %+v", op.Parameters)
}
