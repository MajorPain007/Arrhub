package auth_test

import (
	"net/http"
	"testing"
)

func TestProxyMediaCoverProxyPassesAsImage(t *testing.T) {
	img := hdr("Sec-Fetch-Site", "same-origin", "Sec-Fetch-Dest", "image")
	own := "http://" + host + "/#/app/sonarr/library/add"
	runGuardCases(t, []guardCase{
		{"sonarr proxy cover", http.MethodGet, "/api/i/sonarr/MediaCoverProxy/abc123/poster.jpg", img, http.StatusOK},
		{"radarr proxy cover", http.MethodGet, "/api/i/radarr/MediaCoverProxy/0f_a-9/p.1.jpg", img, http.StatusOK},
		{"sonarr proxy cover HEAD", http.MethodHead, "/api/i/sonarr/MediaCoverProxy/abc123/poster.jpg", img, http.StatusOK},
		{"radarr proxy cover HEAD", http.MethodHead, "/api/i/radarr/MediaCoverProxy/abc123/poster.jpg", img, http.StatusOK},
		{"proxy cover with query", http.MethodGet, "/api/i/sonarr/MediaCoverProxy/abc123/poster.jpg?x=1", img, http.StatusOK},
		{"proxy cover with own referer", http.MethodGet, "/api/i/radarr/MediaCoverProxy/abc123/poster.jpg", hdr("Referer", own), http.StatusOK},
		{"proxy cover HEAD with own referer", http.MethodHead, "/api/i/sonarr/MediaCoverProxy/abc123/poster.jpg", hdr("Referer", own), http.StatusOK},
		{"plain cover still passes", http.MethodGet, "/api/i/sonarr/MediaCover/1/poster.jpg", img, http.StatusOK},
		{"plain cover on radarr still passes", http.MethodGet, "/api/i/radarr/MediaCover/5/poster-500.jpg", img, http.StatusOK},
	})
}

func TestProxyMediaCoverProxyExemptionIsNarrow(t *testing.T) {
	img := hdr("Sec-Fetch-Site", "same-origin", "Sec-Fetch-Dest", "image")
	with := func(k, v string) map[string]string {
		m := hdr()
		for kk, vv := range img {
			m[kk] = vv
		}
		m[k] = v
		return m
	}
	const good = "/api/i/sonarr/MediaCoverProxy/abc123/poster.jpg"
	cases := []guardCase{
		{"sab", http.MethodGet, "/api/i/sab/MediaCoverProxy/abc123/poster.jpg", img, http.StatusForbidden},
		{"prowlarr", http.MethodGet, "/api/i/prowlarr/MediaCoverProxy/abc123/poster.jpg", img, http.StatusForbidden},
		{"seerr", http.MethodGet, "/api/i/seerr/MediaCoverProxy/abc123/poster.jpg", img, http.StatusForbidden},
		{"POST", http.MethodPost, good, img, http.StatusForbidden},
		{"PUT", http.MethodPut, good, img, http.StatusForbidden},
		{"DELETE", http.MethodDelete, good, img, http.StatusForbidden},
		{"OPTIONS", http.MethodOptions, good, img, http.StatusForbidden},
		{"cross-site", http.MethodGet, good, with("Sec-Fetch-Site", "cross-site"), http.StatusForbidden},
		{"same-site", http.MethodGet, good, with("Sec-Fetch-Site", "same-site"), http.StatusForbidden},
		{"dest document", http.MethodGet, good, with("Sec-Fetch-Dest", "document"), http.StatusForbidden},
		{"dest empty", http.MethodGet, good, with("Sec-Fetch-Dest", "empty"), http.StatusForbidden},
		{"no dest", http.MethodGet, good, hdr("Sec-Fetch-Site", "same-origin"), http.StatusForbidden},
		{"no fetch metadata", http.MethodGet, good, hdr(), http.StatusForbidden},
		{"foreign referer", http.MethodGet, good, hdr("Referer", "http://evil.example/"), http.StatusForbidden},
		{"MediaCoverProxyX", http.MethodGet, "/api/i/sonarr/MediaCoverProxyX/abc/p.jpg", img, http.StatusForbidden},
		{"without subpath", http.MethodGet, "/api/i/sonarr/MediaCoverProxy", img, http.StatusForbidden},
		{"slash only", http.MethodGet, "/api/i/sonarr/MediaCoverProxy/", img, http.StatusForbidden},
		{"space", http.MethodGet, "/api/i/sonarr/MediaCoverProxy/abc/a%20b.jpg", img, http.StatusForbidden},
		{"backslash", http.MethodGet, "/api/i/sonarr/MediaCoverProxy/abc/a%5Cb.jpg", img, http.StatusForbidden},
		{"dot dot out of proxy", http.MethodGet, "/api/i/sonarr/MediaCoverProxy/../api/v3/series", img, http.StatusForbidden},
		{"encoded dot dot", http.MethodGet, "/api/i/sonarr/MediaCoverProxy/%2e%2e/api/v3/series", img, http.StatusForbidden},
		{"not at the start", http.MethodGet, "/api/i/sonarr/api/v3/x/MediaCoverProxy/abc/p.jpg", img, http.StatusForbidden},
		{"series as image", http.MethodGet, "/api/i/sonarr/api/v3/series", img, http.StatusForbidden},
	}
	runGuardCases(t, cases)
}
