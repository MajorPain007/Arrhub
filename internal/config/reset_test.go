package config_test

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"os"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const resetValue = "reset-me-2026-11-21"

func resetEnv(v string) string {
	return "ARRHUB_RESET_PASSWORD=" + v
}

func hasNoticeWith(c *config.Config, words ...string) bool {
	for _, n := range resetNotices(c) {
		ok := true
		for _, w := range words {
			ok = ok && strings.Contains(n, w)
		}
		if ok {
			return true
		}
	}
	return false
}

func TestResetAcceptsAnyNonFalseValue(t *testing.T) {
	for _, v := range []string{"1", "true", "yes", "maybe", "T", "TRUE", "True", "reset-2026", "00", "no"} {
		t.Run(v, func(t *testing.T) {
			dir := t.TempDir()
			writeFixture(t, dir, authFixture("local"))
			c, err := config.Load(envFor(dir, resetEnv(v)))
			if err != nil {
				t.Fatalf("Load: %v", err)
			}
			if got := c.Auth(); got.Username != "" || got.PasswordHash != "" {
				t.Errorf("credentials not deleted: %+v", got)
			}
			if a := rawAuth(t, c.Path()); a["username"] != nil && a["username"] != "" || a["passwordHash"] != nil && a["passwordHash"] != "" {
				t.Errorf("credentials still in file: %v", a)
			}
			if len(resetNotices(c)) == 0 {
				t.Error("no notice about ARRHUB_RESET_PASSWORD")
			}
		})
	}
}

func TestResetFalseValuesDoNothing(t *testing.T) {
	for _, v := range []string{"0", "f", "F", "false", "FALSE", "False", ""} {
		t.Run("value "+v, func(t *testing.T) {
			dir := t.TempDir()
			p := writeFixture(t, dir, authFixture("local"))
			before, err := os.ReadFile(p)
			if err != nil {
				t.Fatal(err)
			}
			c := mustLoad(t, dir, resetEnv(v))
			if got := c.Auth(); got.Username != "alice" || got.PasswordHash != authHash {
				t.Errorf("credentials changed: %+v", got)
			}
			if n := resetNotices(c); len(n) != 0 {
				t.Errorf("unexpected notices: %v", n)
			}
			after, err := os.ReadFile(p)
			if err != nil {
				t.Fatal(err)
			}
			if string(before) != string(after) {
				t.Error("file was changed")
			}
		})
	}
}

func TestResetNewValueDeletesAndNotices(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("none"))
	c := mustLoad(t, dir, resetEnv(resetValue))
	got := c.Auth()
	if got.Username != "" || got.PasswordHash != "" {
		t.Errorf("credentials not deleted: %+v", got)
	}
	if got.Mode != config.ModeLocal {
		t.Errorf("mode = %q, want it cleared so that the onboarding opens", got.Mode)
	}
	if _, ok := find(c, "sonarr"); !ok {
		t.Error("instance lost by reset")
	}
	if !hasNoticeWith(c) {
		t.Error("no notice about ARRHUB_RESET_PASSWORD")
	}
	if hasNoticeWith(c, "already") {
		t.Errorf("first use must not say already: %v", resetNotices(c))
	}
}

