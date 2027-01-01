package api

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
	"github.com/MajorPain007/arrhub/internal/respond"
)

type api struct {
	cfg   *config.Config
	proxy *proxy.Proxy
	log   *slog.Logger
}

type instanceView struct {
	ID     string `json:"id"`
	Type   string `json:"type"`
	Name   string `json:"name"`
	URL    string `json:"url"`
	Locked bool   `json:"locked"`
}

func New(cfg *config.Config, p *proxy.Proxy, log *slog.Logger) http.Handler {
	a := &api{cfg: cfg, proxy: p, log: log}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/instances", a.list)
	mux.HandleFunc("POST /api/instances", a.create)
	mux.HandleFunc("PUT /api/instances/{id}", a.update)
	mux.HandleFunc("DELETE /api/instances/{id}", a.delete)
	mux.HandleFunc("GET /api/instances/{id}/check", a.check)
	mux.HandleFunc("PUT /api/language", a.setLanguage)
	return mux
}

func (a *api) list(w http.ResponseWriter, _ *http.Request) {
	out := []instanceView{}
	for _, in := range a.cfg.Instances() {
		out = append(out, instanceView{in.ID, in.Type, in.Name, in.URL, in.FromEnv})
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
		respond.Coded(w, http.StatusConflict, "instance_exists", err.Error(), nil)
		return
	default:
		a.log.Error("instance change failed", "instance", id, "error", err)
	}
	respond.Error(w, code, err.Error())
}
