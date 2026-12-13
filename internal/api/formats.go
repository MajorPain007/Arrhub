package api

import (
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

type appFormats struct {
	Instance  string `json:"instance"`
	Date      string `json:"date,omitempty"`
	Time      string `json:"time,omitempty"`
	WeekStart string `json:"weekStart,omitempty"`
}

type formatsView struct {
	config.Formats
	App *appFormats `json:"app"`
}

func (a *api) formats(w http.ResponseWriter, r *http.Request) {
	respond.JSON(w, http.StatusOK, formatsView{Formats: a.cfg.Formats(), App: a.appFormats(r)})
}

func (a *api) appFormats(r *http.Request) *appFormats {
	list := a.cfg.Instances()
	i := slices.IndexFunc(list, func(in config.Instance) bool { return in.Type == "sonarr" || in.Type == "radarr" })
	if i < 0 {
		return nil
	}
	in := list[i]
	var ui struct {
		ShortDateFormat string `json:"shortDateFormat"`
		TimeFormat      string `json:"timeFormat"`
		FirstDayOfWeek  *int   `json:"firstDayOfWeek"`
	}
	if a.getJSON(r.Context(), in, "api/v3/config/ui", "", &ui, "UI settings") != "" {
		return nil
	}
	out := &appFormats{Instance: in.ID}
	if slices.Contains(config.DateFormats, ui.ShortDateFormat) {
		out.Date = ui.ShortDateFormat
	}
	switch {
	case strings.Contains(ui.TimeFormat, "HH"):
		out.Time = "24h"
	case ui.TimeFormat != "":
		out.Time = "12h"
	}
	if ui.FirstDayOfWeek != nil && (*ui.FirstDayOfWeek == 0 || *ui.FirstDayOfWeek == 1) {
		out.WeekStart = []string{"sunday", "monday"}[*ui.FirstDayOfWeek]
	}
	return out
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
