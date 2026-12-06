package proxy_test

import (
	"net/http"
	"testing"
)

func TestProwlarrSearchHidesUrlSecretsForEveryCaller(t *testing.T) {
	const info = "https://indexer.example/details/abc?apikey=INFOKEY987654321&page=1"
	for _, p := range []string{"api/v1/search?query=show", "API/V1/Search?query=show"} {
		for _, via := range []string{viaSession, viaFull} {
			t.Run(p+" "+via, func(t *testing.T) {
				list := []any{releaseItem("http://idx.example/get?id=5&apikey=SECRETKEY1234567890", info), releaseItem("plain-guid-1", "https://indexer.example/details/plain")}
				u := serving(t, "application/json", encode(t, list, false))
				s := newStack(t, instance("x", "prowlarr", u.URL, prowlarrKey))
				rec := s.call(via, http.MethodGet, "/api/i/x/"+p, "")
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d: %s", rec.Code, rec.Body.String())
				}
				wantNoSecrets(t, rec.Body.String())
				want := []any{hiddenRelease("http://idx.example/get?id=5&apikey=(hidden)", "https://indexer.example/details/abc?apikey=(hidden)&page=1"), hiddenRelease("plain-guid-1", "https://indexer.example/details/plain")}
				sameJSON(t, rec.Body.String(), encode(t, want, false))
			})
		}
	}
}

func TestProwlarrGrabWithHiddenGuidReachesTheAppWithTheOriginalGuid(t *testing.T) {
	for _, via := range []string{viaSession, viaFull} {
		t.Run(via, func(t *testing.T) {
			u := grabUpstream(t)
			s := newStack(t, instance("x", "prowlarr", u.URL, prowlarrKey))
			shown := shownGuids(t, s.call(via, http.MethodGet, "/api/i/x/api/v1/search?query=show", ""))
			if shown[0] != grabGuidHidden || shown[1] != "plain-guid-1" {
				t.Fatalf("guids shown = %q, want %q and the plain one", shown, grabGuidHidden)
			}
			rec := s.call(via, http.MethodPost, "/api/i/x/api/v1/search", `{"guid":"`+shown[0]+`","indexerId":1}`, withHeader("Content-Type", "application/json"))
			if rec.Code != http.StatusOK {
				t.Fatalf("grab status = %d: %s", rec.Code, rec.Body.String())
			}
			if got := postedGuid(t, u); got != grabGuid {
				t.Errorf("upstream got guid %q, want the original %q", got, grabGuid)
			}
			wantNoSecrets(t, rec.Body.String())
		})
	}
}
