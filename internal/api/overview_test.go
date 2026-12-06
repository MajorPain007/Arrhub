package api_test

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/api"
	"github.com/MajorPain007/arrhub/internal/config"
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

type ovInstance struct {
	ID        string     `json:"id"`
	Type      string     `json:"type"`
	Name      string     `json:"name"`
	Short     string     `json:"short"`
	Reachable bool       `json:"reachable"`
	Version   string     `json:"version"`
	Errors    []string   `json:"errors"`
	Health    []ovHealth `json:"health"`
	Queue     int        `json:"queue"`
	Speed     int64      `json:"speed"`
	Paused    bool       `json:"paused"`
	Disks     []ovDisk   `json:"disks"`
	Latest    []ovLatest `json:"latest"`
	Series    int        `json:"series"`
	Episodes  int        `json:"episodes"`
	Movies    int        `json:"movies"`
	Size      int64      `json:"size"`
}

type ovTotals struct {
	Series   int   `json:"series"`
	Episodes int   `json:"episodes"`
	Movies   int   `json:"movies"`
	Size     int64 `json:"size"`
	Queue    int   `json:"queue"`
	Speed    int64 `json:"speed"`
}

type ovLatest struct {
	Instance      string `json:"instance"`
	Type          string `json:"type"`
	ID            int    `json:"id"`
	Title         string `json:"title"`
	Added         string `json:"added"`
	PosterVersion string `json:"posterVersion"`
	FanartVersion string `json:"fanartVersion"`
}

type ovReply struct {
	Instances []ovInstance `json:"instances"`
	Totals    ovTotals     `json:"totals"`
	Latest    []ovLatest   `json:"latest"`
}

func ovRoutes(routes map[string]string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, ok := routes[r.URL.Path]
		if !ok {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, body)
	}
}

const ovSonarrSeries = `[
{"id":1,"title":"A","statistics":{"episodeFileCount":50,"sizeOnDisk":500}},
{"id":2,"title":"B","statistics":{"episodeFileCount":40,"sizeOnDisk":300}},
{"id":3,"title":"C","statistics":{"episodeFileCount":20,"sizeOnDisk":100}},
{"id":4,"title":"D","statistics":{"episodeFileCount":10,"sizeOnDisk":99}}]`

const ovRadarrMovies = `[
{"id":1,"title":"X","statistics":{"sizeOnDisk":1000}},
{"id":2,"title":"Y","statistics":{"sizeOnDisk":2000}}]`

func ovSonarr(t *testing.T, health, rootfolder string) *upstream {
	return newUpstream(t, ovRoutes(map[string]string{
		"/api/v3/system/status": `{"version":"4.0.1"}`,
		"/api/v3/health":        health,
		"/api/v3/queue/status":  `{"totalCount":3,"count":3,"unknownCount":0}`,
		"/api/v3/rootfolder":    rootfolder,
		"/api/v3/series":        ovSonarrSeries,

		"/api/v3/wanted/missing": `{"totalRecords":0}`,
	}))
}

func ovRadarr(t *testing.T) *upstream {
	return newUpstream(t, ovRoutes(map[string]string{
		"/api/v3/system/status": `{"version":"5.1.0"}`,
		"/api/v3/health":        `[]`,
		"/api/v3/queue/status":  `{"totalCount":2}`,
		"/api/v3/rootfolder":    `[{"path":"/movies","freeSpace":456}]`,
		"/api/v3/movie":         ovRadarrMovies,

		"/api/v3/wanted/missing": `{"totalRecords":0}`,
	}))
}

const ovSabQueue = `{"queue":{"version":"4.3.1","paused":true,"kbpersec":"1024.0","noofslots_total":5,"slots":[],
"diskspace1":"10.5","diskspacetotal1":"100.0","diskspace2":"20.0","diskspacetotal2":"200.0"}}`

func ovSab(t *testing.T) *upstream {
	return newUpstream(t, ovRoutes(map[string]string{"/api": ovSabQueue}))
}

func ovGet(t *testing.T, e *env) (ovReply, string) {
	t.Helper()
	rec := e.do(http.MethodGet, "/api/overview", "")
	e.want(rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	body := rec.Body.String()
	var out ovReply
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, body)
	}
	if strings.Contains(body, "null") {
		t.Errorf("body contains null, want arrays to be []: %s", body)
	}
	return out, body
}

func ovFind(t *testing.T, r ovReply, id string) ovInstance {
	t.Helper()
	for _, in := range r.Instances {
		if in.ID == id {
			return in
		}
	}
	t.Fatalf("no instance %q in %+v", id, r.Instances)
	return ovInstance{}
}

func ovPaths(u *upstream) []string {
	u.mu.Lock()
	defer u.mu.Unlock()
	var out []string
	for _, r := range u.reqs {
		out = append(out, r.method+" "+r.path)
	}
	slices.Sort(out)
	return slices.Compact(out)
}

