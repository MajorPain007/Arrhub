package config_test

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

var defaultOrder = []string{"recent", "coming", "needs", "stats", "apps"}

func rawLayout(t *testing.T, path string) map[string]any {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	if err := json.Unmarshal(b, &doc); err != nil {
		t.Fatalf("arrhub.json is not valid JSON: %v", err)
	}
	l, _ := doc["layout"].(map[string]any)
	return l
}

func TestLayoutDefaultsToTheStandardOrderWithNothingHidden(t *testing.T) {
	c := mustLoad(t, t.TempDir())
	l := c.Layout()
	if !slices.Equal(l.Order, defaultOrder) {
		t.Errorf("Order = %v, want %v", l.Order, defaultOrder)
	}
	if l.Hidden == nil || len(l.Hidden) != 0 {
		t.Errorf("Hidden = %#v, want an empty non-nil slice", l.Hidden)
	}
	b, err := json.Marshal(l)
	if err != nil {
		t.Fatal(err)
	}
	if string(b) != `{"order":["recent","coming","needs","stats","apps"],"hidden":[]}` {
		t.Errorf("JSON = %s", b)
	}
}

func TestReadingTheLayoutNeverWritesTheFile(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	_ = c.Layout()
	_ = mustLoad(t, dir).Layout()
	if names := entries(t, dir); len(names) != 0 {
		t.Errorf("directory has %v after reading the layout, want nothing", names)
	}

	p := writeFixture(t, dir, fixtureFile)
	before, _ := os.ReadFile(p)
	old := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	if err := os.Chtimes(p, old, old); err != nil {
		t.Fatal(err)
	}
	c = mustLoad(t, dir)
	_ = c.Layout()
	_ = c.Layout()
	after, _ := os.ReadFile(p)
	if string(before) != string(after) {
		t.Errorf("file changed by reading: %q", after)
	}
	st, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	if !st.ModTime().Equal(old) {
		t.Errorf("modification time changed to %v", st.ModTime())
	}
	if len(c.Layout().Hidden) != 0 || !slices.Equal(c.Layout().Order, defaultOrder) {
		t.Errorf("layout = %+v", c.Layout())
	}
}

func TestSetLayoutStoresUnderLayoutAndSurvivesReload(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	want := config.Layout{Order: []string{"apps", "stats", "recent", "coming", "needs"}, Hidden: []string{"needs", "coming"}}
	if err := c.SetLayout(want); err != nil {
		t.Fatalf("SetLayout: %v", err)
	}
	if got := c.Layout(); !slices.Equal(got.Order, want.Order) || !slices.Equal(got.Hidden, want.Hidden) {
		t.Errorf("Layout() = %+v, want %+v", got, want)
	}
	raw := rawLayout(t, c.Path())
	if raw == nil {
		t.Fatal("arrhub.json has no layout key")
	}
	if o, _ := raw["order"].([]any); len(o) != 5 || o[0] != "apps" {
		t.Errorf("stored order = %v", raw["order"])
	}
	if h, _ := raw["hidden"].([]any); len(h) != 2 || h[0] != "needs" || h[1] != "coming" {
		t.Errorf("stored hidden = %v", raw["hidden"])
	}
	got := mustLoad(t, dir).Layout()
	if !slices.Equal(got.Order, want.Order) || !slices.Equal(got.Hidden, want.Hidden) {
		t.Errorf("after reload = %+v, want %+v", got, want)
	}
}

func TestSetLayoutAcceptsPartialOrderAndHiddenOutsideOrder(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	for name, l := range map[string]config.Layout{
		"empty":            {Order: []string{}, Hidden: []string{}},
		"nil":              {},
		"partial order":    {Order: []string{"stats", "recent"}, Hidden: []string{}},
		"hidden not in it": {Order: []string{"stats"}, Hidden: []string{"apps", "recent"}},
		"all hidden":       {Order: defaultOrder, Hidden: defaultOrder},
	} {
		if err := c.SetLayout(l); err != nil {
			t.Errorf("%s: SetLayout: %v", name, err)
		}
	}
}

