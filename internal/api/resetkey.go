package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
	"github.com/MajorPain007/arrhub/internal/respond"
)

var (
	resetTimeout = 15 * time.Second
	resetPause   = 300 * time.Millisecond
)

var errKeyKept = errors.New("the app kept its API key: it is probably set by an environment variable of its container, change it there")

func (a *api) resetKey(w http.ResponseWriter, r *http.Request) {
	in, ok := a.cfg.Instance(r.PathValue("id"))
	if !ok {
		respond.Error(w, http.StatusNotFound, "instance "+r.PathValue("id")+" not found")
		return
	}
	if in.Type == "seerr" {
		respond.Error(w, http.StatusBadRequest, "arrhub cannot renew the API key of Seerr: renew it in Seerr itself")
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), resetTimeout)
	defer cancel()
	key, err := a.renewKey(ctx, in)
	if err != nil {
		a.log.Warn("API key not renewed", "instance", in.ID, "error", err)
		status := http.StatusBadGateway
		if errors.Is(err, errKeyKept) {
			status = http.StatusConflict
		}
		respond.Error(w, status, err.Error())
		return
	}
	adopted := false
	if key != "" && !in.FromEnv {
		in.APIKey = key
		if err := a.cfg.Update(in); err != nil {
			a.log.Error("renewed API key not saved", "instance", in.ID, "error", err)
		} else {
			adopted = true
		}
	}
	a.log.Info("API key renewed", "instance", in.ID, "adopted", adopted, "user", auth.User(r))
	respond.JSON(w, http.StatusOK, map[string]bool{"adopted": adopted})
}

func (a *api) renewKey(ctx context.Context, in config.Instance) (string, error) {
	if in.Type == "sabnzbd" {
		return a.answeredKey(a.proxy.Get(ctx, in, "api", "mode=config&name=set_apikey&output=json"))
	}
	base := "api/v3"
	if in.Type == "prowlarr" {
		base = "api/v1"
	}
	resp, err := a.proxy.Post(ctx, in, base+"/command", `{"name":"ResetApiKey"}`)
	if err != nil {
		return "", errors.New(proxy.Explain(err))
	}
	_ = resp.Body.Close()
	if resp.StatusCode/100 != 2 {
		return "", errors.New(statusProblem(resp))
	}
	outcome := errKeyKept
	for {
		resp, err := a.proxy.Get(ctx, in, base+"/system/status", "")
		if err == nil {
			_ = resp.Body.Close()
			if resp.StatusCode == http.StatusUnauthorized {
				break
			}
			outcome = errKeyKept
		} else if ctx.Err() == nil {
			outcome = errors.New(proxy.Explain(err))
		}
		select {
		case <-ctx.Done():
			return "", outcome
		case <-time.After(resetPause):
		}
	}
	open := in
	open.APIKey = ""
	key, _ := a.answeredKey(a.proxy.Get(ctx, open, "initialize.json", ""))
	return key, nil
}

func (a *api) answeredKey(resp *http.Response, err error) (string, error) {
	if err != nil {
		return "", errors.New(proxy.Explain(err))
	}
	defer func() { _ = resp.Body.Close() }()
	var body struct {
		APIKey string `json:"apiKey"`
	}
	if problem := statusProblem(resp); problem != "" {
		return "", errors.New(problem)
	}
	if json.NewDecoder(io.LimitReader(resp.Body, maxStatus)).Decode(&body) != nil || body.APIKey == "" {
		return "", errors.New("the app did not answer with a new API key")
	}
	return body.APIKey, nil
}
