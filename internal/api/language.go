package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

var languageNames = map[string]string{"en": "English", "de": "German"}

type failure struct {
	Name string `json:"name"`
	respond.Problem
}

func (a *api) setLanguage(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Language string `json:"language"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	err := a.cfg.SetLanguage(req.Language)
	switch {
	case errors.Is(err, config.ErrInvalidLanguage):
		respond.Error(w, http.StatusBadRequest, err.Error())
		return
	case err != nil:
		respond.Error(w, http.StatusInternalServerError, err.Error())
		return
	}
	a.log.Info("language saved", "language", req.Language, "user", auth.User(r))
	respond.JSON(w, http.StatusOK, map[string][]failure{"failed": a.setAppLanguages(r.Context(), req.Language)})
}

func (a *api) setAppLanguages(ctx context.Context, lang string) []failure {
	ctx, cancel := context.WithTimeout(ctx, checkTimeout)
	defer cancel()
	instances := a.cfg.Instances()
	errs := make([]error, len(instances))
	var wg sync.WaitGroup
	for i, in := range instances {
		wg.Go(func() { errs[i] = a.setAppLanguage(ctx, in, lang) })
	}
	wg.Wait()
	failed := []failure{}
	for i, err := range errs {
		if err != nil {
			a.log.Warn("language of the app not changed", "instance", instances[i].ID, "error", err)
			failed = append(failed, failure{instances[i].Name, problemOf(err)})
		}
	}
	return failed
}

func (a *api) setAppLanguage(ctx context.Context, in config.Instance, lang string) error {
	if in.Type == "sabnzbd" {
		var saved json.RawMessage
		return a.ask(ctx, in, http.MethodGet, "api", "output=json&mode=set_config&section=misc&keyword=language&value="+url.QueryEscape(lang), "", &saved)
	}
	path := apiBase(in.Type) + "config/ui"
	var ui map[string]json.RawMessage
	if err := a.ask(ctx, in, http.MethodGet, path, "", "", &ui); err != nil {
		return err
	}
	want, err := a.languageValue(ctx, in, lang)
	if err != nil || string(ui["uiLanguage"]) == want {
		return err
	}
	ui["uiLanguage"] = json.RawMessage(want)
	body, err := json.Marshal(ui)
	if err != nil {
		return err
	}
	return a.ask(ctx, in, http.MethodPut, path+"/"+string(ui["id"]), "", string(body), &ui)
}

func (a *api) languageValue(ctx context.Context, in config.Instance, lang string) (string, error) {
	if in.Type == "prowlarr" {
		return `"` + lang + `"`, nil
	}
	var offered []struct {
		ID   int    `json:"id"`
		Name string `json:"name"`
	}
	if err := a.ask(ctx, in, http.MethodGet, apiBase(in.Type)+"language", "", "", &offered); err != nil {
		return "", err
	}
	for _, l := range offered {
		if strings.EqualFold(l.Name, languageNames[lang]) {
			return fmt.Sprint(l.ID), nil
		}
	}
	return "", respond.Problem{Text: "the app does not offer " + languageNames[lang], Code: "app_language"}
}
