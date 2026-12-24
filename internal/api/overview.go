package api

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

type ovHealth struct {
	Source  string `json:"source"`
	Type    string `json:"type"`
	Message string `json:"message"`
	WikiURL string `json:"wikiUrl"`
}

type ovDisk struct {
	Name  string `json:"name"`
	Free  int64  `json:"free"`
	Total int64  `json:"total"`
}

type ovTotals struct {
	Series   int   `json:"series"`
	Episodes int   `json:"episodes"`
	Movies   int   `json:"movies"`
	Size     int64 `json:"size"`
	Queue    int   `json:"queue"`
	Speed    int64 `json:"speed"`
}

type ovInstance struct {
	ID            string     `json:"id"`
	Type          string     `json:"type"`
	Name          string     `json:"name"`
	Short         string     `json:"short"`
	Reachable     bool       `json:"reachable"`
	Version       string     `json:"version"`
	Errors        []string   `json:"errors"`
	Health        []ovHealth `json:"health"`
	Paused        bool       `json:"paused"`
	Disks         []ovDisk   `json:"disks"`
	Latest        []ovLatest `json:"latest"`
	HideDashboard bool       `json:"hideDashboard"`
	Missing       int        `json:"missing"`
	Downloading   int        `json:"downloading"`
	TimeLeft      int64      `json:"timeLeft"`
	ovTotals
}

type ovLatest struct {
	Instance      string `json:"instance"`
	Type          string `json:"type"`
	ID            int    `json:"id"`
	Title         string `json:"title"`
	Added         string `json:"added"`
	PosterVersion string `json:"posterVersion,omitempty"`
	FanartVersion string `json:"fanartVersion,omitempty"`
}

type ovFetch struct {
	status struct {
		Version string `json:"version"`
	}
	health []ovHealth
	queue  struct {
		TotalCount int `json:"totalCount"`
	}
	sab struct {
		Queue struct {
			Version  string `json:"version"`
			Paused   bool   `json:"paused"`
			KBPerSec string `json:"kbpersec"`
			Slots    int    `json:"noofslots_total"`
			TimeLeft string `json:"timeleft"`
			List     []struct {
				Status string `json:"status"`
			} `json:"slots"`
			Free1  string `json:"diskspace1"`
			Total1 string `json:"diskspacetotal1"`
			Free2  string `json:"diskspace2"`
			Total2 string `json:"diskspacetotal2"`
		} `json:"queue"`
	}
	errs []string
	slow ovSlow
}

type ovSlow struct {
	url, typ   string
	at         time.Time
	refreshing bool
	disks      []ovDisk
	items      int
	episodes   int
	missing    int
	size       int64
	latest     []ovLatest
	errs       []string
}

type ovPart struct {
	path, query, what string
	target            any
}

func (f *ovFetch) parts(typ string) []ovPart {
	switch typ {
	case "sonarr", "radarr":
		return []ovPart{
			{"api/v3/system/status", "", "status", &f.status},
			{"api/v3/health", "", "health list", &f.health},
			{"api/v3/queue/status", "", "queue status", &f.queue},
		}
	case "prowlarr":
		return []ovPart{{"api/v1/system/status", "", "status", &f.status}, {"api/v1/health", "", "health list", &f.health}}
	case "sabnzbd":
		return []ovPart{{"api", queueQueries["sabnzbd"], "queue", &f.sab}}
	}
	return []ovPart{{"api/v1/status", "", "status", &f.status}}
}

