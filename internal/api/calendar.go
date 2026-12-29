package api

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"sync"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	calendarDay     = "2006-01-02"
	calendarMaxDays = 100
)

type calendarItem struct {
	Key           string   `json:"key"`
	Instance      string   `json:"instance"`
	Type          string   `json:"type"`
	Kind          string   `json:"kind"`
	Title         string   `json:"title"`
	Episode       string   `json:"episode,omitempty"`
	EpisodeTitle  string   `json:"episodeTitle,omitempty"`
	Date          string   `json:"date"`
	Status        string   `json:"status"`
	SeriesID      int      `json:"seriesId,omitempty"`
	MovieID       int      `json:"movieId,omitempty"`
	Runtime       int      `json:"runtime,omitempty"`
	Finale        string   `json:"finale,omitempty"`
	Special       bool     `json:"special,omitempty"`
	CutoffUnmet   bool     `json:"cutoffUnmet,omitempty"`
	Premiere      bool     `json:"premiere,omitempty"`
	Monitored     bool     `json:"monitored"`
	Genres        []string `json:"genres,omitempty"`
	Certification string   `json:"certification,omitempty"`
	ID            int      `json:"id"`
	at            time.Time
}

type sonarrCalendar []struct {
	ID            int       `json:"id"`
	SeriesID      int       `json:"seriesId"`
	SeasonNumber  int       `json:"seasonNumber"`
	EpisodeNumber int       `json:"episodeNumber"`
	Title         string    `json:"title"`
	AirDateUTC    time.Time `json:"airDateUtc"`
	HasFile       bool      `json:"hasFile"`
	Monitored     bool      `json:"monitored"`
	Runtime       int       `json:"runtime"`
	FinaleType    string    `json:"finaleType"`
	EpisodeFile   *struct {
		CutoffNotMet bool `json:"qualityCutoffNotMet"`
	} `json:"episodeFile"`
	Series struct {
		Title   string `json:"title"`
		Runtime int    `json:"runtime"`
	} `json:"series"`
}

type radarrCalendar []struct {
	ID              int        `json:"id"`
	Title           string     `json:"title"`
	InCinemas       *time.Time `json:"inCinemas"`
	DigitalRelease  *time.Time `json:"digitalRelease"`
	PhysicalRelease *time.Time `json:"physicalRelease"`
	HasFile         bool       `json:"hasFile"`
	Monitored       bool       `json:"monitored"`
	Genres          []string   `json:"genres"`
	Certification   string     `json:"certification"`
	MovieFile       *struct {
		CutoffNotMet bool `json:"qualityCutoffNotMet"`
	} `json:"movieFile"`
}

type calendarResult struct {
	in    config.Instance
	items []calendarItem
	err   string
}

func (a *api) calendar(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	from, errFrom := parseDay(q, "start")
	to, errTo := parseDay(q, "end")
	switch {
	case errFrom != "":
		respond.Error(w, http.StatusBadRequest, errFrom)
		return
	case errTo != "":
		respond.Error(w, http.StatusBadRequest, errTo)
		return
	case to.Before(from):
		respond.Error(w, http.StatusBadRequest, "end must not be before start")
		return
	case to.Sub(from) > calendarMaxDays*24*time.Hour:
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("the range must not be longer than %d days", calendarMaxDays))
		return
	}
	to = to.Add(24*time.Hour - time.Second)

	only := q.Get("instance")
	var results []*calendarResult
	for _, in := range a.cfg.Instances() {
		isArr := in.Type == "sonarr" || in.Type == "radarr"
		switch {
		case only != "" && in.ID == only && !isArr:
			respond.Error(w, http.StatusBadRequest, "the calendar exists for Sonarr and Radarr instances only")
			return
		case only != "" && in.ID == only, only == "" && isArr && !in.HideCalendar:
			results = append(results, &calendarResult{in: in})
		}
	}
	if only != "" && len(results) == 0 {
		respond.Error(w, http.StatusNotFound, fmt.Sprintf("instance %q not found", only))
		return
	}
	var wg sync.WaitGroup
	for _, c := range results {
		wg.Go(func() { a.fetchCalendar(r.Context(), c, from, to) })
	}
	wg.Wait()

	items := []calendarItem{}
	errs := []queueError{}
	for _, c := range results {
		if c.err != "" {
			errs = append(errs, queueError{c.in.ID, c.err})
			continue
		}
		items = append(items, c.items...)
	}
	slices.SortFunc(items, func(x, y calendarItem) int {
		return cmp.Or(cmp.Compare(x.at.UnixNano(), y.at.UnixNano()), cmp.Compare(x.Title, y.Title), cmp.Compare(x.Key, y.Key))
	})
	respond.JSON(w, http.StatusOK, struct {
		Items  []calendarItem `json:"items"`
		Errors []queueError   `json:"errors"`
	}{items, errs})
}