func TestOverviewReportsNumbersPerInstanceAndInTotal(t *testing.T) {
	e := newEnv(t)
	son := ovSonarr(t,
		`[{"source":"IndexerStatusCheck","type":"warning","message":"Indexers unavailable","wikiUrl":"https://wiki.servarr.com/sonarr/system#indexers"}]`,
		`[{"path":"/tv","freeSpace":123}]`)
	rad := ovRadarr(t)
	sab := ovSab(t)
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", rad.URL, radarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)

	r, _ := ovGet(t, e)
	var ids []string
	for _, in := range r.Instances {
		ids = append(ids, in.ID)
	}
	if want := []string{"movies", "sab", "tv"}; !slices.Equal(ids, want) {
		t.Fatalf("ids = %v, want %v (sorted like GET /api/instances)", ids, want)
	}

	tv := ovFind(t, r, "tv")
	if tv.Type != "sonarr" || tv.Name != "TV" || !tv.Reachable || tv.Version != "4.0.1" || len(tv.Errors) != 0 {
		t.Errorf("tv = %+v", tv)
	}
	if tv.Queue != 3 || tv.Series != 4 || tv.Episodes != 120 || tv.Movies != 0 || tv.Size != 999 {
		t.Errorf("tv numbers queue/series/episodes/movies/size = %d/%d/%d/%d/%d, want 3/4/120/0/999", tv.Queue, tv.Series, tv.Episodes, tv.Movies, tv.Size)
	}
	if want := []ovHealth{{"IndexerStatusCheck", "warning", "Indexers unavailable", "https://wiki.servarr.com/sonarr/system#indexers"}}; !slices.Equal(tv.Health, want) {
		t.Errorf("tv health = %+v, want %+v", tv.Health, want)
	}
	if want := []ovDisk{{"/tv", 123, 0}}; !slices.Equal(tv.Disks, want) {
		t.Errorf("tv disks = %+v, want %+v", tv.Disks, want)
	}
	if tv.Speed != 0 || tv.Paused {
		t.Errorf("tv speed/paused = %d/%v, want 0/false", tv.Speed, tv.Paused)
	}

	mv := ovFind(t, r, "movies")
	if mv.Type != "radarr" || !mv.Reachable || mv.Version != "5.1.0" || len(mv.Errors) != 0 || len(mv.Health) != 0 {
		t.Errorf("movies = %+v", mv)
	}
	if mv.Queue != 2 || mv.Movies != 2 || mv.Size != 3000 || mv.Series != 0 || mv.Episodes != 0 {
		t.Errorf("movies numbers queue/movies/size/series/episodes = %d/%d/%d/%d/%d, want 2/2/3000/0/0", mv.Queue, mv.Movies, mv.Size, mv.Series, mv.Episodes)
	}
	if want := []ovDisk{{"/movies", 456, 0}}; !slices.Equal(mv.Disks, want) {
		t.Errorf("movies disks = %+v, want %+v", mv.Disks, want)
	}

	sb := ovFind(t, r, "sab")
	if sb.Type != "sabnzbd" || !sb.Reachable || sb.Version != "4.3.1" || len(sb.Errors) != 0 || len(sb.Health) != 0 {
		t.Errorf("sab = %+v", sb)
	}
	if sb.Queue != 5 || sb.Speed != 1048576 || !sb.Paused {
		t.Errorf("sab queue/speed/paused = %d/%d/%v, want 5/1048576/true", sb.Queue, sb.Speed, sb.Paused)
	}
	const gb = int64(1) << 30
	if want := []ovDisk{{"incomplete", 10*gb + gb/2, 100 * gb}, {"complete", 20 * gb, 200 * gb}}; !slices.Equal(sb.Disks, want) {
		t.Errorf("sab disks = %+v, want %+v", sb.Disks, want)
	}

	if want := (ovTotals{Series: 4, Episodes: 120, Movies: 2, Size: 3999, Queue: 10, Speed: 1048576}); r.Totals != want {
		t.Errorf("totals = %+v, want %+v", r.Totals, want)
	}
}

func TestOverviewAsksAppsWithTheDocumentedReadOnlyRequests(t *testing.T) {
	e := newEnv(t)
	son := ovSonarr(t, `[]`, `[]`)
	rad := ovRadarr(t)
	sab := ovSab(t)
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", rad.URL, radarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)
	ovGet(t, e)

	wantSon := []string{"GET /api/v3/health", "GET /api/v3/queue/status", "GET /api/v3/rootfolder", "GET /api/v3/series", "GET /api/v3/system/status", "GET /api/v3/wanted/missing"}
	if got := ovPaths(son); !slices.Equal(got, wantSon) {
		t.Errorf("sonarr requests = %v, want %v", got, wantSon)
	}
	wantRad := []string{"GET /api/v3/health", "GET /api/v3/movie", "GET /api/v3/queue/status", "GET /api/v3/rootfolder", "GET /api/v3/system/status", "GET /api/v3/wanted/missing"}
	if got := ovPaths(rad); !slices.Equal(got, wantRad) {
		t.Errorf("radarr requests = %v, want %v", got, wantRad)
	}
	if got := ovPaths(sab); !slices.Equal(got, []string{"GET /api"}) {
		t.Errorf("sabnzbd requests = %v, want only GET /api", got)
	}
	last := sab.last(t)
	if last.query["mode"][0] != "queue" || last.query["output"][0] != "json" {
		t.Errorf("sabnzbd query = %v, want mode=queue&output=json", last.query)
	}
	if son.last(t).header.Get("X-Api-Key") != sonarrKey {
		t.Errorf("sonarr X-Api-Key is not the configured key")
	}
}

