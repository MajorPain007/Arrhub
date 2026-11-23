package api

import (
	"net/http"
	"strconv"
	"sync"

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
	ID        string     `json:"id"`
	Type      string     `json:"type"`
	Name      string     `json:"name"`
	Short     string     `json:"short"`
	Reachable bool       `json:"reachable"`
	Version   string     `json:"version"`
	Errors    []string   `json:"errors"`
	Health    []ovHealth `json:"health"`
	Paused    bool       `json:"paused"`
	Disks     []ovDisk   `json:"disks"`
	ovTotals
}

type ovFetch struct {
	status struct {
		Version string `json:"version"`
	}
	health []ovHealth
	queue  struct {
		TotalCount int `json:"totalCount"`
	}
	roots []struct {
		Path      string `json:"path"`
		FreeSpace int64  `json:"freeSpace"`
	}
	library []struct {
		Statistics struct {
			EpisodeFileCount int   `json:"episodeFileCount"`
			SizeOnDisk       int64 `json:"sizeOnDisk"`
		} `json:"statistics"`
	}
	sab struct {
		Queue struct {
			Version  string `json:"version"`
			Paused   bool   `json:"paused"`
			KBPerSec string `json:"kbpersec"`
			Slots    int    `json:"noofslots_total"`
			Free1    string `json:"diskspace1"`
			Total1   string `json:"diskspacetotal1"`
			Free2    string `json:"diskspace2"`
			Total2   string `json:"diskspacetotal2"`
		} `json:"queue"`
	}
	errs []string
}

type ovPart struct {
	path, query, what string
	target            any
}

func (f *ovFetch) parts(typ string) []ovPart {
	switch typ {
	case "sonarr", "radarr":
		library := ovPart{"api/v3/series", "", "series list", &f.library}
		if typ == "radarr" {
			library = ovPart{"api/v3/movie", "", "movie list", &f.library}
		}
		return []ovPart{
			{"api/v3/system/status", "", "status", &f.status},
			{"api/v3/health", "", "health list", &f.health},
			{"api/v3/queue/status", "", "queue status", &f.queue},
			{"api/v3/rootfolder", "", "root folder list", &f.roots},
			library,
		}
	case "prowlarr":
		return []ovPart{{"api/v1/system/status", "", "status", &f.status}, {"api/v1/health", "", "health list", &f.health}}
	case "sabnzbd":
		return []ovPart{{"api", queueQueries["sabnzbd"], "queue", &f.sab}}
	}
	return []ovPart{{"api/v1/status", "", "status", &f.status}}
}

func (a *api) overview(w http.ResponseWriter, r *http.Request) {
	instances := a.cfg.Instances()
	fetches := make([]*ovFetch, len(instances))
	var wg sync.WaitGroup
	for i, in := range instances {
		f := &ovFetch{}
		fetches[i] = f
		parts := f.parts(in.Type)
		f.errs = make([]string, len(parts))
		for j, p := range parts {
			wg.Go(func() { f.errs[j] = a.getJSON(r.Context(), in, p.path, p.query, p.target, p.what) })
		}
	}
	wg.Wait()
	out := []ovInstance{}
	var total ovTotals
	for i, in := range instances {
		f := fetches[i]
		v := ovInstance{ID: in.ID, Type: in.Type, Name: in.Name, Short: in.Short, Reachable: f.errs[0] == "", Errors: appendNew([]string{}, f.errs...), Health: []ovHealth{}, Disks: []ovDisk{}}
		if f.health != nil {
			v.Health = f.health
		}
		switch in.Type {
		case "sabnzbd":
			q := f.sab.Queue
			kb, _ := strconv.ParseFloat(q.KBPerSec, 64)
			v.Version, v.Paused, v.Queue, v.Speed = q.Version, q.Paused, q.Slots, int64(kb*1024)
			if v.Reachable {
				v.Disks = []ovDisk{{"incomplete", gbToBytes(q.Free1), gbToBytes(q.Total1)}, {"complete", gbToBytes(q.Free2), gbToBytes(q.Total2)}}
			}
		default:
			v.Version, v.Queue = f.status.Version, f.queue.TotalCount
			for _, root := range f.roots {
				v.Disks = append(v.Disks, ovDisk{Name: root.Path, Free: root.FreeSpace})
			}
			for _, item := range f.library {
				v.Episodes += item.Statistics.EpisodeFileCount
				v.Size += item.Statistics.SizeOnDisk
			}
			if in.Type == "sonarr" {
				v.Series = len(f.library)
			} else {
				v.Movies = len(f.library)
			}
		}
		total.Series += v.Series
		total.Episodes += v.Episodes
		total.Movies += v.Movies
		total.Size += v.Size
		total.Queue += v.Queue
		total.Speed += v.Speed
		out = append(out, v)
	}
	respond.JSON(w, http.StatusOK, struct {
		Instances []ovInstance `json:"instances"`
		Totals    ovTotals     `json:"totals"`
	}{out, total})
}

func gbToBytes(s string) int64 {
	gb, _ := strconv.ParseFloat(s, 64)
	return int64(gb * (1 << 30))
}
