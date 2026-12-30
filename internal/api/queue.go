package api

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	maxQueue  = 32 << 20
	queueSize = "1000"
)

var queueQueries = map[string]string{
	"sonarr":  "pageSize=" + queueSize + "&includeSeries=true&includeEpisode=true&includeUnknownSeriesItems=true",
	"radarr":  "pageSize=" + queueSize + "&includeMovie=true&includeUnknownMovieItems=true",
	"sabnzbd": "mode=queue&output=json",
}

type queueItem struct {
	Key           string   `json:"key"`
	Instance      string   `json:"instance"`
	Type          string   `json:"type"`
	Title         string   `json:"title"`
	Release       string   `json:"release,omitempty"`
	Episodes      []string `json:"episodes,omitempty"`
	QueueIDs      []int    `json:"queueIds,omitempty"`
	SeriesID      int      `json:"seriesId,omitempty"`
	EpisodeID     int      `json:"episodeId,omitempty"`
	MovieID       int      `json:"movieId,omitempty"`
	PosterVersion string   `json:"posterVersion,omitempty"`
	DownloadID    string   `json:"downloadId,omitempty"`
	Quality       string   `json:"quality,omitempty"`
	Size          int64    `json:"size"`
	Left          int64    `json:"left"`
	Progress      float64  `json:"progress"`
	TimeLeft      int64    `json:"timeLeft"`
	Status        string   `json:"status"`
	State         string   `json:"state,omitempty"`
	Tracked       string   `json:"trackedStatus,omitempty"`
	Warnings      []string `json:"warnings"`
	Sab           *sabPart `json:"sab,omitempty"`

	EpisodeTitles []string `json:"episodeTitles,omitempty"`
	Languages     []string `json:"languages,omitempty"`
	Formats       []string `json:"formats,omitempty"`
	Score         int      `json:"score"`
	Protocol      string   `json:"protocol,omitempty"`
	Indexer       string   `json:"indexer,omitempty"`
	Client        string   `json:"client,omitempty"`
	OutputPath    string   `json:"outputPath,omitempty"`

	eps               []episodeRef
	Added             string `json:"added,omitempty"`
	CanChangeCategory bool   `json:"canChangeCategory,omitempty"`
}

type sabPart struct {
	Instance string `json:"instance"`
	NzoID    string `json:"nzoId"`
	Category string `json:"category"`
	Priority string `json:"priority"`
	Status   string `json:"status"`
}

type downloader struct {
	Instance          string `json:"instance"`
	Paused            bool   `json:"paused"`
	Speed             int64  `json:"speed"`
	SpeedLimit        int64  `json:"speedLimit"`
	SpeedLimitPercent int    `json:"speedLimitPercent"`
}

type queueError struct {
	Instance string `json:"instance"`
	Error    string `json:"error"`
}

type arrQueue struct {
	Records []struct {
		ID        int    `json:"id"`
		SeriesID  int    `json:"seriesId"`
		EpisodeID int    `json:"episodeId"`
		MovieID   int    `json:"movieId"`
		Title     string `json:"title"`
		Series    struct {
			Title  string       `json:"title"`
			Images []coverImage `json:"images"`
		} `json:"series"`
		Movie struct {
			Title  string       `json:"title"`
			Images []coverImage `json:"images"`
		} `json:"movie"`
		Episode *struct {
			SeasonNumber  int    `json:"seasonNumber"`
			EpisodeNumber int    `json:"episodeNumber"`
			Title         string `json:"title"`
		} `json:"episode"`
		Languages []struct {
			Name string `json:"name"`
		} `json:"languages"`
		CustomFormats []struct {
			Name string `json:"name"`
		} `json:"customFormats"`
		CustomFormatScore int    `json:"customFormatScore"`
		Protocol          string `json:"protocol"`
		Indexer           string `json:"indexer"`
		DownloadClient    string `json:"downloadClient"`
		OutputPath        string `json:"outputPath"`
		Added             string `json:"added"`
		PostImport        bool   `json:"downloadClientHasPostImportCategory"`
		Quality           struct {
			Quality struct {
				Name string `json:"name"`
			} `json:"quality"`
		} `json:"quality"`
		Size                  float64 `json:"size"`
		SizeLeft              float64 `json:"sizeleft"`
		TimeLeft              string  `json:"timeleft"`
		Status                string  `json:"status"`
		TrackedDownloadState  string  `json:"trackedDownloadState"`
		TrackedDownloadStatus string  `json:"trackedDownloadStatus"`
		StatusMessages        []struct {
			Messages []string `json:"messages"`
		} `json:"statusMessages"`
		ErrorMessage string `json:"errorMessage"`
		DownloadID   string `json:"downloadId"`
	} `json:"records"`
}

