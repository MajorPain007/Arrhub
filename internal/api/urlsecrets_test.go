package api_test

import (
	"net/http"
	"strings"
	"testing"
)

var activitySecrets = []string{"SECRETRKEY0123456789", "zzzSecretKeyNotHex", "MSGSECRET0123", "MSGKEYSECRET9876", "abcdefabcdefabcdefabcdefabcdef12"}

func wantNoActivitySecrets(t *testing.T, body string) {
	t.Helper()
	for _, s := range activitySecrets {
		if strings.Contains(body, s) {
			t.Errorf("answer still contains the secret %q: %s", s, body)
		}
	}
}

func activityHandler(history, queue string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		body := ""
		switch {
		case strings.HasSuffix(r.URL.Path, "/history") || r.URL.Query().Get("mode") == "history":
			body = history
		default:
			body = queue
		}
		_, _ = w.Write([]byte(body))
	}
}

func TestActivityHistoryHidesUrlSecrets(t *testing.T) {
	e := newEnv(t)
	sonarr := newUpstream(t, activityHandler(historyArrBody(1, `{"id":101,"eventType":"downloadFailed","date":"`+historyBase(20, 10, 0)+`","sourceTitle":"Show.S01E02.1080p-GRP","seriesId":5,"series":{"title":"Show"},"episode":{"seasonNumber":1,"episodeNumber":2},"downloadId":"x","data":{"message":"Failed to fetch http://idx.example/api?t=tvsearch&r=MSGSECRET0123&apikey=MSGKEYSECRET9876&q=Show after 3 tries"}}`), `{"records":[]}`))
	sab := newUpstream(t, activityHandler(historySabBody(1,
		historySabSlot("SABnzbd_nzo_1", "http://probe-web/nothing.nzb?i=7&r=SECRETRKEY0123456789&apikey=abcdefabcdefabcdefabcdefabcdef12", "Failed", historyUnix(20, 13, 0), "")), `{"queue":{"slots":[]}}`))
	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)

	rec := e.do(http.MethodGet, "/api/activity/history", "")
	e.want(rec, http.StatusOK)
	wantNoActivitySecrets(t, rec.Body.String())

	r := getHistory(t, e, "")
	for _, it := range r.Items {
		switch it.Instance {
		case "sab":
			if want := "http://probe-web/nothing.nzb?i=7&r=(hidden)&apikey=(hidden)"; it.Title != want {
				t.Errorf("sab title = %q, want %q", it.Title, want)
			}
		case "tv":
			if want := "Failed to fetch http://idx.example/api?t=tvsearch&r=(hidden)&apikey=(hidden)&q=Show after 3 tries"; it.Message != want {
				t.Errorf("sonarr message = %q, want %q", it.Message, want)
			}
		}
	}
	if len(r.Items) != 2 {
		t.Errorf("%d items, want 2: %v", len(r.Items), historyTitles(r.Items))
	}
}

func TestActivityQueueHidesUrlSecrets(t *testing.T) {
	e := newEnv(t)
	sonarr := newUpstream(t, activityHandler(`{"records":[]}`, `{"records":[]}`))
	sab := newUpstream(t, activityHandler(`{"history":{"slots":[]}}`, `{"queue":{"slots":[{"nzo_id":"SABnzbd_nzo_1","filename":"Trying to fetch NZB from http://probe-web/nothing.nzb?i=7&r=SECRETRKEY0123456789&apikey=zzzSecretKeyNotHex","cat":"tv","mb":"0","mbleft":"0","percentage":"0","timeleft":"0:00:00","status":"Grabbing","priority":"Normal"}]}}`))
	addInstance(t, e, "tv", "sonarr", "TV", sonarr.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)

	rec := e.do(http.MethodGet, "/api/activity/queue", "")
	e.want(rec, http.StatusOK)
	wantNoActivitySecrets(t, rec.Body.String())

	r := getQueue(t, e)
	want := "Trying to fetch NZB from http://probe-web/nothing.nzb?i=7&r=(hidden)&apikey=(hidden)"
	if len(r.Items) != 1 || r.Items[0].Title != want {
		t.Errorf("items = %+v, want one item titled %q", r.Items, want)
	}
}
