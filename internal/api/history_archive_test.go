package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"testing"
)

type archiveFake struct {
	mu      sync.Mutex
	queries []string
}

func (f *archiveFake) handle(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	f.queries = append(f.queries, r.URL.Query().Get("archive"))
	f.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	slot := "live"
	if r.URL.Query().Get("archive") == "1" {
		slot = "old"
	}
	_, _ = fmt.Fprint(w, historySabBody(1, historySabSlot(slot, "Job "+slot, "Completed", histBase.Unix(), "")))
}

func (f *archiveFake) asked() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.queries...)
}

func archiveSetup(t *testing.T) (*env, *archiveFake) {
	t.Helper()
	e := newEnv(t)
	f := &archiveFake{}
	addInstance(t, e, "sab", "sabnzbd", "SAB", newUpstream(t, f.handle).URL, sabKey)
	newHistFake(t, e, "tv", "sonarr", nil, 0)
	return e, f
}

func TestHistoryArchiveAsksSabForTheArchiveEveryTime(t *testing.T) {
	e, f := archiveSetup(t)
	for range 2 {
		rec := histServe(e, "/api/activity/history?instance=sab&archive=1")
		if rec.Code != http.StatusOK {
			t.Fatalf("status %d: %s", rec.Code, rec.Body)
		}
		var r historyReply
		if err := json.Unmarshal(rec.Body.Bytes(), &r); err != nil {
			t.Fatal(err)
		}
		if keys := histKeys(r); len(keys) != 1 || keys[0] != "sab/old" {
			t.Fatalf("archive items = %v, want sab/old", keys)
		}
	}
	if got := f.asked(); len(got) != 2 || got[0] != "1" || got[1] != "1" {
		t.Errorf("archive parameter sent = %q, want 1 on both calls", got)
	}
}

func TestHistoryWithoutArchiveDoesNotAskForTheArchive(t *testing.T) {
	e, f := archiveSetup(t)
	rec := histServe(e, "/api/activity/history?instance=sab")
	var r historyReply
	_ = json.Unmarshal(rec.Body.Bytes(), &r)
	if keys := histKeys(r); len(keys) != 1 || keys[0] != "sab/live" {
		t.Fatalf("history items = %v, want sab/live", keys)
	}
	if got := f.asked(); len(got) == 0 || got[0] != "" {
		t.Errorf("archive parameter sent = %q, want none", got)
	}
}

func TestHistoryArchiveNeedsOneSabInstance(t *testing.T) {
	e, _ := archiveSetup(t)
	for _, target := range []string{
		"/api/activity/history?archive=1",
		"/api/activity/history?instance=tv&archive=1",
		"/api/activity/history?instance=sab&archive=yes",
	} {
		if rec := histServe(e, target); rec.Code != http.StatusBadRequest {
			t.Errorf("%s: status %d, want 400", target, rec.Code)
		}
	}
}
