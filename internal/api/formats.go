package api

import (
	"errors"
	"net/http"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

func (a *api) formats(w http.ResponseWriter, _ *http.Request) {
	respond.JSON(w, http.StatusOK, a.cfg.Formats())
}

func (a *api) setFormats(w http.ResponseWriter, r *http.Request) {
	var f config.Formats
	if !respond.Decode(w, r, &f) {
		return
	}
	err := a.cfg.SetFormats(f)
	switch {
	case errors.Is(err, config.ErrInvalid):
		respond.Error(w, http.StatusBadRequest, err.Error())
	case err != nil:
		respond.Error(w, http.StatusInternalServerError, err.Error())
	default:
		a.log.Info("formats saved", "date", f.Date, "time", f.Time, "decimal", f.Decimal, "weekStart", f.WeekStart, "user", auth.User(r))
		w.WriteHeader(http.StatusNoContent)
	}
}
