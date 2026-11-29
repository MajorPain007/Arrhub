package api_test

import (
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestWidgetNextAppointmentWorksInATimeZoneEastOfUTC(t *testing.T) {
	previous := time.Local
	time.Local = time.FixedZone("CET", 3600)
	t.Cleanup(func() { time.Local = previous })

	calendar := calendarArray(calendarEpisode(1, 5, 1, 2, "Ep Two", "Zeta", wgStamp(72*time.Hour), false, true))
	routes := ovRoutes(map[string]string{
		"/api/v3/system/status": `{"version":"4.0.1"}`,
		"/api/v3/health":        `[]`,
		"/api/v3/queue/status":  `{"totalCount":0}`,
		"/api/v3/rootfolder":    `[]`,
		"/api/v3/series":        ovSonarrSeries,

		"/api/v3/wanted/missing": `{"totalRecords":0}`,
		"/api/v3/calendar":       calendar,
	})
	up := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.RawQuery, "+") {
			http.Error(w, "the value is not valid", http.StatusBadRequest)
			return
		}
		routes(w, r)
	})
	e := newEnv(t)
	addInstance(t, e, "tv", "sonarr", "TV", up.URL, sonarrKey)
	if got := wgGet(t, e); got.NextTitle != "Zeta S01E02" {
		t.Errorf("nextTitle = %q, want %q", got.NextTitle, "Zeta S01E02")
	}
}
