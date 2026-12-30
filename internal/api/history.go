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

var historyEvents = []string{"grabbed", "imported", "failed", "deleted", "renamed", "ignored", "completed", "other"}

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
	"downloadIgnored":        "ignored",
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
	EpisodeID int    `json:"episodeId,omitempty"`
	MovieID   int    `json:"movieId,omitempty"`
	HistoryID int    `json:"historyId,omitempty"`
	NzoID     string `json:"nzoId,omitempty"`
	Category  string `json:"category,omitempty"`
	Message   string `json:"message,omitempty"`

	EpisodeTitle string   `json:"episodeTitle,omitempty"`
	Languages    []string `json:"languages,omitempty"`
	Formats      []string `json:"formats,omitempty"`
	Score        int      `json:"score"`
	Client       string   `json:"client,omitempty"`
	Indexer      string   `json:"indexer,omitempty"`
	Group        string   `json:"group,omitempty"`
	AgeMinutes   int      `json:"ageMinutes,omitempty"`
	Published    string   `json:"published,omitempty"`
	DownloadURL  string   `json:"downloadUrl,omitempty"`
	InfoURL      string   `json:"infoUrl,omitempty"`
	Source       string   `json:"source,omitempty"`
	Destination  string   `json:"destination,omitempty"`
	Reason       string   `json:"reason,omitempty"`
	at           time.Time
}