func TestOverviewHidesKeysAndUrlSecretsInHealthAndFolders(t *testing.T) {
	e := newEnv(t)
	health := `[{"source":"IndexerStatusCheck","type":"error","message":"Failed http://idx.example/api?t=tvsearch&apikey=HEALTHSECRET0123&q=x and key ` + sonarrKey + `","wikiUrl":"https://wiki.servarr.com/x"}]`
	rootfolder := `[{"path":"/mnt/http://nas/share?apikey=ROOTSECRET4567&x=1","freeSpace":5}]`
	son := ovSonarr(t, health, rootfolder)
	addInstance(t, e, "tv", "sonarr", "TV", son.URL, sonarrKey)

	r, body := ovGet(t, e)
	for _, s := range []string{"HEALTHSECRET0123", "ROOTSECRET4567", sonarrKey} {
		if strings.Contains(body, s) {
			t.Errorf("answer still contains the secret %q: %s", s, body)
		}
	}
	if strings.Contains(strings.ToLower(body), `"apikey"`) {
		t.Errorf("body has an apiKey field: %s", body)
	}
	tv := ovFind(t, r, "tv")
	if len(tv.Health) != 1 || !strings.Contains(tv.Health[0].Message, "http://idx.example/api?t=tvsearch&apikey=(hidden)&q=x") {
		t.Errorf("health = %+v, want the URL secret replaced by (hidden)", tv.Health)
	}
	if len(tv.Disks) != 1 || !strings.Contains(tv.Disks[0].Name, "apikey=(hidden)&x=1") {
		t.Errorf("disks = %+v, want the URL secret replaced by (hidden)", tv.Disks)
	}
}

func TestOverviewShowsUnreachableAndHangingInstancesWithANoteWithinTheShortTimeout(t *testing.T) {
	e := newEnv(t)
	sab := ovSab(t)
	rad := ovRadarr(t)
	addInstance(t, e, "dead", "sonarr", "Dead Sonarr", closedURL(t), sonarrKey)
	addInstance(t, e, "hang", "radarr", "Hanging Radarr", hangingURL(t), radarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", rad.URL, radarrKey)
	addInstance(t, e, "sab", "sabnzbd", "SABnzbd", sab.URL, sabKey)

	start := time.Now()
	r, _ := ovGet(t, e)
	elapsed := time.Since(start)
	if elapsed > 6*time.Second {
		t.Errorf("answer took %v, want a hanging instance to cost at most the 4 s timeout plus slack", elapsed)
	}

	for id, name := range map[string]string{"dead": "Dead Sonarr", "hang": "Hanging Radarr"} {
		in := ovFind(t, r, id)
		if in.Reachable {
			t.Errorf("%s: reachable = true, want false", id)
		}
		if len(in.Errors) == 0 || !strings.HasPrefix(in.Errors[0], name+" unreachable") {
			t.Errorf("%s: errors = %v, want a note starting with %q", id, in.Errors, name+" unreachable")
		}
		if in.Health == nil || in.Disks == nil {
			t.Errorf("%s: health/disks = %v/%v, want empty arrays", id, in.Health, in.Disks)
		}
	}
	mv := ovFind(t, r, "movies")
	if !mv.Reachable || mv.Version != "5.1.0" || mv.Movies != 2 || len(mv.Errors) != 0 {
		t.Errorf("movies = %+v, want complete", mv)
	}
	sb := ovFind(t, r, "sab")
	if !sb.Reachable || sb.Version != "4.3.1" || sb.Queue != 5 || len(sb.Errors) != 0 {
		t.Errorf("sab = %+v, want complete", sb)
	}
	if want := (ovTotals{Movies: 2, Size: 3000, Queue: 7, Speed: 1048576}); r.Totals != want {
		t.Errorf("totals = %+v, want %+v (failed instances count as zero)", r.Totals, want)
	}
}

func TestOverviewWithoutInstancesIsEmptyWithZeroTotals(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, "/api/overview", "")
	e.want(rec, http.StatusOK)
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("body is not JSON: %v (%q)", err, rec.Body.String())
	}
	if got := string(raw["instances"]); got != "[]" {
		t.Errorf("instances = %s, want []", got)
	}
	var totals map[string]int64
	if err := json.Unmarshal(raw["totals"], &totals); err != nil {
		t.Fatalf("totals: %v (%q)", err, raw["totals"])
	}
	want := map[string]int64{"series": 0, "episodes": 0, "movies": 0, "size": 0, "queue": 0, "speed": 0}
	if len(totals) != len(want) {
		t.Errorf("totals = %v, want %v", totals, want)
	}
	for k, v := range want {
		if got, ok := totals[k]; !ok || got != v {
			t.Errorf("totals[%q] = %d (present %v), want %d", k, got, ok, v)
		}
	}
}