type sabQueue struct {
	Queue struct {
		Paused     bool   `json:"paused"`
		KBPerSec   string `json:"kbpersec"`
		SpeedLimit string `json:"speedlimit"`
		LimitAbs   string `json:"speedlimit_abs"`
		Slots      []struct {
			NzoID    string `json:"nzo_id"`
			Filename string `json:"filename"`
			Cat      string `json:"cat"`
			MB       string `json:"mb"`
			MBLeft   string `json:"mbleft"`
			TimeLeft string `json:"timeleft"`
			Status   string `json:"status"`
			Priority string `json:"priority"`
		} `json:"slots"`
	} `json:"queue"`
}

type fetched struct {
	in  config.Instance
	arr arrQueue
	sab sabQueue
	err string
}

func (a *api) queue(w http.ResponseWriter, r *http.Request) {
	var results []*fetched
	for _, in := range a.cfg.Instances() {
		if _, ok := queueQueries[in.Type]; ok {
			results = append(results, &fetched{in: in})
		}
	}
	var wg sync.WaitGroup
	for _, f := range results {
		wg.Go(func() { a.fetchQueue(r.Context(), f) })
	}
	wg.Wait()
	respond.JSON(w, http.StatusOK, merge(results))
}

func (a *api) fetchQueue(ctx context.Context, f *fetched) {
	target := any(&f.arr)
	path := "api/v3/queue"
	if f.in.Type == "sabnzbd" {
		path, target = "api", &f.sab
	}
	f.err = a.getJSON(ctx, f.in, path, queueQueries[f.in.Type], target, "queue")
}

func (a *api) getJSON(ctx context.Context, in config.Instance, path, query string, target any, what string) string {
	return a.fetchJSON(ctx, in, path, query, target, what, a.proxy.Scrub, fetchTimeout)
}

func (a *api) fetchJSON(ctx context.Context, in config.Instance, path, query string, target any, what string, clean func([]byte) []byte, limit time.Duration) string {
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	start := time.Now()
	resp, err := a.proxy.Get(ctx, in, path, query)
	wait := time.Since(start)
	msg := ""
	switch {
	case err != nil:
		msg = fmt.Sprintf("%s unreachable: %s", in.Name, proxy.Explain(err))
	default:
		defer func() { _ = resp.Body.Close() }()
		if problem := statusProblem(resp); problem != "" {
			msg = in.Name + ": " + problem
			break
		}
		body, rerr := io.ReadAll(io.LimitReader(resp.Body, maxQueue))
		read := time.Since(start)
		body = clean(body)
		scrub := time.Since(start)
		if rerr != nil || json.Unmarshal(body, target) != nil {
			msg = in.Name + ": the answer is not a " + what + ", check the type and the URL including its base path"
		}
		a.log.Debug(what+" fetch timing", "instance", in.ID, "bytes", len(body), "waitMs", wait.Milliseconds(), "readMs", read.Milliseconds(), "scrubMs", scrub.Milliseconds(), "totalMs", time.Since(start).Milliseconds())
	}
	if err != nil {
		a.log.Debug(what+" fetch failed", "instance", in.ID, "error", msg, "detail", err)
	} else if msg != "" {
		a.log.Debug(what+" fetch failed", "instance", in.ID, "error", msg)
	}
	return msg
}

type episodeRef struct {
	id             int
	season, number int
	title          string
}