type arrHistory struct {
	TotalRecords int `json:"totalRecords"`
	Records      []struct {
		ID          int       `json:"id"`
		EventType   string    `json:"eventType"`
		Date        time.Time `json:"date"`
		SourceTitle string    `json:"sourceTitle"`
		SeriesID    int       `json:"seriesId"`
		EpisodeID   int       `json:"episodeId"`
		MovieID     int       `json:"movieId"`
		Series      struct {
			Title string `json:"title"`
		} `json:"series"`
		Movie struct {
			Title string `json:"title"`
		} `json:"movie"`
		Episode *struct {
			SeasonNumber  int    `json:"seasonNumber"`
			EpisodeNumber int    `json:"episodeNumber"`
			Title         string `json:"title"`
		} `json:"episode"`
		Quality struct {
			Quality struct {
				Name string `json:"name"`
			} `json:"quality"`
		} `json:"quality"`
		Languages []struct {
			Name string `json:"name"`
		} `json:"languages"`
		CustomFormats []struct {
			Name string `json:"name"`
		} `json:"customFormats"`
		CustomFormatScore int               `json:"customFormatScore"`
		Data              map[string]string `json:"data"`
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
	"sonarr":  "page=1&pageSize=%d&includeSeries=true&includeEpisode=true",
	"radarr":  "page=1&pageSize=%d&includeMovie=true",
	"sabnzbd": "mode=history&output=json&limit=%d",
}

const newestFirst = "&sortKey=date&sortDirection=descending"

var historySorts = map[string]map[string]string{
	"sonarr": {"title": "series.sortTitle", "date": "date"},
	"radarr": {"title": "movieMetadata.sortTitle", "date": "date", "languages": "languages", "quality": "quality"},
}

type historyResult struct {
	in    config.Instance
	items []historyItem
	total int
	asked int
	at    time.Time
	err   string
}

func (h historyResult) complete() bool {
	return len(h.items) < h.asked || h.asked == historyWindow || h.total <= len(h.items)
}

func (h historyResult) count() int {
	if h.complete() {
		return len(h.items)
	}
	return min(h.total, historyWindow)
}

func (h historyResult) truncated() bool {
	if h.complete() {
		return h.total > len(h.items)
	}
	return h.total > historyWindow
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
	fresh := q.Get("fresh")
	if fresh != "" && fresh != "1" {
		respond.Error(w, http.StatusBadRequest, "fresh must be 1 or left out")
		return
	}
	event := q.Get("type")
	if event != "" && !slices.Contains(historyEvents, event) {
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("type %q is unknown, allowed: %s", event, strings.Join(historyEvents, ", ")))
		return
	}
	only := q.Get("instance")
	archive := q.Get("archive")
	if archive != "" && archive != "1" {
		respond.Error(w, http.StatusBadRequest, "archive must be 1 or left out")
		return
	}
	if in, ok := a.cfg.Instance(only); archive == "1" && (!ok || in.Type != "sabnzbd") {
		respond.Error(w, http.StatusBadRequest, "archive=1 needs instance set to a SABnzbd instance")
		return
	}
	extra := ""
	if archive == "1" {
		extra = "&archive=1"
	}
	order := cmp.Or(q.Get("order"), "descending")
	if order != "ascending" && order != "descending" {
		respond.Error(w, http.StatusBadRequest, "order must be ascending or descending")
		return
	}
	if sort := q.Get("sort"); sort != "" {
		in, _ := a.cfg.Instance(only)
		key, ok := historySorts[in.Type][sort]
		if !ok {
			respond.Error(w, http.StatusBadRequest, fmt.Sprintf("sort %q needs instance set to an app that can sort by it: title and date work with Sonarr and Radarr, languages and quality with Radarr", sort))
			return
		}
		extra = "&sortKey=" + key + "&sortDirection=" + order
	}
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
	need := min(page*historyPage, historyWindow)
	if event != "" {
		need = historyWindow
	}
	var wg sync.WaitGroup
	for _, h := range results {
		wg.Go(func() {
			if extra != "" {
				*h = a.fetchHistory(r.Context(), h.in, need, extra)
				return
			}
			*h = a.historyOf(r.Context(), h.in, need, fresh != "")
		})
	}
	wg.Wait()
	for _, h := range results {
		if extra == "" && h.err == "" && !h.complete() {
			a.fillHistory(r.Context(), h.in)
		}
	}

	items := []historyItem{}
	errs := []queueError{}
	truncated := false
	counted := 0
	for _, h := range results {
		if h.err != "" {
			errs = append(errs, queueError{h.in.ID, h.err})
			continue
		}
		truncated = truncated || h.truncated()
		counted += h.count()
		for _, it := range h.items {
			if event == "" || it.Event == event {
				items = append(items, it)
			}
		}
	}
	if q.Get("sort") == "" {
		slices.SortStableFunc(items, func(x, y historyItem) int { return cmp.Compare(y.at.UnixNano(), x.at.UnixNano()) })
	}
	total := len(items)
	if event == "" {
		total = counted
	}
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

func (a *api) historyOf(ctx context.Context, in config.Instance, need int, fresh bool) historyResult {
	for waited := fresh; ; waited = true {
		a.histMu.Lock()
		h, ok := a.hist[in.ID]
		done, filling := a.histFill[in.ID]
		a.histMu.Unlock()
		if !fresh && ok && h.in.URL == in.URL && time.Since(h.at) < historyTTL && (h.asked >= need || h.complete()) {
			h.in = in
			return h
		}
		if waited || !filling {
			break
		}
		select {
		case <-done:
		case <-ctx.Done():
		}
	}
	h := a.fetchHistory(ctx, in, need, "")
	a.keepHistory(h)
	return h
}

func (a *api) fillHistory(ctx context.Context, in config.Instance) {
	a.histMu.Lock()
	defer a.histMu.Unlock()
	if _, busy := a.histFill[in.ID]; busy {
		return
	}
	done := make(chan struct{})
	a.histFill[in.ID] = done
	go func() {
		a.keepHistory(a.fetchHistory(context.WithoutCancel(ctx), in, historyWindow, ""))
		a.histMu.Lock()
		delete(a.histFill, in.ID)
		a.histMu.Unlock()
		close(done)
	}()
}

func (a *api) keepHistory(h historyResult) {
	if h.err != "" {
		return
	}
	a.histMu.Lock()
	defer a.histMu.Unlock()
	if old, ok := a.hist[h.in.ID]; !ok || old.in.URL != h.in.URL || !old.at.After(h.at) {
		a.hist[h.in.ID] = h
	}
}

func (a *api) fetchHistory(ctx context.Context, in config.Instance, n int, extra string) historyResult {
	h := historyResult{in: in, asked: n, at: time.Now()}
	if extra == "" && in.Type != "sabnzbd" {
		extra = newestFirst
	}
	query := fmt.Sprintf(historyQueries[in.Type], n) + extra
	if in.Type == "sabnzbd" {
		var s sabHistory
		if h.err = a.fetchJSON(ctx, in, "api", query, &s, "history", unchanged, historyTimeout); h.err != "" {
			return h
		}
		h.total = s.History.NoOfSlots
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
		return h
	}
	var arr arrHistory
	if h.err = a.fetchJSON(ctx, in, "api/v3/history", query, &arr, "history", unchanged, historyTimeout); h.err != "" {
		return h
	}
	h.total = arr.TotalRecords
	for _, rec := range arr.Records {
		event := arrEvents[rec.EventType]
		if event == "" {
			event = "other"
		}
		at := rec.Date.UTC()
		it := historyItem{
			Key: in.ID + "/" + strconv.Itoa(rec.ID), Instance: in.ID, Type: in.Type, Event: event,
			Title: a.scrub(rec.Series.Title + rec.Movie.Title), Release: a.scrub(rec.SourceTitle), Quality: a.scrub(rec.Quality.Quality.Name),
			Time: at.Format(time.RFC3339), SeriesID: rec.SeriesID, EpisodeID: rec.EpisodeID, MovieID: rec.MovieID, HistoryID: rec.ID,
			Message: a.scrub(rec.Data["message"]), at: at,
			Score: rec.CustomFormatScore, Client: a.scrub(cmp.Or(rec.Data["downloadClientName"], rec.Data["downloadClient"])),
			Indexer: a.scrub(rec.Data["indexer"]), Group: a.scrub(rec.Data["releaseGroup"]), AgeMinutes: ageMinutes(rec.Data),
			Published: a.scrub(rec.Data["publishedDate"]), DownloadURL: a.scrub(rec.Data["downloadUrl"]), InfoURL: a.scrub(rec.Data["nzbInfoUrl"]),
			Source: a.scrub(rec.Data["droppedPath"]), Destination: a.scrub(rec.Data["importedPath"]), Reason: a.scrub(rec.Data["reason"]),
		}
		for _, l := range rec.Languages {
			it.Languages = appendNew(it.Languages, a.scrub(l.Name))
		}
		for _, c := range rec.CustomFormats {
			it.Formats = appendNew(it.Formats, a.scrub(c.Name))
		}
		if it.Title == "" {
			it.Title = it.Release
		}
		if rec.Episode != nil {
			it.Episode = fmt.Sprintf("%dx%02d", rec.Episode.SeasonNumber, rec.Episode.EpisodeNumber)
			it.EpisodeTitle = a.scrub(rec.Episode.Title)
		}
		h.items = append(h.items, it)
	}
	return h
}

func ageMinutes(data map[string]string) int {
	for _, f := range []struct {
		key   string
		scale float64
	}{{"ageMinutes", 1}, {"ageHours", 60}, {"age", 1440}} {
		if n, err := strconv.ParseFloat(data[f.key], 64); err == nil && n > 0 {
			return int(n*f.scale + 0.5)
		}
	}
	return 0
}