func TestOverviewProwlarrHasVersionAndHealthButNoQueueOrDisks(t *testing.T) {
	e := newEnv(t)
	prow := newUpstream(t, ovRoutes(map[string]string{
		"/api/v1/system/status": `{"version":"1.2.3"}`,
		"/api/v1/health":        `[{"source":"IndexerStatusCheck","type":"error","message":"All indexers unavailable","wikiUrl":"https://wiki.servarr.com/prowlarr"}]`,
	}))
	addInstance(t, e, "idx", "prowlarr", "Prowlarr", prow.URL, prowlarrKey)

	r, _ := ovGet(t, e)
	in := ovFind(t, r, "idx")
	if in.Type != "prowlarr" || !in.Reachable || in.Version != "1.2.3" || len(in.Errors) != 0 {
		t.Errorf("prowlarr = %+v", in)
	}
	if want := []ovHealth{{"IndexerStatusCheck", "error", "All indexers unavailable", "https://wiki.servarr.com/prowlarr"}}; !slices.Equal(in.Health, want) {
		t.Errorf("health = %+v, want %+v", in.Health, want)
	}
	if in.Queue != 0 || in.Speed != 0 || in.Paused || len(in.Disks) != 0 || in.Series != 0 || in.Movies != 0 || in.Size != 0 {
		t.Errorf("prowlarr has numbers it should not have: %+v", in)
	}
	want := []string{"GET /api/v1/health", "GET /api/v1/system/status"}
	if got := ovPaths(prow); !slices.Equal(got, want) {
		t.Errorf("prowlarr requests = %v, want %v", got, want)
	}
}

func TestOverviewSeerrHasVersionOnly(t *testing.T) {
	e := newEnv(t)
	seerr := newUpstream(t, ovRoutes(map[string]string{"/api/v1/status": `{"version":"2.0.0"}`}))
	addInstance(t, e, "req", "seerr", "Seerr", seerr.URL, seerrKey)

	r, _ := ovGet(t, e)
	in := ovFind(t, r, "req")
	if in.Type != "seerr" || !in.Reachable || in.Version != "2.0.0" || len(in.Errors) != 0 {
		t.Errorf("seerr = %+v", in)
	}
	if in.Queue != 0 || len(in.Health) != 0 || len(in.Disks) != 0 || in.Series != 0 || in.Movies != 0 {
		t.Errorf("seerr has numbers it should not have: %+v", in)
	}
	if got := ovPaths(seerr); !slices.Equal(got, []string{"GET /api/v1/status"}) {
		t.Errorf("seerr requests = %v, want only GET /api/v1/status", got)
	}
}

func TestOverviewIncludesShortLabelOfEachInstance(t *testing.T) {
	e := newEnv(t, append(envInstance("alpha", "seerr", "http://127.0.0.1:1", seerrKey), "ARRHUB_ALPHA_SHORT=Ani")...)
	if err := e.cfg.Add(config.Instance{ID: "beta", Type: "seerr", Name: "Beta", URL: "http://127.0.0.1:1", APIKey: otherKey, Short: "Be"}); err != nil {
		t.Fatal(err)
	}
	r, _ := ovGet(t, e)
	if got := ovFind(t, r, "alpha").Short; got != "Ani" {
		t.Errorf("alpha short = %q, want Ani", got)
	}
	if got := ovFind(t, r, "beta").Short; got != "Be" {
		t.Errorf("beta short = %q, want Be", got)
	}
}

func TestOverviewAcceptsOnlyGet(t *testing.T) {
	e := newEnv(t)
	for _, m := range []string{http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodPatch} {
		t.Run(m, func(t *testing.T) {
			e.want(e.do(m, "/api/overview", ""), http.StatusMethodNotAllowed)
		})
	}
}

func TestInstanceListIncludesShort(t *testing.T) {
	e := newEnv(t, append(envInstance("alpha", "sonarr", "http://alpha:8989", sonarrKey), "ARRHUB_ALPHA_SHORT=Ani")...)
	if err := e.cfg.Add(config.Instance{ID: "mid", Type: "prowlarr", Name: "Mid", URL: "http://mid:9696", APIKey: prowlarrKey, Short: "Kid"}); err != nil {
		t.Fatal(err)
	}
	if err := e.cfg.Add(config.Instance{ID: "zeta", Type: "radarr", Name: "Zeta", URL: "http://zeta:7878", APIKey: radarrKey}); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[string]string{"alpha": "Ani", "mid": "Kid", "zeta": ""} {
		in, ok := e.find(id)
		if !ok {
			t.Fatalf("instance %q missing", id)
		}
		got, present := in["short"]
		if !present || got != want {
			t.Errorf("%s: short = %v (present %v), want %q", id, got, present, want)
		}
	}
}

