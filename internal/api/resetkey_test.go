package api_test

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/api"
	"github.com/MajorPain007/arrhub/internal/config"
)

type keyApp struct {
	base  string
	login bool
	keeps bool
	reset atomic.Bool
}

func (k *keyApp) serve(w http.ResponseWriter, r *http.Request) {
	key := r.Header.Get("X-Api-Key")
	w.Header().Set("Content-Type", "application/json")
	switch {
	case r.URL.Path == "/initialize.json":
		if k.login {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if key != "" {
			http.Error(w, "asked with a key", http.StatusTeapot)
			return
		}
		_, _ = io.WriteString(w, `{"apiKey":"`+newKey+`"}`)
	case k.reset.Load() && key != newKey || key == "":
		w.WriteHeader(http.StatusUnauthorized)
	case r.Method == http.MethodPost && r.URL.Path == "/"+k.base+"/command":
		b, _ := io.ReadAll(r.Body)
		if string(b) != `{"name":"ResetApiKey"}` || r.Header.Get("Content-Type") != "application/json" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		k.reset.Store(!k.keeps)
		w.WriteHeader(http.StatusCreated)
	case r.URL.Path == "/"+k.base+"/system/status":
		_, _ = io.WriteString(w, `{"version":"1"}`)
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

func adopted(t *testing.T, e *env, id string) bool {
	t.Helper()
	rec := e.do(http.MethodPost, "/api/instances/"+id+"/resetkey", "")
	e.want(rec, http.StatusOK)
	var out map[string]bool
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || len(out) != 1 {
		t.Fatalf("body = %s", rec.Body)
	}
	return out["adopted"]
}

func storedKey(t *testing.T, e *env, id string) string {
	t.Helper()
	in, ok := e.cfg.Instance(id)
	if !ok {
		t.Fatal("instance is gone")
	}
	return in.APIKey
}

func TestResetKeyIsAdoptedForStoredInstances(t *testing.T) {
	for typ, base := range map[string]string{"sonarr": "api/v3", "radarr": "api/v3", "prowlarr": "api/v1"} {
		t.Run(typ, func(t *testing.T) {
			app := &keyApp{base: base}
			e := newEnv(t)
			if err := e.cfg.Add(config.Instance{ID: "x", Type: typ, Name: "X", Short: "XX", URL: newUpstream(t, app.serve).URL, APIKey: sonarrKey, HideCalendar: true}); err != nil {
				t.Fatal(err)
			}
			if !adopted(t, e, "x") || storedKey(t, e, "x") != newKey {
				t.Error("the new key was not stored")
			}
			if in, _ := e.cfg.Instance("x"); in.Name != "X" || in.Short != "XX" || !in.HideCalendar {
				t.Errorf("other fields changed: %+v", in)
			}
		})
	}
}

func TestResetKeyOfAnAppWithLoginIsNotAdopted(t *testing.T) {
	app := &keyApp{base: "api/v3", login: true}
	e := newEnv(t)
	if err := e.cfg.Add(config.Instance{ID: "x", Type: "sonarr", URL: newUpstream(t, app.serve).URL, APIKey: sonarrKey}); err != nil {
		t.Fatal(err)
	}
	if adopted(t, e, "x") || storedKey(t, e, "x") != sonarrKey {
		t.Error("arrhub claims to know the new key")
	}
}

func TestResetKeyOfAnEnvInstanceIsNotAdopted(t *testing.T) {
	app := &keyApp{base: "api/v3"}
	e := newEnv(t, "ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL="+newUpstream(t, app.serve).URL, "ARRHUB_X_APIKEY="+sonarrKey)
	if adopted(t, e, "x") || !app.reset.Load() || storedKey(t, e, "x") != sonarrKey {
		t.Error("want the key renewed in the app and unchanged in arrhub")
	}
}

func TestResetKeySaysWhenTheAppKeepsItsKey(t *testing.T) {
	api.SetResetTimeout(t, 500*time.Millisecond)
	app := &keyApp{base: "api/v3", keeps: true}
	e := newEnv(t, "ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL="+newUpstream(t, app.serve).URL, "ARRHUB_X_APIKEY="+sonarrKey)
	msg := e.wantError(e.do(http.MethodPost, "/api/instances/x/resetkey", ""), http.StatusConflict)
	if !strings.Contains(msg, "environment variable") {
		t.Errorf("error = %q", msg)
	}
}

func TestResetKeyOfSabnzbdUsesTheAnswer(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		if q := r.URL.Query(); r.URL.Path != "/api" || q.Get("mode") != "config" || q.Get("name") != "set_apikey" || q.Get("apikey") != sabKey {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		_, _ = io.WriteString(w, `{"apikey": "`+newKey+`"}`)
	})
	e := newEnv(t)
	if err := e.cfg.Add(config.Instance{ID: "sab", Type: "sabnzbd", URL: u.URL, APIKey: sabKey}); err != nil {
		t.Fatal(err)
	}
	if !adopted(t, e, "sab") || storedKey(t, e, "sab") != newKey {
		t.Error("the new key was not stored")
	}
}

func TestResetKeyFailures(t *testing.T) {
	e := newEnv(t, "ARRHUB_GONE_TYPE=sonarr", "ARRHUB_GONE_URL="+closedURL(t), "ARRHUB_GONE_APIKEY="+sonarrKey,
		"ARRHUB_NO_TYPE=radarr", "ARRHUB_NO_URL="+newUpstream(t, unauthorizedHandler).URL, "ARRHUB_NO_APIKEY="+radarrKey,
		"ARRHUB_SAB_TYPE=sabnzbd", "ARRHUB_SAB_URL="+newUpstream(t, versionHandler).URL, "ARRHUB_SAB_APIKEY="+sabKey,
		"ARRHUB_SEERR_TYPE=seerr", "ARRHUB_SEERR_URL="+closedURL(t), "ARRHUB_SEERR_APIKEY="+seerrKey)
	for id, want := range map[string]int{"gone": http.StatusBadGateway, "no": http.StatusBadGateway, "sab": http.StatusBadGateway, "seerr": http.StatusBadRequest, "nope": http.StatusNotFound} {
		e.wantError(e.do(http.MethodPost, "/api/instances/"+id+"/resetkey", ""), want)
	}
}
