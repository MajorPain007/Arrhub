package api_test

import (
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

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

type ovReply struct {
	Instances []ovInstance `json:"instances"`
	Totals    ovTotals     `json:"totals"`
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
	}))
}

func ovRadarr(t *testing.T) *upstream {
	return newUpstream(t, ovRoutes(map[string]string{
		"/api/v3/system/status": `{"version":"5.1.0"}`,
		"/api/v3/health":        `[]`,
		"/api/v3/queue/status":  `{"totalCount":2}`,
		"/api/v3/rootfolder":    `[{"path":"/movies","freeSpace":456}]`,
		"/api/v3/movie":         ovRadarrMovies,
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

	wantSon := []string{"GET /api/v3/health", "GET /api/v3/queue/status", "GET /api/v3/rootfolder", "GET /api/v3/series", "GET /api/v3/system/status"}
	if got := ovPaths(son); !slices.Equal(got, wantSon) {
		t.Errorf("sonarr requests = %v, want %v", got, wantSon)
	}
	wantRad := []string{"GET /api/v3/health", "GET /api/v3/movie", "GET /api/v3/queue/status", "GET /api/v3/rootfolder", "GET /api/v3/system/status"}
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