func TestCreateAndUpdateAcceptShortAndRejectTooLongOnes(t *testing.T) {
	e := newEnv(t)
	body := `{"id":"x","type":"sonarr","name":"X","url":"http://s:8989","apiKey":"` + newKey + `","short":"Kid"}`
	e.want(e.do(http.MethodPost, "/api/instances", body), http.StatusNoContent)
	if in, _ := e.find("x"); in["short"] != "Kid" {
		t.Errorf("short after POST = %v, want Kid", in["short"])
	}
	if got, ok := stored(t, e.dir, "x"); !ok || got.Short != "Kid" {
		t.Errorf("stored = %+v, found=%v, want short Kid", got, ok)
	}

	upd := `{"type":"sonarr","name":"X","url":"http://s:8989","apiKey":"","short":"Ani"}`
	e.want(e.do(http.MethodPut, "/api/instances/x", upd), http.StatusNoContent)
	if in, _ := e.find("x"); in["short"] != "Ani" {
		t.Errorf("short after PUT = %v, want Ani", in["short"])
	}

	bad := `{"type":"sonarr","name":"X","url":"http://s:8989","apiKey":"","short":"toolong"}`
	e.wantError(e.do(http.MethodPut, "/api/instances/x", bad), http.StatusBadRequest)
	if in, _ := e.find("x"); in["short"] != "Ani" {
		t.Errorf("short after rejected PUT = %v, want it unchanged (Ani)", in["short"])
	}

	for name, short := range map[string]string{"too long": "toolong", "four": "Kids", "punctuation": "K!"} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			body := `{"id":"y","type":"sonarr","name":"Y","url":"http://s:8989","apiKey":"` + newKey + `","short":"` + short + `"}`
			e.wantError(e.do(http.MethodPost, "/api/instances", body), http.StatusBadRequest)
			if n := len(e.list()); n != 0 {
				t.Errorf("%d instances after rejected POST", n)
			}
		})
	}
}

type ovState struct {
	mu       sync.Mutex
	lib      string
	code     int
	libDelay time.Duration
	allDelay time.Duration
}

func (s *ovState) set(f func(*ovState)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	f(s)
}

func ovLive(t *testing.T, typ string, st *ovState) *upstream {
	t.Helper()
	libPath, version := "/api/v3/series", "4.0.1"
	if typ == "radarr" {
		libPath, version = "/api/v3/movie", "5.1.0"
	}
	return newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		st.mu.Lock()
		lib, code, libDelay, allDelay := st.lib, st.code, st.libDelay, st.allDelay
		st.mu.Unlock()
		time.Sleep(allDelay)
		body := ""
		switch r.URL.Path {
		case "/api/v3/system/status":
			body = `{"version":"` + version + `"}`
		case "/api/v3/health":
			body = `[]`
		case "/api/v3/queue/status":
			body = `{"totalCount":1}`
		case "/api/v3/rootfolder":
			body = `[{"path":"/data","freeSpace":7}]`
		case "/api/v3/wanted/missing":
			body = `{"totalRecords":0}`
		case libPath:
			time.Sleep(libDelay)
			if code != 0 {
				w.WriteHeader(code)
				return
			}
			body = lib
		default:
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, body)
	})
}

func ovSeries(eps int, id int, title, added string) string {
	return fmt.Sprintf(`{"id":%d,"title":%q,"added":%q,"statistics":{"episodeFileCount":%d,"sizeOnDisk":10}}`, id, title, added, eps)
}

func ovMovie(id int, title, added string) string {
	return fmt.Sprintf(`{"id":%d,"title":%q,"added":%q,"statistics":{"sizeOnDisk":10}}`, id, title, added)
}

func ovList(items ...string) string {
	return "[" + strings.Join(items, ",") + "]"
}

func ovCount(u *upstream, path string) int {
	u.mu.Lock()
	defer u.mu.Unlock()
	n := 0
	for _, r := range u.reqs {
		if r.path == path {
			n++
		}
	}
	return n
}

func ovLatestIDs(l []ovLatest) []string {
	var out []string
	for _, x := range l {
		out = append(out, fmt.Sprintf("%s/%s/%d/%s", x.Instance, x.Type, x.ID, x.Title))
	}
	return out
}

