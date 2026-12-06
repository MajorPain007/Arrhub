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
