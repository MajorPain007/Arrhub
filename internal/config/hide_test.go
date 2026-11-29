package config_test

import (
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func hideInstance(hideCalendar, hideDashboard bool) config.Instance {
	return config.Instance{ID: "kid", Type: "sonarr", Name: "Kid", URL: "http://x:8989", APIKey: "k", HideCalendar: hideCalendar, HideDashboard: hideDashboard}
}

func hideFile(t *testing.T, c *config.Config) string {
	t.Helper()
	raw, err := os.ReadFile(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestAddStoresHideFlagsAndKeepsThemAfterReload(t *testing.T) {
	for _, tt := range []struct{ cal, dash bool }{{true, false}, {false, true}, {true, true}, {false, false}} {
		dir := t.TempDir()
		c := mustLoad(t, dir)
		if err := c.Add(hideInstance(tt.cal, tt.dash)); err != nil {
			t.Fatal(err)
		}
		raw := hideFile(t, c)
		if got := strings.Contains(raw, `"hideCalendar"`); got != tt.cal {
			t.Errorf("cal=%v dash=%v: hideCalendar in file = %v: %s", tt.cal, tt.dash, got, raw)
		}
		if got := strings.Contains(raw, `"hideDashboard"`); got != tt.dash {
			t.Errorf("cal=%v dash=%v: hideDashboard in file = %v: %s", tt.cal, tt.dash, got, raw)
		}
		in, _ := find(mustLoad(t, dir), "kid")
		if in.HideCalendar != tt.cal || in.HideDashboard != tt.dash {
			t.Errorf("after reload HideCalendar/HideDashboard = %v/%v, want %v/%v", in.HideCalendar, in.HideDashboard, tt.cal, tt.dash)
		}
	}
}

func TestUpdateChangesHideFlagsAndDropsTheKeysWhenFalse(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Add(hideInstance(false, false)); err != nil {
		t.Fatal(err)
	}
	upd := hideInstance(true, true)
	upd.APIKey = ""
	if err := c.Update(upd); err != nil {
		t.Fatal(err)
	}
	in, _ := find(mustLoad(t, dir), "kid")
	if !in.HideCalendar || !in.HideDashboard {
		t.Fatalf("after Update HideCalendar/HideDashboard = %v/%v, want true/true", in.HideCalendar, in.HideDashboard)
	}
	upd.HideCalendar = false
	if err := c.Update(upd); err != nil {
		t.Fatal(err)
	}
	raw := hideFile(t, c)
	if strings.Contains(raw, `"hideCalendar"`) || !strings.Contains(raw, `"hideDashboard"`) {
		t.Errorf("file after clearing only hideCalendar: %s", raw)
	}
	upd.HideDashboard = false
	if err := c.Update(upd); err != nil {
		t.Fatal(err)
	}
	if raw := hideFile(t, c); strings.Contains(raw, "hide") {
		t.Errorf("file still has a hide key: %s", raw)
	}
	in, _ = find(mustLoad(t, dir), "kid")
	if in.HideCalendar || in.HideDashboard {
		t.Errorf("after clearing HideCalendar/HideDashboard = %v/%v, want false/false", in.HideCalendar, in.HideDashboard)
	}
}

func TestUpdateWithUnchangedHideFlagsDoesNotRewriteTheFile(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Add(hideInstance(true, false)); err != nil {
		t.Fatal(err)
	}
	before, err := os.Stat(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	upd := hideInstance(true, false)
	upd.APIKey = ""
	if err := c.Update(upd); err != nil {
		t.Fatal(err)
	}
	after, err := os.Stat(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	if !after.ModTime().Equal(before.ModTime()) {
		t.Error("an unchanged Update rewrote the file")
	}
}

func TestUpdateOfAnEnvInstanceWithHideFlagsStaysLocked(t *testing.T) {
	c := mustLoad(t, t.TempDir(), "ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL=http://x:8989", "ARRHUB_X_APIKEY=abc")
	err := c.Update(config.Instance{ID: "x", Type: "sonarr", Name: "x", URL: "http://x:8989", HideCalendar: true})
	if !errors.Is(err, config.ErrLocked) {
		t.Errorf("Update error = %v, want ErrLocked", err)
	}
	if in, _ := find(c, "x"); in.HideCalendar {
		t.Error("a locked instance was changed")
	}
}

func TestEnvHideFlags(t *testing.T) {
	tests := []struct {
		name           string
		env            []string
		cal, dashboard bool
	}{
		{"not set", nil, false, false},
		{"calendar false", []string{"ARRHUB_X_CALENDAR=false"}, true, false},
		{"calendar zero", []string{"ARRHUB_X_CALENDAR=0"}, true, false},
		{"calendar False", []string{"ARRHUB_X_CALENDAR=False"}, true, false},
		{"dashboard false", []string{"ARRHUB_X_DASHBOARD=false"}, false, true},
		{"dashboard zero", []string{"ARRHUB_X_DASHBOARD=0"}, false, true},
		{"both false", []string{"ARRHUB_X_CALENDAR=false", "ARRHUB_X_DASHBOARD=0"}, true, true},
		{"calendar true", []string{"ARRHUB_X_CALENDAR=true"}, false, false},
		{"calendar one", []string{"ARRHUB_X_CALENDAR=1"}, false, false},
		{"dashboard true", []string{"ARRHUB_X_DASHBOARD=true"}, false, false},
		{"calendar empty", []string{"ARRHUB_X_CALENDAR="}, false, false},
		{"dashboard empty", []string{"ARRHUB_X_DASHBOARD="}, false, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			kv := append([]string{"ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL=http://x:8989", "ARRHUB_X_APIKEY=abc"}, tt.env...)
			in, ok := find(mustLoad(t, t.TempDir(), kv...), "x")
			if !ok {
				t.Fatal("x not found")
			}
			if in.HideCalendar != tt.cal || in.HideDashboard != tt.dashboard {
				t.Errorf("HideCalendar/HideDashboard = %v/%v, want %v/%v", in.HideCalendar, in.HideDashboard, tt.cal, tt.dashboard)
			}
		})
	}
}

func TestEnvHideFlagsErrors(t *testing.T) {
	base := []string{"ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL=http://x:8989", "ARRHUB_X_APIKEY=abc"}
	tests := []struct {
		name string
		env  []string
		want []string
	}{
		{"calendar invalid", append(base[:3:3], "ARRHUB_X_CALENDAR=maybe"), []string{"ARRHUB_X_CALENDAR", "true", "false"}},
		{"dashboard invalid", append(base[:3:3], "ARRHUB_X_DASHBOARD=maybe"), []string{"ARRHUB_X_DASHBOARD", "true", "false"}},
		{"calendar without type", []string{"ARRHUB_X_CALENDAR=false", "ARRHUB_X_URL=http://x:8989", "ARRHUB_X_APIKEY=abc"}, []string{"ARRHUB_X_TYPE is missing"}},
		{"dashboard without type", []string{"ARRHUB_X_DASHBOARD=false"}, []string{"ARRHUB_X_DASHBOARD is set but ARRHUB_X_TYPE is missing"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := config.Load(envFor(t.TempDir(), tt.env...))
			if err == nil {
				t.Fatal("expected error")
			}
			for _, w := range tt.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("error does not contain %q: %v", w, err)
				}
			}
		})
	}
}