func TestOverviewLatestIsAtMostFiveNewestAcrossSonarrAndRadarr(t *testing.T) {
	e := newEnv(t)
	son := &ovState{lib: ovList(
		ovSeries(1, 1, "T1", "2026-03-01T00:00:00Z"),
		ovSeries(1, 2, "T2", ""),
		ovSeries(1, 3, "T3", "2026-05-01T00:00:00Z"),
		ovSeries(1, 4, "T4", "2026-02-01T00:00:00Z"),
	)}
	rad := &ovState{lib: ovList(
		ovMovie(1, "M1", "2026-05-01T00:00:00Z"),
		ovMovie(2, "M2", "2026-04-01T00:00:00Z"),
		ovMovie(3, "M3", "2026-01-01T00:00:00Z"),
	)}
	addInstance(t, e, "tv", "sonarr", "TV", ovLive(t, "sonarr", son).URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", ovLive(t, "radarr", rad).URL, radarrKey)

	r, _ := ovGet(t, e)
	want := []string{"movies/radarr/1/M1", "tv/sonarr/3/T3", "movies/radarr/2/M2", "tv/sonarr/1/T1", "tv/sonarr/4/T4"}
	if got := ovLatestIDs(r.Latest); !slices.Equal(got, want) {
		t.Errorf("latest = %v, want %v", got, want)
	}
	if len(r.Latest) > 0 && r.Latest[0].Added != "2026-05-01T00:00:00Z" {
		t.Errorf("added = %q, want the text of the app unchanged", r.Latest[0].Added)
	}
}

func TestOverviewLatestPutsMissingAddedLastInApiOrder(t *testing.T) {
	e := newEnv(t)
	son := &ovState{lib: `[{"id":1,"title":"NoAdded","statistics":{"episodeFileCount":1,"sizeOnDisk":1}},` +
		ovSeries(1, 2, "Dated", "2026-01-01T00:00:00Z") + `,` + ovSeries(1, 3, "Empty", "") + `]`}
	addInstance(t, e, "tv", "sonarr", "TV", ovLive(t, "sonarr", son).URL, sonarrKey)
	r, _ := ovGet(t, e)
	want := []string{"tv/sonarr/2/Dated", "tv/sonarr/1/NoAdded", "tv/sonarr/3/Empty"}
	if got := ovLatestIDs(r.Latest); !slices.Equal(got, want) {
		t.Errorf("latest = %v, want %v", got, want)
	}
}

func TestOverviewLatestIsEmptyArrayWithoutArrInstancesOrItems(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, "/api/overview", "")
	e.want(rec, http.StatusOK)
	if !strings.Contains(rec.Body.String(), `"latest":[]`) {
		t.Errorf("no instances: want \"latest\":[] in %s", rec.Body.String())
	}

	e2 := newEnv(t)
	sab := ovSab(t)
	son := &ovState{lib: `[]`}
	rad := &ovState{lib: `[]`}
	addInstance(t, e2, "sab", "sabnzbd", "SAB", sab.URL, sabKey)
	addInstance(t, e2, "tv", "sonarr", "TV", ovLive(t, "sonarr", son).URL, sonarrKey)
	addInstance(t, e2, "movies", "radarr", "Movies", ovLive(t, "radarr", rad).URL, radarrKey)
	rec = e2.do(http.MethodGet, "/api/overview", "")
	e2.want(rec, http.StatusOK)
	if !strings.Contains(rec.Body.String(), `"latest":[]`) {
		t.Errorf("empty libraries: want \"latest\":[] in %s", rec.Body.String())
	}
}

