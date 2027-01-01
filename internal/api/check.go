package api

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	checkTimeout = 10 * time.Second
	maxAnswer    = 8 << 20
)

type checkResult struct {
	Version  string `json:"version"`
	Errors   int    `json:"errors"`
	Warnings int    `json:"warnings"`
	respond.Problem
}

func apiBase(typ string) string {
	if typ == "prowlarr" {
		return "api/v1/"
	}
	return "api/v3/"
}

func (a *api) check(w http.ResponseWriter, r *http.Request) {
	in, ok := a.cfg.Instance(r.PathValue("id"))
	if !ok {
		respond.Error(w, http.StatusNotFound, config.ErrNotFound.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), checkTimeout)
	defer cancel()
	var out checkResult
	if err := a.look(ctx, in, &out); err != nil {
		out.Problem = problemOf(err)
		if r.Context().Err() == nil {
			a.log.Warn("instance check failed", "instance", in.ID, "error", err)
		}
	}
	respond.JSON(w, http.StatusOK, out)
}

func (a *api) look(ctx context.Context, in config.Instance, out *checkResult) error {
	var status struct {
		Version string `json:"version"`
		Queue   struct {
			Version string `json:"version"`
		} `json:"queue"`
	}
	path, query := apiBase(in.Type)+"system/status", ""
	if in.Type == "sabnzbd" {
		path, query = "api", "mode=queue&limit=1&output=json"
	}
	if err := a.ask(ctx, in, http.MethodGet, path, query, "", &status); err != nil {
		return err
	}
	out.Version = cmp.Or(status.Version, status.Queue.Version)
	if out.Version == "" {
		return respond.Problem{Text: "the answer contains no version, check the type and the URL including its base path", Code: "app_strange"}
	}
	if in.Type == "sabnzbd" {
		return nil
	}
	var health []struct {
		Type string `json:"type"`
	}
	if err := a.ask(ctx, in, http.MethodGet, apiBase(in.Type)+"health", "", "", &health); err != nil {
		return err
	}
	for _, h := range health {
		switch h.Type {
		case "error":
			out.Errors++
		case "warning":
			out.Warnings++
		}
	}
	return nil
}

func (a *api) ask(ctx context.Context, in config.Instance, method, path, query, body string, answer any) error {
	var send io.Reader
	if body != "" {
		send = strings.NewReader(body)
	}
	resp, err := a.proxy.Send(ctx, in, method, path, query, send)
	if err != nil {
		return proxy.Explain(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if err := statusProblem(resp); err != nil {
		return err
	}
	if json.NewDecoder(io.LimitReader(resp.Body, maxAnswer)).Decode(answer) != nil {
		return respond.Problem{Text: "the app did not answer with JSON, check the type and the URL including its base path", Code: "app_strange"}
	}
	return nil
}

func problemOf(err error) respond.Problem {
	p, ok := errors.AsType[respond.Problem](err)
	if !ok {
		p.Text = err.Error()
	}
	return p
}

func statusProblem(resp *http.Response) error {
	switch {
	case resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden:
		return respond.Problem{Text: "the app rejected the API key, check the API key", Code: "app_key"}
	case resp.StatusCode == http.StatusNotFound:
		return respond.Problem{Text: "the app does not know this address, check the URL base (for example /sonarr) and the type", Code: "app_unknown"}
	case resp.StatusCode >= http.StatusMultipleChoices:
		return respond.Problem{Text: "the app answered HTTP " + resp.Status + ", check its log", Code: "app_status", Args: map[string]string{"status": resp.Status}}
	}
	return nil
}
