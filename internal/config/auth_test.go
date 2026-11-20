package config_test

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const authHash = "pbkdf2-sha256$600000$c2FsdA$aGFzaA"

func authFixture(mode string) string {
	return `{"instances":[{"id":"sonarr","type":"sonarr","name":"Sonarr","url":"http://x:8989","apiKey":"k"}],` +
		`"auth":{"mode":"` + mode + `","username":"alice","passwordHash":"` + authHash + `"}}`
}

func rawAuth(t *testing.T, path string) map[string]any {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	if err := json.Unmarshal(b, &doc); err != nil {
		t.Fatalf("arrhub.json is not valid JSON: %v", err)
	}
	a, _ := doc["auth"].(map[string]any)
	return a
}

func resetNotices(c *config.Config) []string {
	var out []string
	for _, n := range c.Notices {
		if strings.Contains(n, "ARRHUB_RESET_PASSWORD") {
			out = append(out, n)
		}
	}
	return out
}

func TestAuthConstants(t *testing.T) {
	if config.ModeLocal != "local" || config.ModeNone != "none" {
		t.Errorf("ModeLocal = %q, ModeNone = %q", config.ModeLocal, config.ModeNone)
	}
}

func TestAuthDefaultsToLocal(t *testing.T) {
	c := mustLoad(t, t.TempDir())
	if got := c.Auth(); got != (config.Auth{Mode: config.ModeLocal}) {
		t.Errorf("Auth() = %+v", got)
	}
}

func TestAuthDefaultsToLocalWhenFileHasNoAuth(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, fixtureFile)
	c := mustLoad(t, dir)
	if got := c.Auth(); got.Mode != config.ModeLocal || got.Username != "" || got.PasswordHash != "" {
		t.Errorf("Auth() = %+v", got)
	}
}

func TestSetAuthPersistsAndReloads(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	want := config.Auth{Mode: config.ModeNone, Username: "alice", PasswordHash: authHash}
	if err := c.SetAuth(want); err != nil {
		t.Fatalf("SetAuth: %v", err)
	}
	if got := c.Auth(); got != want {
		t.Errorf("Auth() = %+v, want %+v", got, want)
	}
	if got := mustLoad(t, dir).Auth(); got != want {
		t.Errorf("after reload Auth() = %+v, want %+v", got, want)
	}
	raw := rawAuth(t, c.Path())
	if raw["mode"] != "none" || raw["username"] != "alice" || raw["passwordHash"] != authHash {
		t.Errorf("auth in file = %v", raw)
	}
}

func TestSetAuthFilePermissionIs0600(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "alice", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	st, err := os.Stat(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	if perm := st.Mode().Perm(); perm != 0o600 {
		t.Errorf("permission = %o, want 600", perm)
	}
}

func TestSetAuthTightensExistingPermission(t *testing.T) {
	dir := t.TempDir()
	p := writeFixture(t, dir, fixtureFile)
	if err := os.Chmod(p, 0o644); err != nil {
		t.Fatal(err)
	}
	c := mustLoad(t, dir)
	if err := c.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "alice", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	st, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	if perm := st.Mode().Perm(); perm != 0o600 {
		t.Errorf("permission = %o, want 600", perm)
	}
}

func TestSetAuthLeavesNoTempFiles(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "alice", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	if got := entries(t, dir); len(got) != 1 || got[0] != config.FileName {
		t.Errorf("directory entries = %v", got)
	}
}

func TestSetAuthKeepsInstances(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, fixtureFile)
	c := mustLoad(t, dir)
	if err := c.SetAuth(config.Auth{Mode: config.ModeLocal, Username: "alice", PasswordHash: authHash}); err != nil {
		t.Fatal(err)
	}
	if _, ok := find(mustLoad(t, dir), "sonarr"); !ok {
		t.Error("instance sonarr lost after SetAuth")
	}
}

func TestAddKeepsAuth(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	want := config.Auth{Mode: config.ModeLocal, Username: "alice", PasswordHash: authHash}
	if err := c.SetAuth(want); err != nil {
		t.Fatal(err)
	}
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	if got := mustLoad(t, dir).Auth(); got != want {
		t.Errorf("Auth() after Add = %+v, want %+v", got, want)
	}
}