func (a *api) fetchSlow(ctx context.Context, in config.Instance) ovSlow {
	var roots []struct {
		Path      string `json:"path"`
		FreeSpace int64  `json:"freeSpace"`
	}
	var library []struct {
		ID         int          `json:"id"`
		Title      string       `json:"title"`
		Added      string       `json:"added"`
		Images     []coverImage `json:"images"`
		Statistics struct {
			EpisodeFileCount int   `json:"episodeFileCount"`
			SizeOnDisk       int64 `json:"sizeOnDisk"`
		} `json:"statistics"`
	}
	path, what := "api/v3/series", "series list"
	if in.Type == "radarr" {
		path, what = "api/v3/movie", "movie list"
	}
	var wanted struct {
		TotalRecords int `json:"totalRecords"`
	}
	errs := make([]string, 3)
	seen := a.proxy.Writes()
	var raw []byte
	var wg sync.WaitGroup
	wg.Go(func() { errs[0] = a.getJSON(ctx, in, "api/v3/rootfolder", "", &roots, "root folder list") })
	wg.Go(func() {
		errs[1] = a.fetchJSON(ctx, in, path, "", &library, what, func(b []byte) []byte { raw = b; return b }, fetchTimeout)
	})
	wg.Go(func() {
		errs[2] = a.getJSON(ctx, in, "api/v3/wanted/missing", "page=1&pageSize=1&monitored=true", &wanted, "missing list")
	})
	wg.Wait()
	if errs[1] == "" {
		a.proxy.KeepList(in, raw, seen)
	}
	s := ovSlow{url: in.URL, typ: in.Type, at: time.Now(), disks: []ovDisk{}, items: len(library), missing: wanted.TotalRecords, latest: []ovLatest{}}
	for _, e := range errs {
		if e != "" {
			s.errs = append(s.errs, e)
		}
	}
	for _, root := range roots {
		s.disks = append(s.disks, ovDisk{Name: root.Path, Free: root.FreeSpace})
	}
	for _, item := range library {
		s.episodes += item.Statistics.EpisodeFileCount
		s.size += item.Statistics.SizeOnDisk
		s.latest = append(s.latest, ovLatest{in.ID, in.Type, item.ID, item.Title, item.Added, coverVersion(item.Images, "poster"), coverVersion(item.Images, "fanart")})
	}
	s.latest = newest(s.latest)
	for i, l := range s.latest {
		s.latest[i].Title = a.scrub(l.Title)
	}
	return s
}

func newest(l []ovLatest) []ovLatest {
	slices.SortStableFunc(l, func(x, y ovLatest) int { return strings.Compare(y.Added, x.Added) })
	return l[:min(len(l), latestCount)]
}

func (a *api) slowOf(ctx context.Context, in config.Instance) (ovSlow, bool) {
	a.slowMu.Lock()
	defer a.slowMu.Unlock()
	s, ok := a.slow[in.ID]
	if !ok || s.url != in.URL || s.typ != in.Type {
		return ovSlow{}, false
	}
	if time.Since(s.at) >= overviewTTL && !s.refreshing {
		s.refreshing = true
		a.slow[in.ID] = s
		go a.refreshSlow(context.WithoutCancel(ctx), in)
	}
	return s, true
}

func (a *api) refreshSlow(ctx context.Context, in config.Instance) {
	s := a.fetchSlow(ctx, in)
	a.slowMu.Lock()
	defer a.slowMu.Unlock()
	if s.errs == nil {
		a.slow[in.ID] = s
		return
	}
	if old, ok := a.slow[in.ID]; ok {
		old.refreshing = false
		a.slow[in.ID] = old
	}
}

func (a *api) storeSlow(in config.Instance, s ovSlow) {
	if s.errs != nil {
		return
	}
	a.slowMu.Lock()
	defer a.slowMu.Unlock()
	a.slow[in.ID] = s
}

func (a *api) overview(w http.ResponseWriter, r *http.Request) {
	out, total, latest := a.gather(r.Context())
	respond.JSON(w, http.StatusOK, struct {
		Instances []ovInstance `json:"instances"`
		Totals    ovTotals     `json:"totals"`
		Latest    []ovLatest   `json:"latest"`
	}{out, total, newest(latest)})
}