func TestSetLayoutRejectsInvalidInputAndKeepsFileAndState(t *testing.T) {
	cases := map[string]config.Layout{
		"unknown in order":      {Order: []string{"recent", "weather"}, Hidden: []string{}},
		"unknown in hidden":     {Order: defaultOrder, Hidden: []string{"weather"}},
		"duplicate in order":    {Order: []string{"recent", "recent"}, Hidden: []string{}},
		"duplicate in hidden":   {Order: defaultOrder, Hidden: []string{"apps", "apps"}},
		"empty name in order":   {Order: []string{""}, Hidden: []string{}},
		"empty name in hidden":  {Order: defaultOrder, Hidden: []string{""}},
		"capitalised in order":  {Order: []string{"Recent"}, Hidden: []string{}},
		"capitalised in hidden": {Order: defaultOrder, Hidden: []string{"APPS"}},
		"padded name":           {Order: []string{" recent"}, Hidden: []string{}},
		"six in order":          {Order: []string{"recent", "coming", "needs", "stats", "apps", "recent"}, Hidden: []string{}},
		"six in hidden":         {Order: defaultOrder, Hidden: []string{"recent", "coming", "needs", "stats", "apps", "apps"}},
	}
	for name, l := range cases {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			c := mustLoad(t, dir)
			good := config.Layout{Order: []string{"stats", "apps"}, Hidden: []string{"needs"}}
			if err := c.SetLayout(good); err != nil {
				t.Fatal(err)
			}
			before, _ := os.ReadFile(filepath.Join(dir, config.FileName))
			err := c.SetLayout(l)
			if !errors.Is(err, config.ErrInvalid) {
				t.Fatalf("SetLayout = %v, want ErrInvalid", err)
			}
			after, _ := os.ReadFile(filepath.Join(dir, config.FileName))
			if string(before) != string(after) {
				t.Errorf("file changed: %q", after)
			}
			if got := c.Layout(); !slices.Equal(got.Order, good.Order) || !slices.Equal(got.Hidden, good.Hidden) {
				t.Errorf("state changed to %+v", got)
			}
		})
	}
}

func TestSetLayoutRejectionWritesNoFileWhenNothingWasStored(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.SetLayout(config.Layout{Order: []string{"nope"}}); !errors.Is(err, config.ErrInvalid) {
		t.Fatalf("SetLayout = %v, want ErrInvalid", err)
	}
	if names := entries(t, dir); len(names) != 0 {
		t.Errorf("directory has %v, want nothing", names)
	}
	if !slices.Equal(c.Layout().Order, defaultOrder) {
		t.Errorf("Layout() = %+v", c.Layout())
	}
}

func TestSetLayoutKeepsInstancesAuthAndTokens(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture(config.ModeLocal))
	c := mustLoad(t, dir)
	created := time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC)
	if err := c.AddToken(config.Token{ID: "t1", Name: "t1", Scope: config.ScopeRead, Hash: "h1", Created: created}); err != nil {
		t.Fatal(err)
	}
	if err := c.SetLayout(config.Layout{Order: []string{"apps"}, Hidden: []string{"stats"}}); err != nil {
		t.Fatal(err)
	}
	r := mustLoad(t, dir)
	if in, ok := find(r, "sonarr"); !ok || in.APIKey != "k" || in.URL != "http://x:8989" {
		t.Errorf("instance after SetLayout: %+v, %v", in, ok)
	}
	if a := r.Auth(); a.Mode != config.ModeLocal || a.Username != "alice" || a.PasswordHash != authHash {
		t.Errorf("auth after SetLayout: %+v", a)
	}
	if ts := r.Tokens(); len(ts) != 1 || ts[0].ID != "t1" || ts[0].Hash != "h1" {
		t.Errorf("tokens after SetLayout: %+v", ts)
	}
	if got := r.Layout(); !slices.Equal(got.Order, []string{"apps"}) || !slices.Equal(got.Hidden, []string{"stats"}) {
		t.Errorf("layout after reload: %+v", got)
	}
}

func TestOtherChangesKeepTheStoredLayout(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	want := config.Layout{Order: []string{"apps", "recent"}, Hidden: []string{"stats"}}
	if err := c.SetLayout(want); err != nil {
		t.Fatal(err)
	}
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	if err := c.AddToken(config.Token{ID: "t1", Name: "t1", Scope: config.ScopeFull, Hash: "h", Created: time.Now().UTC()}); err != nil {
		t.Fatal(err)
	}
	if err := c.SetAuth(config.Auth{Mode: config.ModeNone}); err != nil {
		t.Fatal(err)
	}
	got := mustLoad(t, dir).Layout()
	if !slices.Equal(got.Order, want.Order) || !slices.Equal(got.Hidden, want.Hidden) {
		t.Errorf("layout after other writes = %+v, want %+v", got, want)
	}
}
