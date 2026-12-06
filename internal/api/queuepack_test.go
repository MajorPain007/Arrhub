package api_test

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

func epRecord(id, season, episode int, title, downloadID string) string {
	return fmt.Sprintf(`{"id":%d,"seriesId":7,"episodeId":%d,"series":{"title":"Pack Show"},"episode":{"seasonNumber":%d,"episodeNumber":%d,"title":%q},`+
		`"title":"Pack.Show.1080p-GRP","quality":{"quality":{"name":"Bluray-1080p"}},"size":4000,"sizeleft":1000,"timeleft":"01:00:00",`+
		`"status":"downloading","trackedDownloadState":"downloading","statusMessages":[],"errorMessage":"","downloadId":%q,"protocol":"usenet","downloadClient":"SABnzbd"}`,
		id, id, season, episode, title, downloadID)
}

func arrQueue(records ...string) string {
	return fmt.Sprintf(`{"page":1,"pageSize":1000,"totalRecords":%d,"records":[%s]}`, len(records), strings.Join(records, ","))
}

func TestQueuePackListsTheNewestEpisodeFirst(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(arrQueue(epRecord(1, 1, 99, "W", "pack"), epRecord(2, 1, 100, "X", "pack"), epRecord(3, 2, 1, "Y", "pack"), epRecord(4, 1, 9, "Z", "pack"))))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	p := itemFor(t, getQueue(t, e), "tv", "Pack Show")
	if want := []string{"S02E01", "S01E100", "S01E99", "S01E09"}; !slices.Equal(p.Episodes, want) {
		t.Errorf("episodes = %v, want %v", p.Episodes, want)
	}
	if want := []string{"Y", "X", "W", "Z"}; !slices.Equal(p.EpTitles, want) {
		t.Errorf("episode titles = %v, want %v", p.EpTitles, want)
	}
}

func sabSlots(slots ...string) string {
	return `{"queue":{"paused":false,"kbpersec":"0","speedlimit":"100","speedlimit_abs":"","slots":[` + strings.Join(slots, ",") + `]}}`
}

func TestQueuePackWithSabSlotIsOneRowWithTheSabNumbers(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(arrQueue(epRecord(1, 1, 1, "A", "SABnzbd_nzo_pack"), epRecord(2, 1, 2, "B", "sabnzbd_NZO_pack"))))
	sab := newUpstream(t, jsonHandler(sabSlots(`{"nzo_id":"SABnzbd_nzo_pack","filename":"Pack.Show.S01","cat":"tv","mb":"100.0","mbleft":"25.0","timeleft":"0:00:10","status":"Downloading","priority":"Normal"}`)))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
	r := getQueue(t, e)
	if len(r.Items) != 1 {
		t.Fatalf("items = %+v, want one row for the pack", r.Items)
	}
	p := r.Items[0]
	ids := slices.Clone(p.QueueIDs)
	slices.Sort(ids)
	if p.Sab == nil || p.Sab.NzoID != "SABnzbd_nzo_pack" || !slices.Equal(ids, []int{1, 2}) || len(p.Episodes) != 2 {
		t.Errorf("pack row = %+v", p)
	}
	if p.Size != 100<<20 || p.Left != 25<<20 || p.Progress != 75 || p.TimeLeft != 10 {
		t.Errorf("size/left/progress/timeLeft = %d/%d/%v/%d, want the SAB numbers", p.Size, p.Left, p.Progress, p.TimeLeft)
	}
}

func TestQueueSameDownloadInTwoInstancesShowsTheSabSlotInBoth(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(arrQueue(epRecord(1, 1, 1, "A", "SABnzbd_nzo_x"))))
	anime := newUpstream(t, jsonHandler(arrQueue(epRecord(5, 1, 1, "A", "SABnzbd_nzo_x"))))
	sab := newUpstream(t, jsonHandler(sabSlots(`{"nzo_id":"SABnzbd_nzo_x","filename":"Pack.Show.S01E01","cat":"tv","mb":"10.0","mbleft":"5.0","timeleft":"0:00:05","status":"Downloading","priority":"Normal"}`)))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	addInstance(t, e, "anime", "sonarr", "Anime", anime.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
	r := getQueue(t, e)
	if len(r.Items) != 2 {
		t.Fatalf("items = %+v, want one row per instance and no SAB-only row", r.Items)
	}
	for _, it := range r.Items {
		if it.Type != "sonarr" || it.Sab == nil || it.Sab.NzoID != "SABnzbd_nzo_x" || it.Size != 10<<20 {
			t.Errorf("row of %s = %+v, want the SAB slot attached", it.Instance, it)
		}
	}
}

func TestQueueSabSlotWithoutSizesKeepsTheArrNumbers(t *testing.T) {
	e := newEnv(t)
	tv := newUpstream(t, jsonHandler(arrQueue(epRecord(1, 1, 1, "A", "SABnzbd_nzo_y"))))
	sab := newUpstream(t, jsonHandler(sabSlots(`{"nzo_id":"SABnzbd_nzo_y","filename":"Pack.Show.S01E01","cat":"tv","timeleft":"0:00:00","status":"Grabbing","priority":"Normal"}`)))
	addInstance(t, e, "tv", "sonarr", "TV", tv.URL, sonarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
	p := itemFor(t, getQueue(t, e), "tv", "Pack Show")
	if p.Sab == nil || p.Sab.Status != "Grabbing" {
		t.Errorf("sab = %+v, want the slot attached", p.Sab)
	}
	if p.Size != 4000 || p.Left != 1000 || p.Progress != 75 || p.TimeLeft != 3600 {
		t.Errorf("size/left/progress/timeLeft = %d/%d/%v/%d, want the Arr numbers 4000/1000/75/3600", p.Size, p.Left, p.Progress, p.TimeLeft)
	}
}