func merge(results []*fetched) any {
	sabOnly := []*queueItem{}
	downloaders := []downloader{}
	errs := []queueError{}
	byDownload := map[string]*queueItem{}
	arrItems := []*queueItem{}
	for _, f := range results {
		if f.err != "" {
			errs = append(errs, queueError{f.in.ID, f.err})
			continue
		}
		for _, rec := range f.arr.Records {
			key := f.in.ID + "/" + strings.ToLower(rec.DownloadID)
			it := byDownload[key]
			if it == nil || rec.DownloadID == "" {
				it = &queueItem{
					Key: f.in.ID + "/" + strconv.Itoa(rec.ID), Instance: f.in.ID, Type: f.in.Type,
					Title: rec.Series.Title + rec.Movie.Title, Release: rec.Title,
					SeriesID: rec.SeriesID, MovieID: rec.MovieID, DownloadID: rec.DownloadID,
					PosterVersion: coverVersion(append(rec.Series.Images, rec.Movie.Images...), "poster"),
					Quality:       rec.Quality.Quality.Name, Size: int64(rec.Size), Left: int64(rec.SizeLeft),
					Progress: percent(rec.Size, rec.SizeLeft), TimeLeft: seconds(rec.TimeLeft),
					Status: rec.Status, State: rec.TrackedDownloadState, Warnings: []string{},
					Score: rec.CustomFormatScore, Protocol: rec.Protocol, Indexer: rec.Indexer, Client: rec.DownloadClient,
					OutputPath: rec.OutputPath, Added: rec.Added, CanChangeCategory: true,
				}
				if it.Title == "" {
					it.Title = rec.Title
				}
				arrItems = append(arrItems, it)
				if rec.DownloadID != "" {
					byDownload[key] = it
				}
			}
			it.QueueIDs = append(it.QueueIDs, rec.ID)
			it.CanChangeCategory = it.CanChangeCategory && rec.PostImport
			for _, l := range rec.Languages {
				it.Languages = appendNew(it.Languages, l.Name)
			}
			for _, c := range rec.CustomFormats {
				it.Formats = appendNew(it.Formats, c.Name)
			}
			it.Tracked = worse(it.Tracked, rec.TrackedDownloadStatus)
			if rec.Episode != nil {
				it.eps = append(it.eps, episodeRef{rec.EpisodeID, rec.Episode.SeasonNumber, rec.Episode.EpisodeNumber, rec.Episode.Title})
			}
			for _, m := range rec.StatusMessages {
				it.Warnings = appendNew(it.Warnings, m.Messages...)
			}
			if rec.ErrorMessage != "" {
				it.Warnings = appendNew(it.Warnings, rec.ErrorMessage)
			}
		}
	}
	for _, it := range arrItems {
		if len(it.eps) == 1 {
			it.EpisodeID = it.eps[0].id
		}
		slices.SortStableFunc(it.eps, func(a, b episodeRef) int { return cmp.Or(b.season-a.season, b.number-a.number) })
		for _, e := range it.eps {
			it.Episodes = append(it.Episodes, fmt.Sprintf("%dx%02d", e.season, e.number))
			it.EpisodeTitles = appendNew(it.EpisodeTitles, e.title)
		}
	}
	for _, f := range results {
		if f.err != "" || f.in.Type != "sabnzbd" {
			continue
		}
		q := f.sab.Queue
		kb, _ := strconv.ParseFloat(q.KBPerSec, 64)
		pct, _ := strconv.Atoi(q.SpeedLimit)
		limit, _ := strconv.ParseInt(q.LimitAbs, 10, 64)
		downloaders = append(downloaders, downloader{f.in.ID, q.Paused, int64(kb * 1024), limit, pct})
		for _, s := range q.Slots {
			size, left := mbToBytes(s.MB), mbToBytes(s.MBLeft)
			part := &sabPart{Instance: f.in.ID, NzoID: s.NzoID, Category: s.Cat, Priority: s.Priority, Status: s.Status}
			matched := false
			for _, it := range arrItems {
				if it.Sab == nil && it.DownloadID != "" && strings.EqualFold(it.DownloadID, s.NzoID) {
					it.Sab, matched = part, true
					if size > 0 {
						it.Size, it.Left, it.Progress, it.TimeLeft = int64(size), int64(left), percent(size, left), seconds(s.TimeLeft)
					}
				}
			}
			if matched {
				continue
			}
			sabOnly = append(sabOnly, &queueItem{
				Key: f.in.ID + "/" + s.NzoID, Instance: f.in.ID, Type: f.in.Type, Title: s.Filename,
				Size: int64(size), Left: int64(left), Progress: percent(size, left), TimeLeft: seconds(s.TimeLeft),
				Status: s.Status, Warnings: []string{}, Sab: part,
			})
		}
	}
	return struct {
		Items       []*queueItem `json:"items"`
		Downloaders []downloader `json:"downloaders"`
		Errors      []queueError `json:"errors"`
	}{append(arrItems, sabOnly...), downloaders, errs}
}

func worse(a, b string) string {
	rank := map[string]int{"": 0, "ok": 1, "warning": 2, "error": 3}
	if rank[b] > rank[a] {
		return b
	}
	return a
}

func appendNew(list []string, add ...string) []string {
	for _, s := range add {
		if s != "" && !slices.Contains(list, s) {
			list = append(list, s)
		}
	}
	return list
}

func mbToBytes(s string) float64 {
	mb, _ := strconv.ParseFloat(s, 64)
	return mb * 1024 * 1024
}

func percent(size, left float64) float64 {
	if size <= 0 {
		return 0
	}
	return float64(int((size-left)/size*1000+0.5)) / 10
}

func seconds(s string) int64 {
	parts := strings.Split(s, ":")
	if len(parts) < 3 {
		return 0
	}
	if d, h, ok := strings.Cut(parts[0], "."); ok {
		parts = append([]string{d, h}, parts[1:]...)
	}
	parts[len(parts)-1], _, _ = strings.Cut(parts[len(parts)-1], ".")
	units := []int64{1, 60, 3600, 86400}
	var total int64
	for i, p := range parts {
		pos := len(parts) - 1 - i
		n, err := strconv.ParseInt(p, 10, 64)
		if err != nil || pos >= len(units) {
			return 0
		}
		total += n * units[pos]
	}
	return total
}
