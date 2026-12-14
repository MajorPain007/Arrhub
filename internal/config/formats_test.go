package config_test

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestDateFormatsListsTheSupportedPatterns(t *testing.T) {
	want := []string{"DD.MM.YYYY", "YYYY-MM-DD", "MM/DD/YYYY", "MM/D/YYYY", "DD/MM/YYYY", "DD-MM-YYYY", "DD MMM YYYY", "MMM D YYYY"}
	if !slices.Equal(config.DateFormats, want) {
		t.Errorf("DateFormats = %v, want %v", config.DateFormats, want)
	}
}

func TestFormatsDefaultToEmptyAndReadingNeverWritesTheFile(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if got := c.Formats(); got != (config.Formats{}) {
		t.Errorf("Formats = %+v, want all empty", got)
	}
	b, err := json.Marshal(c.Formats())
	if err != nil {
		t.Fatal(err)
	}
	if string(b) != `{"date":"","time":"","decimal":"","weekStart":""}` {
		t.Errorf("JSON = %s", b)
	}
	_ = mustLoad(t, dir).Formats()
	if names := entries(t, dir); len(names) != 0 {
		t.Errorf("directory has %v after reading, want nothing", names)
	}

	p := writeFixture(t, dir, fixtureFile)
	before, _ := os.ReadFile(p)
	c = mustLoad(t, dir)
	_ = c.Formats()
	after, _ := os.ReadFile(p)
	if string(before) != string(after) {
		t.Errorf("file changed by reading: %q", after)
	}
}

func TestSetFormatsPersistsUnderFormatsAndSurvivesReload(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	want := config.Formats{Date: "DD.MM.YYYY", Time: "24h", Decimal: "comma", WeekStart: "monday"}
	if err := c.SetFormats(want); err != nil {
		t.Fatalf("SetFormats: %v", err)
	}
	if got := c.Formats(); got != want {
		t.Errorf("Formats = %+v, want %+v", got, want)
	}
	if got := mustLoad(t, dir).Formats(); got != want {
		t.Errorf("reloaded Formats = %+v, want %+v", got, want)
	}
	b, err := os.ReadFile(filepath.Join(dir, config.FileName))
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	if err := json.Unmarshal(b, &doc); err != nil {
		t.Fatalf("arrhub.json is not valid JSON: %v", err)
	}
	f, _ := doc["formats"].(map[string]any)
	if f["date"] != "DD.MM.YYYY" || f["time"] != "24h" || f["decimal"] != "comma" || f["weekStart"] != "monday" {
		t.Errorf("formats in file = %v", f)
	}
}

func TestSetFormatsAcceptsEveryAllowedValue(t *testing.T) {
	c := mustLoad(t, t.TempDir())
	for _, d := range append([]string{""}, config.DateFormats...) {
		if err := c.SetFormats(config.Formats{Date: d}); err != nil {
			t.Errorf("date %q: %v", d, err)
		}
	}
	for _, v := range []string{"", "24h", "12h"} {
		if err := c.SetFormats(config.Formats{Time: v}); err != nil {
			t.Errorf("time %q: %v", v, err)
		}
	}
	for _, v := range []string{"", "comma", "point"} {
		if err := c.SetFormats(config.Formats{Decimal: v}); err != nil {
			t.Errorf("decimal %q: %v", v, err)
		}
	}
	for _, v := range []string{"", "monday", "sunday"} {
		if err := c.SetFormats(config.Formats{WeekStart: v}); err != nil {
			t.Errorf("weekStart %q: %v", v, err)
		}
	}
}

func TestSetFormatsEmptyValuesResetToTheDefault(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.SetFormats(config.Formats{Date: "YYYY-MM-DD", Time: "12h", Decimal: "point", WeekStart: "sunday"}); err != nil {
		t.Fatal(err)
	}
	if err := c.SetFormats(config.Formats{}); err != nil {
		t.Fatal(err)
	}
	if got := mustLoad(t, dir).Formats(); got != (config.Formats{}) {
		t.Errorf("reloaded Formats = %+v, want all empty", got)
	}
}

func TestSetFormatsRejectsInvalidValuesAndStoresNothing(t *testing.T) {
	cases := []struct {
		name  string
		f     config.Formats
		field string
		value string
	}{
		{"date unknown", config.Formats{Date: "YY/MM/DD"}, "date", "YY/MM/DD"},
		{"date lowercase", config.Formats{Date: "dd.mm.yyyy"}, "date", "dd.mm.yyyy"},
		{"time unknown", config.Formats{Time: "36h"}, "time", "36h"},
		{"decimal unknown", config.Formats{Decimal: "dot"}, "decimal", "dot"},
		{"weekStart unknown", config.Formats{WeekStart: "friday"}, "weekStart", "friday"},
		{"valid date but bad time", config.Formats{Date: "DD.MM.YYYY", Time: "bad"}, "time", "bad"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			c := mustLoad(t, dir)
			err := c.SetFormats(tc.f)
			if !errors.Is(err, config.ErrInvalid) {
				t.Fatalf("SetFormats = %v, want ErrInvalid", err)
			}
			if !strings.Contains(err.Error(), tc.field) || !strings.Contains(err.Error(), tc.value) {
				t.Errorf("error %q does not name field %q and value %q", err, tc.field, tc.value)
			}
			if got := c.Formats(); got != (config.Formats{}) {
				t.Errorf("Formats = %+v after a refused call", got)
			}
			if names := entries(t, dir); len(names) != 0 {
				t.Errorf("directory has %v after a refused call", names)
			}
		})
	}
}

func TestSetFormatsRefusedCallKeepsEarlierValues(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	good := config.Formats{Date: "YYYY-MM-DD", Time: "24h", Decimal: "point", WeekStart: "monday"}
	if err := c.SetFormats(good); err != nil {
		t.Fatal(err)
	}
	if err := c.SetFormats(config.Formats{Date: "nope"}); !errors.Is(err, config.ErrInvalid) {
		t.Fatalf("SetFormats = %v, want ErrInvalid", err)
	}
	if got := mustLoad(t, dir).Formats(); got != good {
		t.Errorf("reloaded Formats = %+v, want %+v", got, good)
	}
}

func TestFormatsSavedByEarlierVersionsStayAsTheyAre(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, `{"instances":[],"formats":{"date":"MMM D YYYY","time":"","decimal":"point","weekStart":"sunday"}}`)
	want := config.Formats{Date: "MMM D YYYY", Decimal: "point", WeekStart: "sunday"}
	if got := mustLoad(t, dir).Formats(); got != want {
		t.Errorf("Formats = %+v, want %+v", got, want)
	}
}
