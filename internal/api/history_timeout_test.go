package api_test

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/api"
)

func delayedHandler(delay time.Duration, body string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		time.Sleep(delay)
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, body)
	}
}

func historyErrorFor(r historyReply, instance string) (string, bool) {
	for _, er := range r.Errors {
		if er.Instance == instance {
			return er.Error, true
		}
	}
	return "", false
}

func TestHistoryTimeoutIsLongerThanTheGeneralFetch(t *testing.T) {
	if got := api.HistoryTimeout(); got < 10*time.Second {
		t.Errorf("historyTimeout = %v, want at least 10s", got)
	}
}

func TestHistoryTimeoutKeepsSlowAnswersAndReportsLateOnes(t *testing.T) {
	api.SetHistoryTimeout(t, 300*time.Millisecond)
	e := newEnv(t)
	fast := newUpstream(t, delayedHandler(100*time.Millisecond, historyArrBody(1, historySonarrRec(1, "grabbed", historyBase(20, 10, 0), "Show.S01E01", 1))))
	late := newUpstream(t, delayedHandler(800*time.Millisecond, historyArrBody(1, historySonarrRec(2, "grabbed", historyBase(20, 11, 0), "Anime.S01E01", 1))))
	movies := newUpstream(t, jsonHandler(historyArrBody(1, historyRadarrRec(3, "grabbed", historyBase(20, 9, 0), "Film"))))
	sab := newUpstream(t, jsonHandler(historySabBody(1, historySabSlot("n1", "Show.S01E01", "Completed", historyUnix(20, 12, 0), ""))))
	addInstance(t, e, "tv", "sonarr", "TV", fast.URL, sonarrKey)
	addInstance(t, e, "anime", "sonarr", "Anime", late.URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", movies.URL, radarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)

	r := getHistory(t, e, "")

	if _, bad := historyErrorFor(r, "tv"); bad {
		t.Errorf("tv answered after 100ms and must not be an error: %+v", r.Errors)
	}
	if msg, ok := historyErrorFor(r, "anime"); !ok || !strings.HasPrefix(msg, "Anime") {
		t.Errorf("anime answered after 800ms and must be reported: %+v", r.Errors)
	}
	if len(r.Errors) != 1 {
		t.Errorf("errors = %+v, want only anime", r.Errors)
	}
	got := map[string]bool{}
	for _, it := range r.Items {
		got[it.Instance] = true
	}
	for _, want := range []string{"tv", "movies", "sab"} {
		if !got[want] {
			t.Errorf("no item from %s in %v", want, historyTitles(r.Items))
		}
	}
	if got["anime"] {
		t.Errorf("late source must not deliver items: %v", historyTitles(r.Items))
	}
}

func TestHistoryWaitsLongerThanFourSecondsByDefault(t *testing.T) {
	if testing.Short() {
		t.Skip("takes about 5 seconds")
	}
	e := newEnv(t)
	slow := newUpstream(t, delayedHandler(4500*time.Millisecond, historyArrBody(1, historySonarrRec(7, "grabbed", historyBase(20, 10, 0), "Show.S01E01", 1))))
	addInstance(t, e, "tv", "sonarr", "TV", slow.URL, sonarrKey)

	r := getHistory(t, e, "")

	if len(r.Errors) != 0 {
		t.Fatalf("errors = %+v, want none for a source answering after 4.5s", r.Errors)
	}
	if len(r.Items) != 1 || r.Items[0].HistoryID != 7 {
		t.Errorf("items = %v", historyTitles(r.Items))
	}
}

func TestHistoryHidesStoredKeysAndUrlSecretsInAllTextFields(t *testing.T) {
	e := newEnv(t)
	urlTail := "http://idx.example/api?t=tvsearch&r=NEWZR0123SECRET&apikey=URLKEYSECRET4567"
	secrets := []string{sonarrKey, sabKey, "NEWZR0123SECRET", "URLKEYSECRET4567"}

	rec := fmt.Sprintf(`{"id":1,"eventType":"downloadFailed","date":%q,"sourceTitle":%q,"quality":{"quality":{"name":%q}},"seriesId":5,"series":{"title":%q},"episode":{"seasonNumber":1,"episodeNumber":1},"downloadId":"x","data":{"message":%q}}`,
		historyBase(20, 10, 0),
		"Rel "+sonarrKey+" "+urlTail,
		"HDTV-720p "+sonarrKey,
		"Show "+sonarrKey+" "+urlTail,
		"Msg "+sonarrKey+" "+urlTail)
	sonarr := newUpstream(t, jsonHandler(historyArrBody(1, rec)))

	slot := fmt.Sprintf(`{"nzo_id":%q,"name":%q,"status":"Failed","completed":%d,"category":%q,"bytes":1048576,"fail_message":%q}`,
		"SABnzbd_nzo_"+sabKey,
		"Name "+sabKey+" "+urlTail,
		historyUnix(20, 13, 0),
		"cat-"+sabKey+"-"+urlTail,
		"Fail "+sabKey+" "+urlTail)
	sab := newUpstream(t, jsonHandler(historySabBody(1, slot)))

	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)

	raw := e.do(http.MethodGet, "/api/activity/history", "")
	e.want(raw, http.StatusOK)
	body := raw.Body.String()
	for _, s := range secrets {
		if strings.Contains(body, s) {
			t.Errorf("answer contains the secret %q: %s", s, body)
		}
	}
	if !strings.Contains(body, "(hidden)") {
		t.Errorf("answer has no (hidden): %s", body)
	}

	r := getHistory(t, e, "")
	if len(r.Items) != 2 {
		t.Fatalf("items = %v", historyTitles(r.Items))
	}
	for _, it := range r.Items {
		fields := []string{it.Key, it.Title, it.Release, it.Quality, it.Message, it.Category, it.NzoID}
		for _, f := range fields {
			for _, s := range secrets {
				if strings.Contains(f, s) {
					t.Errorf("%s field %q contains %q", it.Instance, f, s)
				}
			}
		}
		if it.Instance == "tv" {
			for name, f := range map[string]string{"title": it.Title, "release": it.Release, "quality": it.Quality, "message": it.Message} {
				if !strings.Contains(f, "(hidden)") {
					t.Errorf("tv %s = %q, want (hidden)", name, f)
				}
			}
		} else {
			for name, f := range map[string]string{"key": it.Key, "nzoId": it.NzoID, "title": it.Title, "message": it.Message, "category": it.Category} {
				if !strings.Contains(f, "(hidden)") {
					t.Errorf("sab %s = %q, want (hidden)", name, f)
				}
			}
		}
	}
}
