package api_test

import (
	"testing"
	"time"
)

func TestHistorySourceWithExactlyTheWindowIsNotTruncatedAfterAPartialAnswer(t *testing.T) {
	e := newEnv(t)
	tv, _ := histSource(t, e, "tv", "sonarr", 0, 500, -1)
	if r := getHistory(t, e, ""); r.Total != 500 || r.Truncated {
		t.Errorf("total/truncated = %d/%v, want 500/false", r.Total, r.Truncated)
	}
	histWaitRequests(t, 2, tv)
}

func TestHistorySourceWithExactlyOnePageNeedsNoBackgroundFetch(t *testing.T) {
	e := newEnv(t)
	tv, _ := histSource(t, e, "tv", "sonarr", 0, 50, -1)
	if r := getHistory(t, e, ""); r.Total != 50 || r.Truncated {
		t.Errorf("total/truncated = %d/%v, want 50/false", r.Total, r.Truncated)
	}
	time.Sleep(300 * time.Millisecond)
	histWantSizes(t, "exactly 50", tv, 50)
}
