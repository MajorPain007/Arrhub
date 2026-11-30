package api

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	historyWindow = 500
	historyPage   = 50
)

var historyEvents = []string{"grabbed", "imported", "failed", "deleted", "renamed", "completed", "other"}

var arrEvents = map[string]string{
	"grabbed":                "grabbed",
	"downloadFolderImported": "imported",
	"seriesFolderImported":   "imported",
	"movieFolderImported":    "imported",
	"downloadFailed":         "failed",
	"episodeFileDeleted":     "deleted",
	"movieFileDeleted":       "deleted",
	"episodeFileRenamed":     "renamed",
	"movieFileRenamed":       "renamed",
}

type historyItem struct {
	Key       string `json:"key"`
	Instance  string `json:"instance"`
	Type      string `json:"type"`
	Event     string `json:"event"`
	Title     string `json:"title"`
	Release   string `json:"release,omitempty"`
	Episode   string `json:"episode,omitempty"`
	Quality   string `json:"quality,omitempty"`
	Time      string `json:"time"`
	SeriesID  int    `json:"seriesId,omitempty"`
	MovieID   int    `json:"movieId,omitempty"`
	HistoryID int    `json:"historyId,omitempty"`
	NzoID     string `json:"nzoId,omitempty"`
	Category  string `json:"category,omitempty"`
	Message   string `json:"message,omitempty"`
	at        time.Time
}

type arrHistory struct {
	TotalRecords int `json:"totalRecords"`
	Records      []struct {
		ID          int       `json:"id"`
		EventType   string    `json:"eventType"`
		Date        time.Time `json:"date"`
		SourceTitle string    `json:"sourceTitle"`
		SeriesID    int       `json:"seriesId"`
		MovieID     int       `json:"movieId"`
		Series      struct {
			Title string `json:"title"`
		} `json:"series"`
		Movie struct {
			Title string `json:"title"`
		} `json:"movie"`
		Episode *struct {
			SeasonNumber  int `json:"seasonNumber"`
			EpisodeNumber int `json:"episodeNumber"`
		} `json:"episode"`
		Quality struct {
			Quality struct {
				Name string `json:"name"`
			} `json:"quality"`
		} `json:"quality"`
		Data struct {
			Message string `json:"message"`
		} `json:"data"`
	} `json:"records"`
}

type sabHistory struct {
	History struct {
		NoOfSlots int `json:"noofslots"`
		Slots     []struct {
			NzoID       string `json:"nzo_id"`
			Name        string `json:"name"`
			Status      string `json:"status"`
			Completed   int64  `json:"completed"`
			Category    string `json:"category"`
			FailMessage string `json:"fail_message"`
		} `json:"slots"`
	} `json:"history"`
}

var historyQueries = map[string]string{
	"sonarr":  "page=1&pageSize=" + strconv.Itoa(historyWindow) + "&sortKey=date&sortDirection=descending&includeSeries=true&includeEpisode=true",
	"radarr":  "page=1&pageSize=" + strconv.Itoa(historyWindow) + "&sortKey=date&sortDirection=descending&includeMovie=true",
	"sabnzbd": "mode=history&output=json&limit=" + strconv.Itoa(historyWindow),
}

type historyResult struct {
	in        config.Instance
	items     []historyItem
	truncated bool
	err       string
}

func (a *api) history(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page := 1
	if v := q.Get("page"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > historyWindow {
			respond.Error(w, http.StatusBadRequest, fmt.Sprintf("page must be a whole number from 1 to %d", historyWindow))
			return
		}
		page = n
	}
	event := q.Get("type")
	if event != "" && !slices.Contains(historyEvents, event) {
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("type %q is unknown, allowed: %s", event, strings.Join(historyEvents, ", ")))
		return
	}
	only := q.Get("instance")
	var results []*historyResult
	for _, in := range a.cfg.Instances() {
		if _, ok := historyQueries[in.Type]; ok && (only == "" || only == in.ID) {
			results = append(results, &historyResult{in: in})
		}
	}
	if only != "" && len(results) == 0 {
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("instance %q is unknown or has no history", only))
		return
	}
	var wg sync.WaitGroup
	for _, h := range results {
		wg.Go(func() { a.fetchHistory(r.Context(), h) })
	}
	wg.Wait()

	items := []historyItem{}
	errs := []queueError{}
	truncated := false
	for _, h := range results {
		if h.err != "" {
			errs = append(errs, queueError{h.in.ID, h.err})
			continue
		}
		truncated = truncated || h.truncated
		for _, it := range h.items {
			if event == "" || it.Event == event {
				items = append(items, it)
			}
		}
	}
	slices.SortStableFunc(items, func(x, y historyItem) int { return cmp.Compare(y.at.UnixNano(), x.at.UnixNano()) })
	total := len(items)
	from := min((page-1)*historyPage, total)
	items = items[from:min(from+historyPage, total)]
	respond.JSON(w, http.StatusOK, struct {
		Items     []historyItem `json:"items"`
		Page      int           `json:"page"`
		PageSize  int           `json:"pageSize"`
		Total     int           `json:"total"`
		Truncated bool          `json:"truncated"`
		Errors    []queueError  `json:"errors"`
	}{items, page, historyPage, total, truncated, errs})
}

func unchanged(b []byte) []byte { return b }

func (a *api) scrub(s string) string { return string(a.proxy.Scrub([]byte(s))) }

func (a *api) fetchHistory(ctx context.Context, h *historyResult) {
	in := h.in
	if in.Type == "sabnzbd" {
		var s sabHistory
		if h.err = a.fetchJSON(ctx, in, "api", historyQueries[in.Type], &s, "history", unchanged, historyTimeout); h.err != "" {
			return
		}
		h.truncated = s.History.NoOfSlots > len(s.History.Slots)
		for _, s := range s.History.Slots {
			event := "other"
			switch s.Status {
			case "Completed":
				event = "completed"
			case "Failed":
				event = "failed"
			}
			at := time.Unix(s.Completed, 0).UTC()
			h.items = append(h.items, historyItem{
				Key: in.ID + "/" + a.scrub(s.NzoID), Instance: in.ID, Type: in.Type, Event: event, Title: a.scrub(s.Name),
				Time: at.Format(time.RFC3339), NzoID: a.scrub(s.NzoID), Category: a.scrub(s.Category), Message: a.scrub(s.FailMessage), at: at,
			})
		}
		return
	}
	var arr arrHistory
	if h.err = a.fetchJSON(ctx, in, "api/v3/history", historyQueries[in.Type], &arr, "history", unchanged, historyTimeout); h.err != "" {
		return
	}
	h.truncated = arr.TotalRecords > len(arr.Records)
	for _, rec := range arr.Records {
		event := arrEvents[rec.EventType]
		if event == "" {
			event = "other"
		}
		at := rec.Date.UTC()
		it := historyItem{
			Key: in.ID + "/" + strconv.Itoa(rec.ID), Instance: in.ID, Type: in.Type, Event: event,
			Title: a.scrub(rec.Series.Title + rec.Movie.Title), Release: a.scrub(rec.SourceTitle), Quality: a.scrub(rec.Quality.Quality.Name),
			Time: at.Format(time.RFC3339), SeriesID: rec.SeriesID, MovieID: rec.MovieID, HistoryID: rec.ID,
			Message: a.scrub(rec.Data.Message), at: at,
		}
		if it.Title == "" {
			it.Title = it.Release
		}
		if rec.Episode != nil {
			it.Episode = fmt.Sprintf("S%02dE%02d", rec.Episode.SeasonNumber, rec.Episode.EpisodeNumber)
		}
		h.items = append(h.items, it)
	}
}