func TestAuthLoadedFromFile(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("none"))
	want := config.Auth{Mode: config.ModeNone, Username: "alice", PasswordHash: authHash}
	if got := mustLoad(t, dir).Auth(); got != want {
		t.Errorf("Auth() = %+v, want %+v", got, want)
	}
}

func TestAuthUnknownModeFailsLoad(t *testing.T) {
	dir := t.TempDir()
	p := writeFixture(t, dir, `{"auth":{"mode":"bogus"}}`)
	_, err := config.Load(envFor(dir))
	if err == nil {
		t.Fatal("Load accepted unknown auth mode")
	}
	if !strings.Contains(err.Error(), p) {
		t.Errorf("error does not name the file %s: %v", p, err)
	}
	if !strings.Contains(err.Error(), "repair or delete") {
		t.Errorf("error does not say what to do: %v", err)
	}
}

func TestResetPasswordClearsCredentials(t *testing.T) {
	for _, v := range []string{"1", "true"} {
		t.Run(v, func(t *testing.T) {
			dir := t.TempDir()
			p := writeFixture(t, dir, authFixture("none"))
			c := mustLoad(t, dir, "ARRHUB_RESET_PASSWORD="+v)
			got := c.Auth()
			if got.Username != "" || got.PasswordHash != "" {
				t.Errorf("Auth() = %+v, want credentials cleared", got)
			}
			if got.Mode != config.ModeNone {
				t.Errorf("Mode = %q, want none kept", got.Mode)
			}
			if _, ok := find(c, "sonarr"); !ok {
				t.Error("instance sonarr lost by reset")
			}
			b, err := os.ReadFile(p)
			if err != nil {
				t.Fatal(err)
			}
			if strings.Contains(string(b), authHash) || strings.Contains(string(b), "alice") {
				t.Errorf("file still contains credentials: %s", b)
			}
			if raw := rawAuth(t, p); raw["mode"] != "none" {
				t.Errorf("mode in file = %v", raw["mode"])
			}
		})
	}
}

func TestResetPasswordNotice(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	c := mustLoad(t, dir, "ARRHUB_RESET_PASSWORD=1")
	n := resetNotices(c)
	if len(n) != 1 {
		t.Fatalf("notices = %v", c.Notices)
	}
	if !strings.Contains(strings.ToLower(n[0]), "remove") {
		t.Errorf("notice does not tell to remove the variable: %q", n[0])
	}
}

func TestResetPasswordStaysClearedAfterReload(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	mustLoad(t, dir, "ARRHUB_RESET_PASSWORD=1")
	c := mustLoad(t, dir)
	if got := c.Auth(); got.Username != "" || got.PasswordHash != "" || got.Mode != config.ModeLocal {
		t.Errorf("Auth() = %+v", got)
	}
	if n := resetNotices(c); len(n) != 0 {
		t.Errorf("notice without the variable: %v", n)
	}
}

func TestWithoutResetNothingIsCleared(t *testing.T) {
	dir := t.TempDir()
	p := writeFixture(t, dir, authFixture("local"))
	c := mustLoad(t, dir)
	want := config.Auth{Mode: config.ModeLocal, Username: "alice", PasswordHash: authHash}
	if got := c.Auth(); got != want {
		t.Errorf("Auth() = %+v, want %+v", got, want)
	}
	if n := resetNotices(c); len(n) != 0 {
		t.Errorf("unexpected notice: %v", n)
	}
	if raw := rawAuth(t, p); raw["passwordHash"] != authHash || raw["username"] != "alice" {
		t.Errorf("auth in file = %v", raw)
	}
}

func TestResetPasswordFalseClearsNothing(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	c := mustLoad(t, dir, "ARRHUB_RESET_PASSWORD=0")
	if got := c.Auth(); got.PasswordHash != authHash {
		t.Errorf("Auth() = %+v", got)
	}
	if n := resetNotices(c); len(n) != 0 {
		t.Errorf("unexpected notice: %v", n)
	}
}

func TestResetPasswordWithoutCredentialsDoesNotWrite(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir, "ARRHUB_RESET_PASSWORD=1")
	if got := entries(t, dir); len(got) != 0 {
		t.Errorf("directory entries = %v, want none", got)
	}
	if n := resetNotices(c); len(n) != 1 {
		t.Errorf("notices = %v", c.Notices)
	}
}
