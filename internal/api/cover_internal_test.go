package api

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestCoverVersionTakesOnlyAPlainLastWriteOrHash(t *testing.T) {
	images := func(url string) []coverImage {
		return []coverImage{{"fanart", "/MediaCover/1/fanart.jpg?lastWrite=5"}, {"poster", url}}
	}
	for url, want := range map[string]string{
		"/MediaCover/4/poster.jpg?lastWrite=638":    "lastWrite=638",
		"/sonarr/MediaCover/4/poster.jpg?h=9af0":    "h=9af0",
		"/MediaCover/4/poster.jpg":                  "",
		"/MediaCover/4/poster.jpg?lastWrite=":       "",
		"/MediaCover/4/poster.jpg?lastWrite=1&x=2":  "",
		"/MediaCover/4/poster.jpg?h=XYZ":            "",
		"/MediaCover/4/poster.jpg?h=ab?lastWrite=1": "",
		"/MediaCover/4/poster.jpg#x?lastWrite=1":    "",
		"/MediaCover/4/poster.jpg?lastWrite=1\n":    "",
	} {
		if got := coverVersion(images(url), "poster"); got != want {
			t.Errorf("coverVersion(%q) = %q, want %q", url, got, want)
		}
	}
	if got := coverVersion(images(""), "fanart"); got != "lastWrite=5" {
		t.Errorf("fanart = %q, want lastWrite=5", got)
	}
	if got := coverVersion(nil, "poster"); got != "" {
		t.Errorf("no images = %q", got)
	}
}

func TestQueueRowsCarryThePosterVersionOfSeriesAndMovie(t *testing.T) {
	items := mergedItems(t, `{"records":[{"id":7,"seriesId":4,"series":{"title":"Show","images":[{"coverType":"poster","url":"/MediaCover/4/poster.jpg?lastWrite=638"}]},"downloadId":"a"},{"id":8,"seriesId":5,"series":{"title":"Other"},"downloadId":"b"}]}`, `{"queue":{"slots":[]}}`)
	if len(items) != 2 || items[0].PosterVersion != "lastWrite=638" || items[1].PosterVersion != "" {
		t.Fatalf("poster versions = %+v", items)
	}
	movie := mergedItems(t, `{"records":[{"id":9,"movieId":2,"movie":{"title":"Film","images":[{"coverType":"poster","url":"/MediaCover/2/poster.jpg?h=ab12"}]},"downloadId":"c"}]}`, `{"queue":{"slots":[]}}`)
	if len(movie) != 1 || movie[0].PosterVersion != "h=ab12" {
		t.Fatalf("movie poster version = %+v", movie)
	}
	b, err := json.Marshal(movie[0])
	if err != nil || !strings.Contains(string(b), `"posterVersion":"h=ab12"`) {
		t.Errorf("posterVersion is not in the JSON of the row: %s", b)
	}
}