func (a *api) gather(ctx context.Context) ([]ovInstance, ovTotals, []ovLatest) {
	instances := a.cfg.Instances()
	fetches := make([]*ovFetch, len(instances))
	var wg sync.WaitGroup
	for i, in := range instances {
		f := &ovFetch{}
		fetches[i] = f
		parts := f.parts(in.Type)
		f.errs = make([]string, len(parts))
		for j, p := range parts {
			wg.Go(func() { f.errs[j] = a.getJSON(ctx, in, p.path, p.query, p.target, p.what) })
		}
		if in.Type != "sonarr" && in.Type != "radarr" {
			continue
		}
		if s, ok := a.slowOf(ctx, in); ok {
			f.slow = s
			continue
		}
		wg.Go(func() {
			f.slow = a.fetchSlow(ctx, in)
			a.storeSlow(in, f.slow)
		})
	}
	wg.Wait()
	out := []ovInstance{}
	latest := []ovLatest{}
	var total ovTotals
	for i, in := range instances {
		f := fetches[i]
		v := ovInstance{ID: in.ID, Type: in.Type, Name: in.Name, Short: in.Short, Reachable: f.errs[0] == "", Errors: appendNew([]string{}, append(f.errs, f.slow.errs...)...), Health: []ovHealth{}, Disks: []ovDisk{}, Latest: []ovLatest{}, HideDashboard: in.HideDashboard}
		if f.health != nil {
			v.Health = f.health
		}
		switch in.Type {
		case "sabnzbd":
			q := f.sab.Queue
			kb, _ := strconv.ParseFloat(q.KBPerSec, 64)
			v.Version, v.Paused, v.Queue, v.Speed, v.TimeLeft = q.Version, q.Paused, q.Slots, int64(kb*1024), parseTimeLeft(q.TimeLeft)
			for _, slot := range q.List {
				if slot.Status == "Downloading" {
					v.Downloading++
				}
			}
			if v.Reachable {
				v.Disks = []ovDisk{{"incomplete", gbToBytes(q.Free1), gbToBytes(q.Total1)}, {"complete", gbToBytes(q.Free2), gbToBytes(q.Total2)}}
			}
		case "sonarr", "radarr":
			v.Version, v.Queue, v.Episodes, v.Size, v.Missing = f.status.Version, f.queue.TotalCount, f.slow.episodes, f.slow.size, f.slow.missing
			v.Disks = append(v.Disks, f.slow.disks...)
			if in.Type == "sonarr" {
				v.Series = f.slow.items
			} else {
				v.Movies = f.slow.items
			}
			v.Latest = append(v.Latest, f.slow.latest...)
			if !in.HideDashboard {
				latest = append(latest, f.slow.latest...)
			}
		default:
			v.Version = f.status.Version
		}
		if !in.HideDashboard {
			total.Series += v.Series
			total.Episodes += v.Episodes
			total.Movies += v.Movies
			total.Size += v.Size
			total.Queue += v.Queue
			total.Speed += v.Speed
		}
		out = append(out, v)
	}
	return out, total, latest
}

func parseTimeLeft(s string) int64 {
	units := [...]int64{1, 60, 3600, 86400}
	parts := strings.Split(s, ":")
	if len(parts) > len(units) {
		return 0
	}
	var seconds int64
	for i, part := range slices.Backward(parts) {
		n, err := strconv.ParseInt(part, 10, 64)
		if err != nil {
			return 0
		}
		seconds += n * units[len(parts)-1-i]
	}
	return seconds
}

func gbToBytes(s string) int64 {
	gb, _ := strconv.ParseFloat(s, 64)
	return int64(gb * (1 << 30))
}

func (a *api) layout(w http.ResponseWriter, _ *http.Request) {
	respond.JSON(w, http.StatusOK, a.cfg.Layout())
}

func (a *api) setLayout(w http.ResponseWriter, r *http.Request) {
	var l config.Layout
	if !respond.Decode(w, r, &l) {
		return
	}
	err := a.cfg.SetLayout(l)
	switch {
	case errors.Is(err, config.ErrInvalid):
		respond.Error(w, http.StatusBadRequest, err.Error())
	case err != nil:
		respond.Error(w, http.StatusInternalServerError, err.Error())
	default:
		a.log.Info("overview layout saved", "order", l.Order, "hidden", l.Hidden, "user", auth.User(r))
		w.WriteHeader(http.StatusNoContent)
	}
}
