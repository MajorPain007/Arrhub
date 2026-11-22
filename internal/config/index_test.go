package config

import (
	"errors"
	"testing"
)

func TestStoredIndexIsMinusOneForLockedAndUnknownInstances(t *testing.T) {
	c, err := Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir(), "ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=http://x:8989", "ARRHUB_SONARR_APIKEY=k"})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	for id, want := range map[string]error{"sonarr": ErrLocked, "nope": ErrNotFound} {
		if i, err := c.storedIndex(id); i != -1 || !errors.Is(err, want) {
			t.Errorf("storedIndex(%q) = %d, %v, want -1 and %v", id, i, err, want)
		}
	}
}
