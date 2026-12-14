package main

import (
	"encoding/xml"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type feed struct {
	Items []struct {
		Title   string `xml:"title"`
		GUID    string `xml:"guid"`
		Link    string `xml:"link"`
		PubDate string `xml:"pubDate"`
		Encl    struct {
			URL    string `xml:"url,attr"`
			Length string `xml:"length,attr"`
		} `xml:"enclosure"`
		Attrs []struct {
			Name  string `xml:"name,attr"`
			Value string `xml:"value,attr"`
		} `xml:"http://www.newznab.com/DTD/2010/feeds/attributes/ attr"`
	} `xml:"channel>item"`
}

func get(t *testing.T, query string) (int, http.Header, string) {
	t.Helper()
	rec := httptest.NewRecorder()
	handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "http://newznab:8000/api?"+query, nil))
	b, _ := io.ReadAll(rec.Body)
	return rec.Code, rec.Header(), string(b)
}

func search(t *testing.T, query string) feed {
	t.Helper()
	code, _, body := get(t, query+"&apikey="+apiKey)
	var f feed
	if err := xml.Unmarshal([]byte(body), &f); code != http.StatusOK || err != nil {
		t.Fatalf("%s answered %d %v %s", query, code, err, body)
	}
	return f
}

func TestWrongOrMissingKeyGetsNewznabError100(t *testing.T) {
	for _, q := range []string{"t=caps", "t=search", "t=search&apikey=wrong", "t=get&id=1&apikey=wrong"} {
		code, _, body := get(t, q)
		var e struct {
			XMLName xml.Name
			Code    string `xml:"code,attr"`
		}
		if err := xml.Unmarshal([]byte(body), &e); err != nil || e.XMLName.Local != "error" || e.Code != "100" || code != http.StatusOK {
			t.Errorf("%s answered %d %s, want newznab error 100", q, code, body)
		}
	}
}

func TestCapsListsSearchModesAndCategories(t *testing.T) {
	code, _, body := get(t, "t=caps&apikey="+apiKey)
	var c struct {
		XMLName   xml.Name `xml:"caps"`
		Searching struct {
			Search struct {
				Available string `xml:"available,attr"`
			} `xml:"search"`
			TV struct {
				Available string `xml:"available,attr"`
			} `xml:"tv-search"`
			Movie struct {
				Available string `xml:"available,attr"`
			} `xml:"movie-search"`
		} `xml:"searching"`
		Categories []struct {
			ID string `xml:"id,attr"`
		} `xml:"categories>category"`
	}
	if err := xml.Unmarshal([]byte(body), &c); err != nil || code != http.StatusOK {
		t.Fatalf("caps answered %d %v %s", code, err, body)
	}
	if c.Searching.Search.Available != "yes" || c.Searching.TV.Available != "yes" || c.Searching.Movie.Available != "yes" {
		t.Errorf("caps searching = %+v, want all available", c.Searching)
	}
	ids := map[string]bool{}
	for _, cat := range c.Categories {
		ids[cat.ID] = true
	}
	if !ids["2000"] || !ids["5000"] {
		t.Errorf("caps categories = %v, want 2000 and 5000", ids)
	}
}

func TestSearchWithoutQueryReturnsAllReleasesWithDetails(t *testing.T) {
	f := search(t, "t=search")
	if len(f.Items) < 4 {
		t.Fatalf("got %d releases, want at least 4", len(f.Items))
	}
	for _, it := range f.Items {
		attrs := map[string]string{}
		for _, a := range it.Attrs {
			attrs[a.Name] = a.Value
		}
		if it.Title == "" || it.GUID == "" || it.PubDate == "" || attrs["size"] == "" || attrs["category"] == "" || it.Encl.Length != attrs["size"] {
			t.Errorf("release %+v lacks title, guid, pubDate, size or category", it)
		}
		if !strings.HasPrefix(it.Encl.URL, "http://newznab:8000/api?") || !strings.Contains(it.Encl.URL, "t=get") {
			t.Errorf("enclosure %q should point back to this host with t=get", it.Encl.URL)
		}
	}
}

func TestQueryAndSearchTypeFilterTheReleases(t *testing.T) {
	all := len(search(t, "t=search").Items)
	tv := search(t, "t=tvsearch&q=arrhub+test+show")
	movies := search(t, "t=movie")
	if len(tv.Items) == 0 || len(movies.Items) == 0 || len(tv.Items)+len(movies.Items) != all {
		t.Fatalf("tvsearch %d and movie %d should split the %d releases", len(tv.Items), len(movies.Items), all)
	}
	for _, it := range tv.Items {
		if !strings.Contains(it.Title, "Show") {
			t.Errorf("tvsearch returned %s", it.Title)
		}
	}
	if n := len(search(t, "t=search&q=nothing+matches+this").Items); n != 0 {
		t.Errorf("a query without match returned %d releases", n)
	}
	if n := len(search(t, "t=search&q=Movie.2001").Items); n == 0 {
		t.Errorf("a dotted query found nothing")
	}
}

func TestGetReturnsTheNZBOfAKnownRelease(t *testing.T) {
	f := search(t, "t=search")
	code, h, body := get(t, strings.SplitN(f.Items[0].Encl.URL, "?", 2)[1])
	if code != http.StatusOK || h.Get("Content-Type") != "application/x-nzb" || !strings.Contains(h.Get("Content-Disposition"), f.Items[0].Title+".nzb") {
		t.Fatalf("get answered %d %v", code, h)
	}
	var n struct {
		XMLName xml.Name `xml:"nzb"`
		Files   []struct {
			Segments []string `xml:"segments>segment"`
		} `xml:"file"`
	}
	if err := xml.Unmarshal([]byte(body), &n); err != nil || len(n.Files) == 0 || len(n.Files[0].Segments) == 0 {
		t.Errorf("get returned no valid nzb: %v %s", err, body)
	}
	if code, _, _ := get(t, "t=get&id=unknown&apikey="+apiKey); code != http.StatusNotFound {
		t.Errorf("unknown id answered %d, want 404", code)
	}
}