func TestOverviewLatestNeverContainsAnApiKeyInTitles(t *testing.T) {
	e := newEnv(t)
	son := &ovState{lib: ovList(ovSeries(1, 1, "Leak "+sonarrKey, "2026-01-01T00:00:00Z"))}
	rad := &ovState{lib: ovList(ovMovie(1, "Leak "+radarrKey, "2026-01-02T00:00:00Z"))}
	addInstance(t, e, "tv", "sonarr", "TV", ovLive(t, "sonarr", son).URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", ovLive(t, "radarr", rad).URL, radarrKey)
	_, body := ovGet(t, e)
	for _, k := range []string{sonarrKey, radarrKey} {
		if strings.Contains(body, k) {
			t.Errorf("answer contains an API key: %s", body)
		}
	}
}

func TestOverviewRunsAllFetchesOfAllInstancesInParallel(t *testing.T) {
	e := newEnv(t)
	for _, id := range []string{"tv1", "tv2"} {
		st := &ovState{lib: ovList(ovSeries(1, 1, "A", "2026-01-01T00:00:00Z")), allDelay: 300 * time.Millisecond}
		addInstance(t, e, id, "sonarr", id, ovLive(t, "sonarr", st).URL, sonarrKey)
	}
	start := time.Now()
	r, _ := ovGet(t, e)
	if elapsed := time.Since(start); elapsed > 900*time.Millisecond {
		t.Errorf("answer took %v, want parallel fetches well under 900 ms", elapsed)
	}
	if r.Totals.Series != 2 {
		t.Errorf("series = %d, want 2", r.Totals.Series)
	}
}

func TestOverviewSecondCallWithinLifetimeSkipsLibraryAndRootfolder(t *testing.T) {
	e := newEnv(t)
	son := &ovState{lib: ovList(ovSeries(5, 1, "A", "2026-01-01T00:00:00Z"))}
	rad := &ovState{lib: ovList(ovMovie(1, "M", "2026-02-01T00:00:00Z"))}
	su := ovLive(t, "sonarr", son)
	ru := ovLive(t, "radarr", rad)
	addInstance(t, e, "tv", "sonarr", "TV", su.URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", ru.URL, radarrKey)

	r1, _ := ovGet(t, e)
	r2, _ := ovGet(t, e)
	for _, c := range []struct {
		u    *upstream
		name string
		lib  string
	}{{su, "sonarr", "/api/v3/series"}, {ru, "radarr", "/api/v3/movie"}} {
		if n := ovCount(c.u, c.lib); n != 1 {
			t.Errorf("%s %s requested %d times, want 1", c.name, c.lib, n)
		}
		if n := ovCount(c.u, "/api/v3/rootfolder"); n != 1 {
			t.Errorf("%s rootfolder requested %d times, want 1", c.name, n)
		}
		for _, p := range []string{"/api/v3/system/status", "/api/v3/health", "/api/v3/queue/status"} {
			if n := ovCount(c.u, p); n != 2 {
				t.Errorf("%s %s requested %d times, want 2", c.name, p, n)
			}
		}
	}
	if r1.Totals != r2.Totals || !slices.Equal(r1.Latest, r2.Latest) || len(r2.Latest) != 2 {
		t.Errorf("second answer differs: %+v %v vs %+v %v", r1.Totals, r1.Latest, r2.Totals, r2.Latest)
	}
	if got := ovFind(t, r2, "tv"); got.Episodes != 5 || len(got.Disks) != 1 {
		t.Errorf("tv from cache = %+v", got)
	}
}

func TestOverviewServesOldNumbersAfterExpiryAndRefreshesOnceInTheBackground(t *testing.T) {
	api.SetOverviewTTL(t, 50*time.Millisecond)
	e := newEnv(t)
	st := &ovState{lib: ovList(ovSeries(10, 1, "A", "2026-01-01T00:00:00Z"))}
	u := ovLive(t, "sonarr", st)
	addInstance(t, e, "tv", "sonarr", "TV", u.URL, sonarrKey)

	r, _ := ovGet(t, e)
	if got := ovFind(t, r, "tv").Episodes; got != 10 {
		t.Fatalf("episodes = %d, want 10", got)
	}
	time.Sleep(150 * time.Millisecond)
	st.set(func(s *ovState) {
		s.lib = ovList(ovSeries(99, 1, "A", "2026-01-01T00:00:00Z"))
		s.libDelay = time.Second
	})

	start := time.Now()
	r, _ = ovGet(t, e)
	if elapsed := time.Since(start); elapsed > 500*time.Millisecond {
		t.Errorf("call after expiry took %v, want the old numbers at once", elapsed)
	}
	if got := ovFind(t, r, "tv").Episodes; got != 10 {
		t.Errorf("episodes after expiry = %d, want the old 10", got)
	}
	for range 3 {
		r, _ = ovGet(t, e)
		if got := ovFind(t, r, "tv").Episodes; got != 10 {
			t.Errorf("episodes during refresh = %d, want the old 10", got)
		}
	}
	if n := ovCount(u, "/api/v3/series"); n != 2 {
		t.Errorf("series requested %d times during one refresh, want 2", n)
	}

	deadline := time.Now().Add(3 * time.Second)
	got := 0
	for time.Now().Before(deadline) {
		r, _ = ovGet(t, e)
		if got = ovFind(t, r, "tv").Episodes; got == 99 {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if got != 99 {
		t.Errorf("episodes = %d after waiting, want the new 99", got)
	}
}

func TestOverviewDoesNotRefreshWithoutAClientCall(t *testing.T) {
	api.SetOverviewTTL(t, 50*time.Millisecond)
	e := newEnv(t)
	st := &ovState{lib: ovList(ovSeries(1, 1, "A", "2026-01-01T00:00:00Z"))}
	u := ovLive(t, "sonarr", st)
	addInstance(t, e, "tv", "sonarr", "TV", u.URL, sonarrKey)
	ovGet(t, e)
	time.Sleep(300 * time.Millisecond)
	if n := ovCount(u, "/api/v3/series"); n != 1 {
		t.Errorf("series requested %d times without a client call, want 1", n)
	}
	if n := ovCount(u, "/api/v3/system/status"); n != 1 {
		t.Errorf("status requested %d times without a client call, want 1", n)
	}
}

func TestOverviewDoesNotStoreFailures(t *testing.T) {
	e := newEnv(t)
	st := &ovState{lib: ovList(ovSeries(7, 1, "A", "2026-01-01T00:00:00Z")), code: http.StatusInternalServerError}
	addInstance(t, e, "tv", "sonarr", "TV", ovLive(t, "sonarr", st).URL, sonarrKey)

	r, _ := ovGet(t, e)
	if in := ovFind(t, r, "tv"); len(in.Errors) == 0 || in.Episodes != 0 {
		t.Fatalf("first answer = %+v, want an error and no episodes", in)
	}
	st.set(func(s *ovState) { s.code = 0 })
	r, _ = ovGet(t, e)
	in := ovFind(t, r, "tv")
	if len(in.Errors) != 0 || in.Episodes != 7 || len(r.Latest) != 1 {
		t.Errorf("second answer = %+v latest %v, want the numbers at once", in, r.Latest)
	}
}

func TestOverviewShowsNumbersOfTheNewUpstreamAfterTheUrlChanges(t *testing.T) {
	e := newEnv(t)
	oldU := ovLive(t, "sonarr", &ovState{lib: ovList(ovSeries(11, 1, "Old", "2026-01-01T00:00:00Z"))})
	newU := ovLive(t, "sonarr", &ovState{lib: ovList(ovSeries(22, 1, "New", "2026-01-01T00:00:00Z"))})
	addInstance(t, e, "tv", "sonarr", "TV", oldU.URL, sonarrKey)

	r, _ := ovGet(t, e)
	if got := ovFind(t, r, "tv").Episodes; got != 11 {
		t.Fatalf("episodes = %d, want 11", got)
	}
	e.want(e.do(http.MethodPut, "/api/instances/tv", updateJSON("sonarr", "TV", newU.URL, sonarrKey)), http.StatusNoContent)
	r, _ = ovGet(t, e)
	if got := ovFind(t, r, "tv").Episodes; got != 22 {
		t.Errorf("episodes after URL change = %d, want 22 from the new upstream", got)
	}
	if len(r.Latest) != 1 || r.Latest[0].Title != "New" {
		t.Errorf("latest = %v, want the title from the new upstream", r.Latest)
	}
}

func TestOverviewLogsFetchTimingPerFetchWithoutKeys(t *testing.T) {
	e := newEnv(t)
	st := &ovState{lib: ovList(ovSeries(1, 1, "A", "2026-01-01T00:00:00Z"))}
	addInstance(t, e, "tv", "sonarr", "TV", ovLive(t, "sonarr", st).URL, sonarrKey)
	ovGet(t, e)
	n := 0
	for _, line := range strings.Split(e.logs.String(), "\n") {
		if !strings.Contains(line, "fetch timing") || !strings.Contains(line, "tv") {
			continue
		}
		n++
		if !strings.Contains(line, "totalMs=") {
			t.Errorf("timing line without totalMs=: %s", line)
		}
	}
	if n < 5 {
		t.Errorf("%d fetch timing lines for tv, want at least 5 (one per fetch)\n%s", n, e.logs.String())
	}
}

func TestOverviewInstanceCarriesItsOwnNewestTitles(t *testing.T) {
	e := newEnv(t)
	son := &ovState{lib: ovList(
		ovSeries(1, 1, "T1", "2026-01-01T00:00:00Z"),
		ovSeries(1, 2, "T2", "2026-02-01T00:00:00Z"),
	)}
	rad := &ovState{lib: ovList(
		ovMovie(1, "M1", "2026-05-01T00:00:00Z"),
		ovMovie(2, "M2", "2026-04-01T00:00:00Z"),
		ovMovie(3, "M3", "2026-03-01T00:00:00Z"),
		ovMovie(4, "M4", "2026-03-02T00:00:00Z"),
		ovMovie(5, "M5", "2026-03-03T00:00:00Z"),
		ovMovie(6, "M6", "2026-03-04T00:00:00Z"),
	)}
	addInstance(t, e, "tv", "sonarr", "TV", ovLive(t, "sonarr", son).URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", ovLive(t, "radarr", rad).URL, radarrKey)

	r, _ := ovGet(t, e)
	got := map[string][]string{}
	for _, in := range r.Instances {
		got[in.ID] = ovLatestIDs(in.Latest)
	}
	if want := []string{"tv/sonarr/2/T2", "tv/sonarr/1/T1"}; !slices.Equal(got["tv"], want) {
		t.Errorf("tv latest = %v, want %v", got["tv"], want)
	}
	if len(got["movies"]) != 5 || got["movies"][0] != "movies/radarr/1/M1" {
		t.Errorf("movies latest = %v, want the 5 newest of this instance", got["movies"])
	}
}

func TestOverviewLatestCarriesPosterAndFanartVersions(t *testing.T) {
	e := newEnv(t)
	son := &ovState{lib: `[{"id":4,"title":"Show","added":"2026-01-01T00:00:00Z","images":[{"coverType":"poster","url":"/MediaCover/4/poster.jpg?lastWrite=638"},{"coverType":"fanart","url":"/MediaCover/4/fanart.jpg?lastWrite=639"}],"statistics":{}}]`}
	rad := &ovState{lib: `[{"id":2,"title":"Film","added":"2026-01-02T00:00:00Z","images":[{"coverType":"poster","url":"/MediaCover/2/poster.jpg?h=ab"},{"coverType":"fanart","url":"/MediaCover/2/fanart.jpg?h=x y"}],"statistics":{}}]`}
	addInstance(t, e, "tv", "sonarr", "TV", ovLive(t, "sonarr", son).URL, sonarrKey)
	addInstance(t, e, "movies", "radarr", "Movies", ovLive(t, "radarr", rad).URL, radarrKey)
	r, _ := ovGet(t, e)
	if len(r.Latest) != 2 {
		t.Fatalf("latest = %+v", r.Latest)
	}
	if l := r.Latest[0]; l.PosterVersion != "h=ab" || l.FanartVersion != "" {
		t.Errorf("movie versions = %q/%q, want h=ab and none", l.PosterVersion, l.FanartVersion)
	}
	if l := r.Latest[1]; l.PosterVersion != "lastWrite=638" || l.FanartVersion != "lastWrite=639" {
		t.Errorf("series versions = %q/%q", l.PosterVersion, l.FanartVersion)
	}
}
