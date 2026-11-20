package config_test

import (
	"strings"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestTokenUnknownScopeFailsLoad(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, `{"tokens":[{"id":"t1","name":"x","scope":"admin","hash":"abc"}]}`)
	_, err := config.Load(envFor(dir))
	if err == nil || !strings.Contains(err.Error(), "repair or delete") {
		t.Fatalf("Load = %v, want an error about the unknown scope", err)
	}
}

func TestTokensSurviveReloadAndChanges(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	created := time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC)
	for _, id := range []string{"t1", "t2"} {
		if err := c.AddToken(config.Token{ID: id, Name: id, Scope: config.ScopeRead, Hash: "h" + id, Created: created}); err != nil {
			t.Fatal(err)
		}
	}
	used := created.Add(time.Hour)
	c.TouchToken("t2", used)
	if err := c.SetAuth(config.Auth{Mode: config.ModeNone}); err != nil {
		t.Fatal(err)
	}
	if _, err := c.DeleteToken("t1"); err != nil {
		t.Fatal(err)
	}
	if _, err := c.DeleteToken("t1"); err == nil {
		t.Error("deleting a missing token succeeded")
	}
	got := mustLoad(t, dir).Tokens()
	want := []config.Token{{ID: "t2", Name: "t2", Scope: config.ScopeRead, Hash: "ht2", Created: created, LastUsed: used}}
	if len(got) != 1 || got[0] != want[0] {
		t.Errorf("Tokens() after reload = %+v, want %+v", got, want)
	}
}