func TestResetStoresOnlyHashOfValue(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	c := mustLoad(t, dir, resetEnv(resetValue))
	b, err := os.ReadFile(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	doc := string(b)
	if strings.Contains(doc, resetValue) {
		t.Fatal("reset value stored in plain text")
	}
	sum := sha256.Sum256([]byte(resetValue))
	forms := []string{
		hex.EncodeToString(sum[:]),
		base64.StdEncoding.EncodeToString(sum[:]),
		base64.RawStdEncoding.EncodeToString(sum[:]),
		base64.URLEncoding.EncodeToString(sum[:]),
		base64.RawURLEncoding.EncodeToString(sum[:]),
	}
	found := false
	for _, f := range forms {
		found = found || strings.Contains(doc, f)
	}
	if !found {
		t.Errorf("SHA-256 of the value not found in file:\n%s", doc)
	}
}

func TestResetHashWrittenEvenWithoutCredentials(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir, resetEnv(resetValue))
	b, err := os.ReadFile(c.Path())
	if err != nil {
		t.Fatalf("file not written: %v", err)
	}
	if strings.Contains(string(b), resetValue) {
		t.Error("reset value stored in plain text")
	}
	if len(resetNotices(c)) == 0 {
		t.Error("no notice about ARRHUB_RESET_PASSWORD")
	}
	if err := c.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "bob", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	again := mustLoad(t, dir, resetEnv(resetValue))
	if got := again.Auth(); got.Username != "bob" || got.PasswordHash != authHash {
		t.Errorf("same value reset again: %+v", got)
	}
}

func TestResetSameValueKeepsPasswordSetAfterReset(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	first := mustLoad(t, dir, resetEnv(resetValue))
	if err := first.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "bob", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	second := mustLoad(t, dir, resetEnv(resetValue))
	if got := second.Auth(); got.Username != "bob" || got.PasswordHash != authHash {
		t.Errorf("credentials deleted again: %+v", got)
	}
	third := mustLoad(t, dir, resetEnv(resetValue))
	if got := third.Auth(); got.Username != "bob" {
		t.Errorf("credentials deleted on third start: %+v", got)
	}
}

func TestResetSameValueWarns(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	mustLoad(t, dir, resetEnv(resetValue))
	c := mustLoad(t, dir, resetEnv(resetValue))
	if !hasNoticeWith(c, "already") {
		t.Fatalf("no warning with \"already\": %v", c.Notices)
	}
	n := strings.ToLower(strings.Join(resetNotices(c), " "))
	if !strings.Contains(n, "remove") || !strings.Contains(n, "change") {
		t.Errorf("warning must say to remove the variable or change the value: %q", n)
	}
}

func TestResetSameValueDoesNotRewriteFile(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	c := mustLoad(t, dir, resetEnv(resetValue))
	before, err := os.ReadFile(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	mustLoad(t, dir, resetEnv(resetValue))
	after, err := os.ReadFile(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	if string(before) != string(after) {
		t.Error("file changed on a start with the same value")
	}
}

func TestResetChangedValueResetsAgain(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	first := mustLoad(t, dir, resetEnv(resetValue))
	if err := first.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "bob", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	c := mustLoad(t, dir, resetEnv(resetValue+"-2"))
	if got := c.Auth(); got.Username != "" || got.PasswordHash != "" {
		t.Errorf("new value did not reset: %+v", got)
	}
	if hasNoticeWith(c, "already") {
		t.Errorf("changed value must not say already: %v", resetNotices(c))
	}
}

func TestResetFalseAfterResetKeepsPasswordAndStaysQuiet(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	first := mustLoad(t, dir, resetEnv(resetValue))
	if err := first.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "bob", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	c := mustLoad(t, dir, resetEnv("false"))
	if got := c.Auth(); got.Username != "bob" {
		t.Errorf("credentials changed: %+v", got)
	}
	if n := resetNotices(c); len(n) != 0 {
		t.Errorf("unexpected notices: %v", n)
	}
	again := mustLoad(t, dir, resetEnv(resetValue))
	if got := again.Auth(); got.Username != "bob" {
		t.Errorf("hash of last reset was lost by a start with a false value: %+v", got)
	}
}

func TestResetVariableRemovedKeepsPasswordAndStaysQuiet(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	first := mustLoad(t, dir, resetEnv(resetValue))
	if err := first.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "bob", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	c := mustLoad(t, dir)
	if got := c.Auth(); got.Username != "bob" {
		t.Errorf("credentials changed: %+v", got)
	}
	if n := resetNotices(c); len(n) != 0 {
		t.Errorf("unexpected notices: %v", n)
	}
}
