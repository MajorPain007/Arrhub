package api

import (
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/MajorPain007/arrhub/internal/respond"
)

const widgetWindow = 30 * 24 * time.Hour

type widgetReply struct {
	DownloadsActive  int    `json:"downloadsActive"`
	DownloadsTotal   int    `json:"downloadsTotal"`
	DownloadSpeed    int64  `json:"downloadSpeed"`
	DownloadTimeLeft int64  `json:"downloadTimeLeft"`
	Series           int    `json:"series"`
	Episodes         int    `json:"episodes"`
	EpisodesMissing  int    `json:"episodesMissing"`
	Movies           int    `json:"movies"`
	MoviesMissing    int    `json:"moviesMissing"`
	HealthWarnings   int    `json:"healthWarnings"`
	HealthErrors     int    `json:"healthErrors"`
	InstancesOnline  int    `json:"instancesOnline"`
	InstancesTotal   int    `json:"instancesTotal"`
	NextTitle        string `json:"nextTitle"`
	NextDate         string `json:"nextDate"`
}

func (a *api) widget(w http.ResponseWriter, r *http.Request) {
	var instances []ovInstance
	var totals ovTotals
	var next *calendarItem
	var wg sync.WaitGroup
	wg.Go(func() { instances, totals, _ = a.gather(r.Context()) })
	wg.Go(func() { next = a.nextAppointment(r) })
	wg.Wait()

	out := widgetReply{Series: totals.Series, Episodes: totals.Episodes, Movies: totals.Movies}
	for _, in := range instances {
		if in.HideDashboard {
			continue
		}
		out.InstancesTotal++
		if in.Reachable {
			out.InstancesOnline++
		}
		for _, h := range in.Health {
			switch h.Type {
			case "warning":
				out.HealthWarnings++
			case "error":
				out.HealthErrors++
			}
		}
		switch in.Type {
		case "sonarr":
			out.EpisodesMissing += in.Missing
		case "radarr":
			out.MoviesMissing += in.Missing
		case "sabnzbd":
			out.DownloadsActive += in.Downloading
			out.DownloadsTotal += in.Queue
			out.DownloadSpeed += in.Speed
			out.DownloadTimeLeft = max(out.DownloadTimeLeft, in.TimeLeft)
		}
	}
	if next != nil {
		out.NextTitle, out.NextDate = next.Title, next.Date
		if next.Episode != "" {
			out.NextTitle += " " + next.Episode
		}
	}
	respond.JSON(w, http.StatusOK, out)
}

func (a *api) nextAppointment(r *http.Request) *calendarItem {
	now := time.Now().UTC()
	var results []*calendarResult
	for _, in := range a.cfg.Instances() {
		if (in.Type == "sonarr" || in.Type == "radarr") && !in.HideCalendar {
			results = append(results, &calendarResult{in: in})
		}
	}
	var wg sync.WaitGroup
	for _, c := range results {
		wg.Go(func() { a.fetchCalendar(r.Context(), c, now, now.Add(widgetWindow)) })
	}
	wg.Wait()
	var items []calendarItem
	for _, c := range results {
		if c.err == "" {
			items = append(items, c.items...)
		}
	}
	items = slices.DeleteFunc(items, func(i calendarItem) bool {
		return i.Status != "upcoming" || !i.at.After(now) || i.at.After(now.Add(widgetWindow))
	})
	if len(items) == 0 {
		return nil
	}
	first := slices.MinFunc(items, func(x, y calendarItem) int { return x.at.Compare(y.at) })
	return &first
}
