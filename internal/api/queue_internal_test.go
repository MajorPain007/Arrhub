package api

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestPercentOfEmptySizeIsZero(t *testing.T) {
	for _, c := range []struct{ size, left, want float64 }{{0, 0, 0}, {0, 5, 0}, {-1, 0, 0}, {200, 50, 75}, {3, 2, 33.3}} {
		if got := percent(c.size, c.left); got != c.want {
			t.Errorf("percent(%v, %v) = %v, want %v", c.size, c.left, got, c.want)
		}
	}
}

func TestSecondsReadsArrAndSabTimes(t *testing.T) {
	for in, want := range map[string]int64{
		"00:10:00":         600,
		"0:01:30":          90,
		"1.02:03:04":       93784,
		"1:02:03:04":       93784,
		"00:00:01.5000000": 1,
		"":                 0,
		"10:00":            0,
		"1:2:3:4:5":        0,
		"x:00:00":          0,
	} {
		if got := seconds(in); got != want {
			t.Errorf("seconds(%q) = %d, want %d", in, got, want)
		}
	}
}

func mergedItems(t *testing.T, arrJSON, sabJSON string) []*queueItem {
	t.Helper()
	arr := &fetched{in: config.Instance{ID: "sonarr", Type: "sonarr"}}
	sab := &fetched{in: config.Instance{ID: "sab", Type: "sabnzbd"}}
	if err := json.Unmarshal([]byte(arrJSON), &arr.arr); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(sabJSON), &sab.sab); err != nil {
		t.Fatal(err)
	}
	out := merge([]*fetched{arr, sab}).(struct {
		Items       []*queueItem `json:"items"`
		Downloaders []downloader `json:"downloaders"`
		Errors      []queueError `json:"errors"`
	})
	return out.Items
}

const staleArr = `{"records":[{"id":7,"title":"Show.S01E01","series":{"title":"Show"},"size":1000,"sizeleft":900,"timeleft":"00:30:00","status":"downloading","downloadId":"%s"}]}`

const liveSab = `{"queue":{"slots":[{"nzo_id":"SABnzd_AbC","mb":"2","mbleft":"1","timeleft":"0:01:00","status":"Downloading"}]}}`

func assertSabNumbers(t *testing.T, it *queueItem) {
	t.Helper()
	if it.Size != 2*1024*1024 || it.Left != 1024*1024 || it.Progress != 50 || it.TimeLeft != 60 {
		t.Errorf("size/left/progress/timeLeft = %d/%d/%v/%d, want SAB values %d/%d/50/60", it.Size, it.Left, it.Progress, it.TimeLeft, 2*1024*1024, 1024*1024)
	}
	if it.Sab == nil || it.Title != "Show" || it.Release != "Show.S01E01" || len(it.QueueIDs) != 1 || it.QueueIDs[0] != 7 {
		t.Errorf("row lost its other fields: %+v", it)
	}
}

func TestMergeTakesSizeLeftProgressAndTimeLeftFromTheSabSlot(t *testing.T) {
	items := mergedItems(t, sprintfArr("SABnzd_AbC"), liveSab)
	if len(items) != 1 {
		t.Fatalf("got %d rows, want 1", len(items))
	}
	assertSabNumbers(t, items[0])
}

func TestMergeMatchesTheSabSlotIgnoringIDCase(t *testing.T) {
	items := mergedItems(t, sprintfArr("sabnzd_abc"), liveSab)
	if len(items) != 1 {
		t.Fatalf("got %d rows, want 1", len(items))
	}
	assertSabNumbers(t, items[0])
}

func TestMergeKeepsArrNumbersWhenNoSabSlotMatches(t *testing.T) {
	items := mergedItems(t, sprintfArr("other"), liveSab)
	var arrRow *queueItem
	for _, it := range items {
		if it.Sab == nil {
			arrRow = it
		}
	}
	if arrRow == nil {
		t.Fatal("arr row missing")
	}
	if arrRow.Size != 1000 || arrRow.Left != 900 || arrRow.Progress != 10 || arrRow.TimeLeft != 1800 {
		t.Errorf("size/left/progress/timeLeft = %d/%d/%v/%d, want arr values 1000/900/10/1800", arrRow.Size, arrRow.Left, arrRow.Progress, arrRow.TimeLeft)
	}
}

func sprintfArr(id string) string {
	return strings.Replace(staleArr, "%s", id, 1)
}

func TestMergeGivesAnArrRowOnlyTheFirstSabSlotOfTwoSabInstances(t *testing.T) {
	arr := &fetched{in: config.Instance{ID: "sonarr", Type: "sonarr"}}
	first := &fetched{in: config.Instance{ID: "sab1", Type: "sabnzbd"}}
	second := &fetched{in: config.Instance{ID: "sab2", Type: "sabnzbd"}}
	for _, c := range []struct {
		into any
		body string
	}{
		{&arr.arr, sprintfArr("SABnzd_same")},
		{&first.sab, `{"queue":{"slots":[{"nzo_id":"SABnzd_same","filename":"one","mb":"2","mbleft":"1","status":"Downloading"}]}}`},
		{&second.sab, `{"queue":{"slots":[{"nzo_id":"SABnzd_same","filename":"two","mb":"8","mbleft":"2","status":"Queued"}]}}`},
	} {
		if err := json.Unmarshal([]byte(c.body), c.into); err != nil {
			t.Fatal(err)
		}
	}
	items := merge([]*fetched{arr, first, second}).(struct {
		Items       []*queueItem `json:"items"`
		Downloaders []downloader `json:"downloaders"`
		Errors      []queueError `json:"errors"`
	}).Items
	if len(items) != 2 {
		t.Fatalf("got %d rows, want the arr row and one SAB row", len(items))
	}
	if s := items[0].Sab; s == nil || s.Instance != "sab1" || items[0].Size != 2*1024*1024 {
		t.Errorf("arr row = %+v with sab %+v, want the first slot of sab1", items[0], s)
	}
	if s := items[1].Sab; items[1].Type != "sabnzbd" || s == nil || s.Instance != "sab2" || items[1].Title != "two" {
		t.Errorf("second row = %+v, want its own row for sab2", items[1])
	}
}