func parseDay(q url.Values, name string) (time.Time, string) {
	v := q[name]
	if len(v) != 1 {
		return time.Time{}, fmt.Sprintf("%s is required once, as YYYY-MM-DD", name)
	}
	d, err := time.Parse(calendarDay, v[0])
	if err != nil {
		return time.Time{}, fmt.Sprintf("%s must be a date like 2026-11-20", name)
	}
	return d, ""
}

func calendarStatus(hasFile, monitored bool, at time.Time) string {
	switch {
	case hasFile:
		return "downloaded"
	case !monitored:
		return "unmonitored"
	case at.After(time.Now()):
		return "upcoming"
	}
	return "missing"
}

func (a *api) fetchCalendar(ctx context.Context, c *calendarResult, from, to time.Time) {
	in := c.in
	query := "start=" + from.Format(time.RFC3339) + "&end=" + to.Format(time.RFC3339) + "&unmonitored=true"
	if in.Type == "sonarr" {
		var eps sonarrCalendar
		if c.err = a.getJSON(ctx, in, "api/v3/calendar", query+"&includeSeries=true&includeEpisodeFile=true", &eps, "calendar"); c.err != "" {
			return
		}
		for _, e := range eps {
			at := e.AirDateUTC.UTC()
			c.items = append(c.items, calendarItem{
				Key: in.ID + "/" + strconv.Itoa(e.ID), Instance: in.ID, Type: in.Type, Kind: "episode", Title: e.Series.Title,
				Episode: fmt.Sprintf("%dx%02d", e.SeasonNumber, e.EpisodeNumber), EpisodeTitle: e.Title,
				Date: at.Format(time.RFC3339), Status: calendarStatus(e.HasFile, e.Monitored, at), SeriesID: e.SeriesID, ID: e.ID, at: at,
				Runtime: cmp.Or(e.Series.Runtime, e.Runtime), Finale: e.FinaleType, Special: e.SeasonNumber == 0, CutoffUnmet: e.EpisodeFile != nil && e.EpisodeFile.CutoffNotMet,
				Premiere: e.EpisodeNumber == 1 && e.SeasonNumber > 0, Monitored: e.Monitored,
			})
		}
		return
	}
	var movies radarrCalendar
	if c.err = a.getJSON(ctx, in, "api/v3/calendar", query, &movies, "calendar"); c.err != "" {
		return
	}
	for _, m := range movies {
		for kind, when := range map[string]*time.Time{"cinema": m.InCinemas, "digital": m.DigitalRelease, "physical": m.PhysicalRelease} {
			if when == nil || when.Before(from) || when.After(to) {
				continue
			}
			at := when.UTC()
			status := calendarStatus(m.HasFile, m.Monitored, at)
			if kind == "cinema" && status == "missing" && m.DigitalRelease != nil && m.DigitalRelease.After(time.Now()) {
				status = "upcoming"
			}
			c.items = append(c.items, calendarItem{
				Key: in.ID + "/" + strconv.Itoa(m.ID) + "/" + kind, Instance: in.ID, Type: in.Type, Kind: kind, Title: m.Title,
				Date: at.Format(time.RFC3339), Status: status, MovieID: m.ID, ID: m.ID, at: at, CutoffUnmet: m.MovieFile != nil && m.MovieFile.CutoffNotMet,
				Monitored: m.Monitored, Genres: m.Genres, Certification: m.Certification,
			})
		}
	}
}
