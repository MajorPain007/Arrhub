//go:build integration

package testenv

import (
	"encoding/json"
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestEveryBorrowedTextExistsInAnApp(t *testing.T) {
	known := map[string]bool{}
	for _, i := range instances {
		base := map[string]string{"sonarr": "/api/v3/", "radarr": "/api/v3/", "prowlarr": "/api/v1/"}[i.id]
		if base == "" {
			continue
		}
		res := fetch(t, http.DefaultClient, http.MethodGet, i.url+base+"localization", nil, http.Header{"X-Api-Key": {i.key}})
		var texts map[string]any
		if err := json.Unmarshal(res.body, &texts); err != nil {
			t.Fatalf("%s: %v", i.id, err)
		}
		for _, name := range []string{"strings", "Strings"} {
			if inner, ok := texts[name].(map[string]any); ok {
				texts = inner
			}
		}
		for key := range texts {
			known[key] = true
		}
	}
	source, err := os.ReadFile("../web/src/lang/apps.ts")
	if err != nil {
		t.Fatal(err)
	}
	lines := regexp.MustCompile(`(?m)^  '([^']+)': '([^']+)',$`).FindAllStringSubmatch(string(source), -1)
	if len(lines) < 1000 {
		t.Fatalf("only %d borrowed texts found in apps.ts", len(lines))
	}
	for _, line := range lines {
		for _, key := range strings.Split(line[2], "|") {
			if !known[key] {
				t.Errorf("%s: no app has the text %s", line[1], key)
			}
		}
	}
}
