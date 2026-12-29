package api

import (
	"errors"
	"net/http"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

func (a *api) setLanguage(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Language string `json:"language"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	err := a.cfg.SetLanguage(req.Language)
	switch {
	case errors.Is(err, config.ErrInvalid):
		respond.Error(w, http.StatusBadRequest, err.Error())
	case err != nil:
		respond.Error(w, http.StatusInternalServerError, err.Error())
	default:
		a.log.Info("language saved", "language", req.Language, "user", auth.User(r))
		w.WriteHeader(http.StatusNoContent)
	}
}
