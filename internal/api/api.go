package api

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/netip"
	"sync"
	"time"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	probeTimeout = 10 * time.Second
	fetchTimeout = 4 * time.Second
	latestCount  = 5
	maxStatus    = 1 << 20
	proxyHint    = "Requests reach arrhub from %s, an address in a Docker network, and ARRHUB_TRUSTED_PROXIES is not set. If a reverse proxy forwards them, all clients share its address and one failure counter: set ARRHUB_TRUSTED_PROXIES to the proxy network, see Reverse proxy in the README."
)

var (
	overviewTTL    = 5 * time.Minute
	historyTimeout = 15 * time.Second
	historyTTL     = time.Minute
)

var dockerNet = netip.MustParsePrefix("172.16.0.0/12")

//go:embed openapi.json
var openapi []byte

var statusRequests = map[string]struct{ path, query string }{
	"sonarr":   {"api/v3/system/status", ""},
	"radarr":   {"api/v3/system/status", ""},
	"prowlarr": {"api/v1/system/status", ""},
	"seerr":    {"api/v1/status", ""},
	"sabnzbd":  {"api", "mode=version&output=json"},
}

type api struct {
	cfg           *config.Config
	proxy         *proxy.Proxy
	locks         func() []auth.Lock
	sender        func(*http.Request) string
	rejectedHosts func() []string
	log           *slog.Logger
	version       string
	slowMu        sync.Mutex
	slow          map[string]ovSlow
	histMu        sync.Mutex
	hist          map[string]historyResult
	histFill      map[string]chan struct{}
	clientLog     clientLog
}

type instanceView struct {
	ID     string `json:"id"`
	Type   string `json:"type"`
	Name   string `json:"name"`
	Short  string `json:"short"`
	URL    string `json:"url"`
	Source string `json:"source"`
	Locked bool   `json:"locked"`

	HideCalendar  bool `json:"hideCalendar"`
	HideDashboard bool `json:"hideDashboard"`
}

type instanceDiag struct {
	ID         string `json:"id"`
	Type       string `json:"type"`
	Name       string `json:"name"`
	Reachable  bool   `json:"reachable"`
	Version    string `json:"version"`
	ResponseMs int64  `json:"responseMs"`
	Error      string `json:"error"`
	Detail     string `json:"detail"`
}

func New(cfg *config.Config, p *proxy.Proxy, locks func() []auth.Lock, sender func(*http.Request) string, rejectedHosts func() []string, log *slog.Logger, version string) http.Handler {
	a := &api{cfg: cfg, proxy: p, locks: locks, sender: sender, rejectedHosts: rejectedHosts, log: log, version: version, slow: map[string]ovSlow{}, hist: map[string]historyResult{}, histFill: map[string]chan struct{}{}}
	a.openClientLog()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/instances", a.list)
	mux.HandleFunc("POST /api/instances", a.create)
	mux.HandleFunc("PUT /api/instances/{id}", a.update)
	mux.HandleFunc("DELETE /api/instances/{id}", a.delete)
	mux.HandleFunc("POST /api/instances/{id}/resetkey", a.resetKey)
	mux.HandleFunc("GET /api/diag", a.diag)
	mux.HandleFunc("GET /api/diagnostics/clientlog", a.listClientLog)
	mux.HandleFunc("POST /api/diagnostics/clientlog", a.addClientLog)
	mux.HandleFunc("DELETE /api/diagnostics/clientlog", a.clearClientLog)
	mux.HandleFunc("GET /api/activity/queue", a.queue)
	mux.HandleFunc("GET /api/activity/history", a.history)
	mux.HandleFunc("GET /api/calendar", a.calendar)
	mux.HandleFunc("GET /api/overview", a.overview)
	mux.HandleFunc("GET /api/widget", a.widget)
	mux.HandleFunc("GET /api/overview/layout", a.layout)
	mux.HandleFunc("PUT /api/overview/layout", a.setLayout)
	mux.HandleFunc("GET /api/settings/formats", a.formats)
	mux.HandleFunc("PUT /api/settings/formats", a.setFormats)
	mux.HandleFunc("GET /api/openapi.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(openapi)
	})
	return mux
}

func (a *api) list(w http.ResponseWriter, _ *http.Request) {
	out := []instanceView{}
	for _, in := range a.cfg.Instances() {
		v := instanceView{ID: in.ID, Type: in.Type, Name: in.Name, Short: in.Short, URL: in.URL, Source: "file", Locked: in.FromEnv, HideCalendar: in.HideCalendar, HideDashboard: in.HideDashboard}
		if in.FromEnv {
			v.Source = "env"
		}
		out = append(out, v)
	}
	respond.JSON(w, http.StatusOK, out)
}

func (a *api) create(w http.ResponseWriter, r *http.Request) {
	var in config.Instance
	if respond.Decode(w, r, &in) {
		a.done(w, r, "instance added", in.ID, a.cfg.Add(in))
	}
}

