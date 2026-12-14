package main

import (
	"encoding/xml"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const apiKey = "99999999999999999999999999999999"

type release struct {
	id, title, category, subcat string
	size                        int64
	published                   time.Time
}

var releases = []release{
	{"1", "Arrhub.Test.Show.S01E01.720p.HDTV.x264-TEST", "5000", "5040", 1288490189, time.Date(2026, 12, 1, 20, 15, 0, 0, time.UTC)},
	{"2", "Arrhub.Test.Show.S01E02.1080p.WEB.h264-TEST", "5000", "5040", 2684354560, time.Date(2026, 12, 8, 21, 0, 0, 0, time.UTC)},
	{"3", "Arrhub.Test.Movie.2001.1080p.BluRay.x264-TEST", "2000", "2040", 9126805504, time.Date(2026, 11, 20, 12, 30, 0, 0, time.UTC)},
	{"4", "Arrhub.Test.Movie.2001.2160p.WEB-DL.DDP5.1.H.265-TEST", "2000", "2045", 17179869184, time.Date(2026, 12, 12, 6, 45, 0, 0, time.UTC)},
}

const caps = `<?xml version="1.0" encoding="UTF-8"?>
<caps>
<server title="arrhub test indexer"/>
<limits max="100" default="100"/>
<searching>
<search available="yes" supportedParams="q"/>
<tv-search available="yes" supportedParams="q,season,ep"/>
<movie-search available="yes" supportedParams="q"/>
</searching>
<categories>
<category id="2000" name="Movies"><subcat id="2040" name="HD"/><subcat id="2045" name="UHD"/></category>
<category id="5000" name="TV"><subcat id="5040" name="HD"/></category>
</categories>
</caps>
`

func main() {
	log.Fatal((&http.Server{Addr: ":8000", Handler: handler(), ReadHeaderTimeout: 10 * time.Second}).ListenAndServe())
}

func handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api", api)
	return mux
}

func api(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	log.Printf("%s t=%q q=%q", r.RemoteAddr, q.Get("t"), q.Get("q"))
	w.Header().Set("Content-Type", "application/xml")
	if q.Get("apikey") != apiKey {
		_, _ = fmt.Fprint(w, `<error code="100" description="Incorrect user credentials"/>`)
		return
	}
	switch q.Get("t") {
	case "caps":
		_, _ = fmt.Fprint(w, caps)
	case "search", "tvsearch", "movie":
		results(w, r)
	case "get":
		nzb(w, q.Get("id"))
	default:
		_, _ = fmt.Fprint(w, `<error code="202" description="No such function"/>`)
	}
}

func results(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	words := strings.Fields(strings.ToLower(q.Get("q")))
	_, _ = fmt.Fprint(w, `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:newznab="http://www.newznab.com/DTD/2010/feeds/attributes/">
<channel><title>arrhub test indexer</title>
`)
	for _, rel := range releases {
		if (q.Get("t") == "tvsearch" && rel.category != "5000") || (q.Get("t") == "movie" && rel.category != "2000") || !matches(rel.title, words) {
			continue
		}
		link := "http://" + r.Host + "/api?t=get&id=" + rel.id + "&apikey=" + apiKey
		_, _ = fmt.Fprintf(w, `<item><title>%s</title><guid isPermaLink="false">arrhub-test-%s</guid><link>%s</link><pubDate>%s</pubDate><category>%s</category><enclosure url="%s" length="%d" type="application/x-nzb"/><newznab:attr name="category" value="%s"/><newznab:attr name="category" value="%s"/><newznab:attr name="size" value="%d"/></item>
`, rel.title, rel.id, escape(link), rel.published.Format(time.RFC1123Z), rel.subcat, escape(link), rel.size, rel.category, rel.subcat, rel.size)
	}
	_, _ = fmt.Fprint(w, "</channel></rss>\n")
}

func matches(title string, words []string) bool {
	title = strings.ToLower(title)
	for _, word := range words {
		if !strings.Contains(title, word) {
			return false
		}
	}
	return true
}

func escape(s string) string {
	var b strings.Builder
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}

func nzb(w http.ResponseWriter, id string) {
	for _, rel := range releases {
		if rel.id != id {
			continue
		}
		w.Header().Set("Content-Type", "application/x-nzb")
		w.Header().Set("Content-Disposition", `attachment; filename="`+url.PathEscape(rel.title)+`.nzb"`)
		_, _ = fmt.Fprintf(w, `<?xml version="1.0" encoding="UTF-8"?>
<nzb xmlns="http://www.newzbin.com/DTD/2003/nzb">
<file poster="arrhub@example.com" date="%d" subject="&quot;%s.mkv&quot; yEnc (1/1)">
<groups><group>alt.binaries.test</group></groups>
<segments><segment bytes="768000" number="1">arrhub-test-%s@example.com</segment></segments>
</file>
</nzb>
`, rel.published.Unix(), rel.title, rel.id)
		return
	}
	w.WriteHeader(http.StatusNotFound)
	_, _ = fmt.Fprint(w, `<error code="300" description="No such item"/>`)
}
