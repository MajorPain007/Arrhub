package api

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"sync"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const textsName = "texts.json"

var (
	textPaths   = map[string]string{"sonarr": "api/v3/", "radarr": "api/v3/", "prowlarr": "api/v1/"}
	languageIDs = map[string]float64{"en": 1, "de": 4}
)

type appTexts map[string]map[string]string

func (a *api) texts(w http.ResponseWriter, r *http.Request) {
	lang := a.cfg.Language()
	fresh := a.freshTexts(r.Context(), lang)
	a.textsMu.Lock()
	defer a.textsMu.Unlock()
	path := filepath.Join(a.cfg.Dir, textsName)
	all := map[string]appTexts{}
	b, err := os.ReadFile(path)
	if err == nil {
		err = json.Unmarshal(b, &all)
	}
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		a.log.Warn("texts of the apps unreadable, they are fetched again", "file", path, "error", err)
	}
	kept := all[lang]
	if kept == nil {
		kept = appTexts{}
	}
	changed := false
	for app, texts := range fresh {
		if !maps.Equal(kept[app], texts) {
			kept[app], changed = texts, true
		}
	}
	if changed {
		all[lang] = kept
		b, err := json.Marshal(all)
		if err == nil {
			err = config.WriteAtomic(path, b)
		}
		if err != nil {
			a.log.Error("cannot keep the texts of the apps", "file", path, "error", err)
		}
	}
	respond.JSON(w, http.StatusOK, kept)
}

func (a *api) freshTexts(ctx context.Context, lang string) appTexts {
	instances := a.cfg.Instances()
	found := make([]map[string]string, len(instances))
	var wg sync.WaitGroup
	for i, in := range instances {
		base, ok := textPaths[in.Type]
		if !ok || lang == "" {
			continue
		}
		wg.Go(func() {
			var ui struct {
				Language any `json:"uiLanguage"`
			}
			if a.getJSON(ctx, in, base+"config/ui", "", &ui, "settings object") != "" || ui.Language != any(lang) && ui.Language != any(languageIDs[lang]) {
				return
			}
			var raw json.RawMessage
			if a.getJSON(ctx, in, base+"localization", "", &raw, "list of texts") != "" {
				return
			}
			var wrapped struct {
				Strings map[string]string `json:"strings"`
			}
			texts := map[string]string{}
			if json.Unmarshal(raw, &wrapped) == nil && len(wrapped.Strings) > 0 {
				texts = wrapped.Strings
			} else if json.Unmarshal(raw, &texts) != nil {
				return
			}
			found[i] = texts
		})
	}
	wg.Wait()
	out := appTexts{}
	for i, in := range instances {
		if len(found[i]) > 0 && out[in.Type] == nil {
			out[in.Type] = found[i]
		}
	}
	return out
}