func (a *api) update(w http.ResponseWriter, r *http.Request) {
	var in config.Instance
	if respond.Decode(w, r, &in) {
		in.ID = r.PathValue("id")
		a.done(w, r, "instance changed", in.ID, a.cfg.Update(in))
	}
}

func (a *api) delete(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	a.done(w, r, "instance deleted", id, a.cfg.Delete(id))
}

func (a *api) done(w http.ResponseWriter, r *http.Request, msg, id string, err error) {
	if err == nil {
		a.log.Info(msg, "instance", id, "user", auth.User(r))
		w.WriteHeader(http.StatusNoContent)
		return
	}
	code := http.StatusInternalServerError
	switch {
	case errors.Is(err, config.ErrInvalid):
		code = http.StatusBadRequest
	case errors.Is(err, config.ErrLocked):
		code = http.StatusForbidden
	case errors.Is(err, config.ErrNotFound):
		code = http.StatusNotFound
	case errors.Is(err, config.ErrExists):
		code = http.StatusConflict
	default:
		a.log.Error("instance change failed", "instance", id, "error", err)
	}
	respond.Error(w, code, err.Error())
}

func (a *api) diag(w http.ResponseWriter, r *http.Request) {
	instances := a.cfg.Instances()
	checks := make([]instanceDiag, len(instances))
	var wg sync.WaitGroup
	for i, in := range instances {
		wg.Go(func() { checks[i] = a.probe(r.Context(), in) })
	}
	wg.Wait()
	if auth.ReadOnly(r) {
		respond.JSON(w, http.StatusOK, struct {
			Version   string         `json:"version"`
			Instances []instanceDiag `json:"instances"`
		}{a.version, checks})
		return
	}
	ap, _ := netip.ParseAddrPort(r.RemoteAddr)
	peer := ap.Addr().Unmap()
	notices := append([]string{}, a.cfg.Notices...)
	if len(a.cfg.TrustedProxies) == 0 && dockerNet.Contains(peer) {
		notices = append(notices, fmt.Sprintf(proxyHint, peer))
	}
	for _, h := range a.rejectedHosts() {
		notices = append(notices, fmt.Sprintf("requests for the host name %q were rejected; if arrhub should answer to it, add it to ARRHUB_HOSTS and restart arrhub", h))
	}
	trusted := []string{}
	for _, p := range a.cfg.TrustedProxies {
		trusted = append(trusted, p.String())
	}
	type client struct {
		Address string `json:"address"`
		Peer    string `json:"peer"`
	}
	respond.JSON(w, http.StatusOK, struct {
		Version        string         `json:"version"`
		LoginMode      string         `json:"loginMode"`
		ConfigPath     string         `json:"configPath"`
		Notices        []string       `json:"notices"`
		Instances      []instanceDiag `json:"instances"`
		Locks          []auth.Lock    `json:"locks"`
		Client         client         `json:"client"`
		TrustedProxies []string       `json:"trustedProxies"`
	}{a.version, a.cfg.Auth().Mode, a.cfg.Path(), notices, checks, a.locks(), client{a.sender(r), peer.String()}, trusted})
}

func statusProblem(resp *http.Response) string {
	switch {
	case resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden:
		return "the app rejected the API key, check the API key"
	case resp.StatusCode == http.StatusNotFound:
		return "the app does not know this address, check the URL base (for example /sonarr) and the type"
	case resp.StatusCode != http.StatusOK:
		return "the app answered HTTP " + resp.Status + ", check its log"
	}
	return ""
}

func (a *api) probe(ctx context.Context, in config.Instance) instanceDiag {
	d := instanceDiag{ID: in.ID, Type: in.Type, Name: in.Name}
	ctx, cancel := context.WithTimeout(ctx, probeTimeout)
	defer cancel()
	req := statusRequests[in.Type]
	start := time.Now()
	resp, err := a.proxy.Get(ctx, in, req.path, req.query)
	d.ResponseMs = time.Since(start).Milliseconds()
	if err != nil {
		d.Error, d.Detail = proxy.Explain(err), err.Error()
	} else {
		defer func() { _ = resp.Body.Close() }()
		var body struct {
			Version string `json:"version"`
		}
		d.Detail, d.Error = "HTTP "+resp.Status, statusProblem(resp)
		switch {
		case d.Error != "":
		case json.NewDecoder(io.LimitReader(resp.Body, maxStatus)).Decode(&body) != nil || body.Version == "":
			d.Error, d.Detail = "the answer contains no version, check the type and the URL including its base path", d.Detail+", Content-Type "+resp.Header.Get("Content-Type")
		default:
			d.Reachable, d.Version, d.Detail = true, body.Version, ""
		}
	}
	if !d.Reachable {
		a.log.Warn("instance check failed", "instance", in.ID, "error", d.Error, "detail", d.Detail)
	}
	return d
}
