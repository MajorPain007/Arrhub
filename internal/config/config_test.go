package config_test

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/netip"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const fixtureFile = `{"instances":[{"id":"sonarr","type":"sonarr","name":"Sonarr","url":"http://x:8989","apiKey":"k"}]}`

func envFor(dir string, kv ...string) []string {
	return append([]string{"ARRHUB_CONFIG_DIR=" + dir}, kv...)
}

func mustLoad(t *testing.T, dir string, kv ...string) *config.Config {
	t.Helper()
	c, err := config.Load(envFor(dir, kv...))
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	return c
}

func find(c *config.Config, id string) (config.Instance, bool) {
	for _, in := range c.Instances() {
		if in.ID == id {
			return in, true
		}
	}
	return config.Instance{}, false
}

func writeFixture(t *testing.T, dir, content string) string {
	t.Helper()
	p := filepath.Join(dir, config.FileName)
	if err := os.WriteFile(p, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func entries(t *testing.T, dir string) []string {
	t.Helper()
	es, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, e := range es {
		names = append(names, e.Name())
	}
	return names
}

func validInstance() config.Instance {
	return config.Instance{ID: "mysonarr", Type: "sonarr", Name: "My Sonarr", URL: "http://sonarr:8989", APIKey: "key1"}
}

func TestConstants(t *testing.T) {
	if config.FileName != "arrhub.json" {
		t.Errorf("FileName = %q", config.FileName)
	}
	want := []string{"sonarr", "radarr", "sabnzbd", "prowlarr", "seerr"}
	if strings.Join(config.Types, ",") != strings.Join(want, ",") {
		t.Errorf("Types = %v", config.Types)
	}
}

func TestDefaults(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if c.Port != 9797 {
		t.Errorf("Port = %d", c.Port)
	}
	if c.Dir != dir {
		t.Errorf("Dir = %q", c.Dir)
	}
	if c.LogLevel != slog.LevelInfo {
		t.Errorf("LogLevel = %v", c.LogLevel)
	}
	if c.ResetPassword {
		t.Error("ResetPassword should default to false")
	}
	if got := c.Path(); got != filepath.Join(dir, "arrhub.json") {
		t.Errorf("Path = %q", got)
	}
	if n := len(c.Instances()); n != 0 {
		t.Errorf("Instances = %d", n)
	}
}

func TestPort(t *testing.T) {
	tests := []struct {
		val     string
		want    int
		wantErr bool
	}{
		{"8080", 8080, false},
		{"1", 1, false},
		{"65535", 65535, false},
		{"0", 0, true},
		{"65536", 0, true},
		{"-5", 0, true},
		{"abc", 0, true},
		{"80.5", 0, true},
		{"", 0, true},
	}
	for _, tt := range tests {
		t.Run(tt.val, func(t *testing.T) {
			c, err := config.Load(envFor(t.TempDir(), "ARRHUB_PORT="+tt.val))
			if tt.wantErr {
				if err == nil {
					t.Fatal("expected error")
				}
				if !strings.Contains(err.Error(), "ARRHUB_PORT") {
					t.Errorf("error does not name ARRHUB_PORT: %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if c.Port != tt.want {
				t.Errorf("Port = %d, want %d", c.Port, tt.want)
			}
		})
	}
}

func TestLogLevel(t *testing.T) {
	tests := []struct {
		val     string
		want    slog.Level
		wantErr bool
	}{
		{"debug", slog.LevelDebug, false},
		{"info", slog.LevelInfo, false},
		{"warn", slog.LevelWarn, false},
		{"error", slog.LevelError, false},
		{"verbose", 0, true},
		{"trace", 0, true},
		{"", 0, true},
	}
	for _, tt := range tests {
		t.Run(tt.val, func(t *testing.T) {
			c, err := config.Load(envFor(t.TempDir(), "ARRHUB_LOG_LEVEL="+tt.val))
			if tt.wantErr {
				if err == nil {
					t.Fatal("expected error")
				}
				msg := err.Error()
				for _, s := range []string{"ARRHUB_LOG_LEVEL", "debug", "info", "warn", "error"} {
					if !strings.Contains(msg, s) {
						t.Errorf("error missing %q: %v", s, err)
					}
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if c.LogLevel != tt.want {
				t.Errorf("LogLevel = %v, want %v", c.LogLevel, tt.want)
			}
		})
	}
}

func TestResetPassword(t *testing.T) {
	tests := []struct {
		name    string
		env     []string
		want    bool
		wantErr bool
	}{
		{"unset", nil, false, false},
		{"one", []string{"ARRHUB_RESET_PASSWORD=1"}, true, false},
		{"true", []string{"ARRHUB_RESET_PASSWORD=true"}, true, false},
		{"maybe", []string{"ARRHUB_RESET_PASSWORD=maybe"}, false, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c, err := config.Load(envFor(t.TempDir(), tt.env...))
			if tt.wantErr {
				if err == nil {
					t.Fatal("expected error")
				}
				if !strings.Contains(err.Error(), "ARRHUB_RESET_PASSWORD") {
					t.Errorf("error does not name variable: %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if c.ResetPassword != tt.want {
				t.Errorf("ResetPassword = %v, want %v", c.ResetPassword, tt.want)
			}
		})
	}
}

func TestEnvInstanceBasic(t *testing.T) {
	c := mustLoad(t, t.TempDir(),
		"ARRHUB_SONARR_TYPE=sonarr",
		"ARRHUB_SONARR_URL=http://sonarr:8989",
		"ARRHUB_SONARR_APIKEY=abc",
	)
	in, ok := find(c, "sonarr")
	if !ok {
		t.Fatalf("sonarr not found in %v", c.Instances())
	}
	if in.Type != "sonarr" || in.URL != "http://sonarr:8989" || in.APIKey != "abc" || !in.FromEnv {
		t.Errorf("unexpected instance: %+v", in)
	}
	if in.Name != "sonarr" {
		t.Errorf("Name = %q, want default to ID", in.Name)
	}
	b, err := json.Marshal(in)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(b), "FromEnv") {
		t.Errorf("JSON leaks FromEnv: %s", b)
	}
}

func TestEnvInstanceNameAndID(t *testing.T) {
	c := mustLoad(t, t.TempDir(),
		"ARRHUB_SONARR_4K_TYPE=sonarr",
		"ARRHUB_SONARR_4K_URL=https://host/sonarr",
		"ARRHUB_SONARR_4K_APIKEY=k",
		"ARRHUB_SONARR_4K_NAME=Sonarr 4K",
		"ARRHUB_MY-RADARR_TYPE=radarr",
		"ARRHUB_MY-RADARR_URL=http://r:7878",
		"ARRHUB_MY-RADARR_APIKEY=k",
	)
	in, ok := find(c, "sonarr_4k")
	if !ok {
		t.Fatalf("sonarr_4k not found in %v", c.Instances())
	}
	if in.Name != "Sonarr 4K" || !in.FromEnv {
		t.Errorf("unexpected: %+v", in)
	}
	if _, ok := find(c, "my-radarr"); !ok {
		t.Errorf("my-radarr not found in %v", c.Instances())
	}
}

func TestEnvIDLowercased(t *testing.T) {
	c := mustLoad(t, t.TempDir(),
		"ARRHUB_Radarr_TYPE=radarr",
		"ARRHUB_Radarr_URL=http://r:7878",
		"ARRHUB_Radarr_APIKEY=k",
	)
	if _, ok := find(c, "radarr"); !ok {
		t.Errorf("radarr not found in %v", c.Instances())
	}
}

func TestEnvIDMaxLength(t *testing.T) {
	id := strings.Repeat("a", 32)
	up := strings.ToUpper(id)
	c := mustLoad(t, t.TempDir(),
		"ARRHUB_"+up+"_TYPE=sonarr",
		"ARRHUB_"+up+"_URL=http://x:1",
		"ARRHUB_"+up+"_APIKEY=k",
	)
	if _, ok := find(c, id); !ok {
		t.Errorf("32 char id not found in %v", c.Instances())
	}
}

func TestGlobalsAreNotInstances(t *testing.T) {
	c := mustLoad(t, t.TempDir(),
		"ARRHUB_PORT=8080",
		"ARRHUB_LOG_LEVEL=debug",
		"ARRHUB_RESET_PASSWORD=1",
	)
	if got := c.Instances(); len(got) != 0 {
		t.Errorf("unexpected instances: %+v", got)
	}
	for _, id := range []string{"port", "log", "log_level", "config", "config_dir", "reset", "reset_password"} {
		if _, ok := find(c, id); ok {
			t.Errorf("global interpreted as instance %q", id)
		}
	}
}

func TestInstancesSortedByID(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, `{"instances":[{"id":"zeta","type":"radarr","name":"Z","url":"http://z:1","apiKey":"k"},{"id":"alpha","type":"radarr","name":"A","url":"http://a:1","apiKey":"k"}]}`)
	c := mustLoad(t, dir,
		"ARRHUB_MID_TYPE=sonarr",
		"ARRHUB_MID_URL=http://m:1",
		"ARRHUB_MID_APIKEY=k",
	)
	got := c.Instances()
	var ids []string
	for _, in := range got {
		ids = append(ids, in.ID)
	}
	if strings.Join(ids, ",") != "alpha,mid,zeta" {
		t.Errorf("ids = %v", ids)
	}
}

func TestEnvInstanceErrors(t *testing.T) {
	allTypes := []string{"sonarr", "radarr", "sabnzbd", "prowlarr", "seerr"}
	tests := []struct {
		name string
		env  []string
		want []string
	}{
		{"missing url", []string{"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_APIKEY=k"}, []string{"ARRHUB_SONARR_URL"}},
		{"missing apikey", []string{"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=http://x:1"}, []string{"ARRHUB_SONARR_APIKEY"}},
		{"unknown type", []string{"ARRHUB_SONARR_TYPE=lidarr", "ARRHUB_SONARR_URL=http://x:1", "ARRHUB_SONARR_APIKEY=k"}, append([]string{"ARRHUB_SONARR_TYPE"}, allTypes...)},
		{"empty type", []string{"ARRHUB_SONARR_TYPE=", "ARRHUB_SONARR_URL=http://x:1", "ARRHUB_SONARR_APIKEY=k"}, append([]string{"ARRHUB_SONARR_TYPE"}, allTypes...)},
		{"url without type", []string{"ARRHUB_SONARR_URL=http://x:1", "ARRHUB_SONARR_APIKEY=k"}, []string{"ARRHUB_SONARR_TYPE"}},
		{"ftp url", []string{"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=ftp://x", "ARRHUB_SONARR_APIKEY=k"}, []string{"ARRHUB_SONARR_URL"}},
		{"url without scheme", []string{"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=sonarr:8989", "ARRHUB_SONARR_APIKEY=k"}, []string{"ARRHUB_SONARR_URL"}},
		{"url without host", []string{"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=http://", "ARRHUB_SONARR_APIKEY=k"}, []string{"ARRHUB_SONARR_URL"}},
		{"empty url", []string{"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=", "ARRHUB_SONARR_APIKEY=k"}, []string{"ARRHUB_SONARR_URL"}},
		{"duplicate id by case", []string{
			"ARRHUB_Sonarr_TYPE=sonarr", "ARRHUB_SONARR_TYPE=sonarr",
			"ARRHUB_SONARR_URL=http://x:1", "ARRHUB_SONARR_APIKEY=k",
		}, []string{"sonarr"}},
		{"id with invalid char", []string{"ARRHUB_SO.NARR_TYPE=sonarr", "ARRHUB_SO.NARR_URL=http://x:1", "ARRHUB_SO.NARR_APIKEY=k"}, nil},
		{"id too long", []string{
			"ARRHUB_" + strings.Repeat("A", 33) + "_TYPE=sonarr",
			"ARRHUB_" + strings.Repeat("A", 33) + "_URL=http://x:1",
			"ARRHUB_" + strings.Repeat("A", 33) + "_APIKEY=k",
		}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := config.Load(envFor(t.TempDir(), tt.env...))
			if err == nil {
				t.Fatal("expected error")
			}
			for _, s := range tt.want {
				if !strings.Contains(err.Error(), s) {
					t.Errorf("error missing %q: %v", s, err)
				}
			}
		})
	}
}

func TestEnvURLValid(t *testing.T) {
	for _, u := range []string{
		"http://host:8989/sonarr",
		"https://host/sonarr/",
		"http://192.0.2.10:8989",
		"https://sonarr.example.com",
	} {
		t.Run(u, func(t *testing.T) {
			c := mustLoad(t, t.TempDir(),
				"ARRHUB_SONARR_TYPE=sonarr",
				"ARRHUB_SONARR_URL="+u,
				"ARRHUB_SONARR_APIKEY=k",
			)
			in, ok := find(c, "sonarr")
			if !ok {
				t.Fatal("not found")
			}
			if in.URL != u {
				t.Errorf("URL = %q, want %q", in.URL, u)
			}
		})
	}
}

func TestEnvAllTypesAccepted(t *testing.T) {
	for _, typ := range config.Types {
		t.Run(typ, func(t *testing.T) {
			c := mustLoad(t, t.TempDir(),
				"ARRHUB_X_TYPE="+typ,
				"ARRHUB_X_URL=http://x:1",
				"ARRHUB_X_APIKEY=k",
			)
			in, ok := find(c, "x")
			if !ok || in.Type != typ {
				t.Errorf("got %+v ok=%v", in, ok)
			}
		})
	}
}

func TestAddPersistsAndReloads(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Errorf("mode = %o", info.Mode().Perm())
	}
	if got := entries(t, dir); len(got) != 1 || got[0] != config.FileName {
		t.Errorf("dir entries = %v", got)
	}

	c2 := mustLoad(t, dir)
	in, ok := find(c2, "mysonarr")
	if !ok {
		t.Fatalf("not found after reload: %v", c2.Instances())
	}
	want := validInstance()
	if in.Type != want.Type || in.Name != want.Name || in.URL != want.URL || in.APIKey != want.APIKey {
		t.Errorf("reloaded = %+v", in)
	}
	if in.FromEnv {
		t.Error("file instance must not be FromEnv")
	}
}

func TestAddAppearsImmediately(t *testing.T) {
	c := mustLoad(t, t.TempDir())
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	if _, ok := find(c, "mysonarr"); !ok {
		t.Error("instance not visible after Add")
	}
}

func TestAddLowercasesIDAndDefaultsName(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	in := config.Instance{ID: "MySonarr", Type: "sonarr", URL: "http://s:8989", APIKey: "k"}
	if err := c.Add(in); err != nil {
		t.Fatal(err)
	}
	got, ok := find(mustLoad(t, dir), "mysonarr")
	if !ok {
		t.Fatal("mysonarr not found")
	}
	if got.Name != "mysonarr" {
		t.Errorf("Name = %q", got.Name)
	}
}

func TestAddInvalid(t *testing.T) {
	tests := []struct {
		name string
		mod  func(*config.Instance)
	}{
		{"empty id", func(i *config.Instance) { i.ID = "" }},
		{"bad id chars", func(i *config.Instance) { i.ID = "my sonarr" }},
		{"bad id dot", func(i *config.Instance) { i.ID = "my.sonarr" }},
		{"id too long", func(i *config.Instance) { i.ID = strings.Repeat("a", 33) }},
		{"unknown type", func(i *config.Instance) { i.Type = "lidarr" }},
		{"empty type", func(i *config.Instance) { i.Type = "" }},
		{"ftp url", func(i *config.Instance) { i.URL = "ftp://x" }},
		{"url without scheme", func(i *config.Instance) { i.URL = "sonarr:8989" }},
		{"url without host", func(i *config.Instance) { i.URL = "http://" }},
		{"empty url", func(i *config.Instance) { i.URL = "" }},
		{"empty apikey", func(i *config.Instance) { i.APIKey = "" }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			c := mustLoad(t, dir)
			in := validInstance()
			tt.mod(&in)
			if err := c.Add(in); err == nil {
				t.Fatal("expected error")
			}
			if got := entries(t, dir); len(got) != 0 {
				t.Errorf("dir not empty: %v", got)
			}
			if n := len(c.Instances()); n != 0 {
				t.Errorf("instances = %d", n)
			}
		})
	}
}

func TestAddExists(t *testing.T) {
	t.Run("file", func(t *testing.T) {
		dir := t.TempDir()
		c := mustLoad(t, dir)
		if err := c.Add(validInstance()); err != nil {
			t.Fatal(err)
		}
		dup := validInstance()
		dup.ID = "MYSONARR"
		if err := c.Add(dup); !errors.Is(err, config.ErrExists) {
			t.Errorf("err = %v", err)
		}
	})
	t.Run("env", func(t *testing.T) {
		dir := t.TempDir()
		c := mustLoad(t, dir,
			"ARRHUB_SONARR_TYPE=sonarr",
			"ARRHUB_SONARR_URL=http://sonarr:8989",
			"ARRHUB_SONARR_APIKEY=abc",
		)
		in := validInstance()
		in.ID = "sonarr"
		if err := c.Add(in); !errors.Is(err, config.ErrExists) {
			t.Errorf("err = %v", err)
		}
		if got := entries(t, dir); len(got) != 0 {
			t.Errorf("dir not empty: %v", got)
		}
	})
}

func TestUpdate(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	upd := config.Instance{ID: "mysonarr", Type: "sonarr", Name: "Renamed", URL: "https://new:9999/sonarr", APIKey: "newkey"}
	if err := c.Update(upd); err != nil {
		t.Fatal(err)
	}
	got, ok := find(mustLoad(t, dir), "mysonarr")
	if !ok {
		t.Fatal("not found after reload")
	}
	if got.Name != "Renamed" || got.URL != "https://new:9999/sonarr" || got.APIKey != "newkey" {
		t.Errorf("reloaded = %+v", got)
	}
	if got := entries(t, dir); len(got) != 1 {
		t.Errorf("dir entries = %v", got)
	}
}

func TestUpdateEmptyAPIKeyKeepsOld(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	upd := config.Instance{ID: "mysonarr", Type: "sonarr", Name: "Renamed", URL: "http://sonarr:8989/other"}
	if err := c.Update(upd); err != nil {
		t.Fatal(err)
	}
	if in, _ := find(c, "mysonarr"); in.APIKey != "key1" {
		t.Errorf("in-memory APIKey = %q", in.APIKey)
	}
	got, ok := find(mustLoad(t, dir), "mysonarr")
	if !ok {
		t.Fatal("not found after reload")
	}
	if got.APIKey != "key1" || got.Name != "Renamed" || got.URL != "http://sonarr:8989/other" {
		t.Errorf("reloaded = %+v", got)
	}
}

func TestUpdateInvalid(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	upd := config.Instance{ID: "mysonarr", Type: "sonarr", URL: "ftp://x"}
	if err := c.Update(upd); err == nil {
		t.Fatal("expected error")
	}
	after, err := os.ReadFile(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	if string(before) != string(after) {
		t.Error("file changed after invalid update")
	}
}

func TestUpdateUnknown(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	in := validInstance()
	if err := c.Update(in); !errors.Is(err, config.ErrNotFound) {
		t.Errorf("err = %v", err)
	}
	if got := entries(t, dir); len(got) != 0 {
		t.Errorf("dir not empty: %v", got)
	}
}

func TestDelete(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	other := validInstance()
	other.ID = "other"
	if err := c.Add(other); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete("mysonarr"); err != nil {
		t.Fatal(err)
	}
	if _, ok := find(c, "mysonarr"); ok {
		t.Error("still present in memory")
	}
	c2 := mustLoad(t, dir)
	if _, ok := find(c2, "mysonarr"); ok {
		t.Error("still present after reload")
	}
	if _, ok := find(c2, "other"); !ok {
		t.Error("other instance lost")
	}
	if got := entries(t, dir); len(got) != 1 || got[0] != config.FileName {
		t.Errorf("dir entries = %v", got)
	}
}

func TestDeleteUnknown(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Delete("nope"); !errors.Is(err, config.ErrNotFound) {
		t.Errorf("err = %v", err)
	}
	if got := entries(t, dir); len(got) != 0 {
		t.Errorf("dir not empty: %v", got)
	}
}

func TestEnvInstanceLocked(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir,
		"ARRHUB_SONARR_TYPE=sonarr",
		"ARRHUB_SONARR_URL=http://sonarr:8989",
		"ARRHUB_SONARR_APIKEY=abc",
	)
	upd := config.Instance{ID: "sonarr", Type: "sonarr", Name: "X", URL: "http://y:1", APIKey: "z"}
	if err := c.Update(upd); !errors.Is(err, config.ErrLocked) {
		t.Errorf("Update err = %v", err)
	}
	if err := c.Delete("sonarr"); !errors.Is(err, config.ErrLocked) {
		t.Errorf("Delete err = %v", err)
	}
	if _, err := os.Stat(c.Path()); !os.IsNotExist(err) {
		t.Errorf("file should not exist, stat err = %v", err)
	}
	in, ok := find(c, "sonarr")
	if !ok || in.URL != "http://sonarr:8989" || in.APIKey != "abc" {
		t.Errorf("env instance changed: %+v", in)
	}
}

func TestEnvInstanceLockedFileUnchanged(t *testing.T) {
	dir := t.TempDir()
	p := writeFixture(t, dir, `{"instances":[{"id":"other","type":"radarr","name":"O","url":"http://o:1","apiKey":"k"}]}`)
	before, _ := os.ReadFile(p)
	c := mustLoad(t, dir,
		"ARRHUB_SONARR_TYPE=sonarr",
		"ARRHUB_SONARR_URL=http://sonarr:8989",
		"ARRHUB_SONARR_APIKEY=abc",
	)
	if err := c.Delete("sonarr"); !errors.Is(err, config.ErrLocked) {
		t.Errorf("err = %v", err)
	}
	after, _ := os.ReadFile(p)
	if string(before) != string(after) {
		t.Error("file changed")
	}
}

func TestFileInstanceLoaded(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, fixtureFile)
	c := mustLoad(t, dir)
	in, ok := find(c, "sonarr")
	if !ok {
		t.Fatal("not found")
	}
	if in.FromEnv || in.Type != "sonarr" || in.Name != "Sonarr" || in.URL != "http://x:8989" || in.APIKey != "k" {
		t.Errorf("got %+v", in)
	}
}

func TestEnvWinsOverFile(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, fixtureFile)
	c, err := config.Load(envFor(dir,
		"ARRHUB_SONARR_TYPE=sonarr",
		"ARRHUB_SONARR_URL=http://envhost:8989",
		"ARRHUB_SONARR_APIKEY=envkey",
	))
	if err != nil {
		t.Fatal(err)
	}
	var n int
	for _, in := range c.Instances() {
		if in.ID == "sonarr" {
			n++
			if !in.FromEnv || in.URL != "http://envhost:8989" || in.APIKey != "envkey" {
				t.Errorf("wrong instance won: %+v", in)
			}
		}
	}
	if n != 1 {
		t.Errorf("sonarr count = %d", n)
	}
	found := false
	for _, note := range c.Notices {
		if strings.Contains(strings.ToLower(note), "sonarr") {
			found = true
		}
	}
	if !found {
		t.Errorf("no notice mentioning sonarr: %v", c.Notices)
	}
}

func TestNoNoticesWithoutConflict(t *testing.T) {
	c := mustLoad(t, t.TempDir())
	if len(c.Notices) != 0 {
		t.Errorf("Notices = %v", c.Notices)
	}
}

func TestBrokenFile(t *testing.T) {
	dir := t.TempDir()
	content := "{not json"
	p := writeFixture(t, dir, content)
	_, err := config.Load(envFor(dir))
	if err == nil {
		t.Fatal("expected error")
	}
	msg := err.Error()
	if !strings.Contains(msg, p) {
		t.Errorf("error missing path: %v", err)
	}
	if !strings.Contains(msg, "delete") && !strings.Contains(msg, "repair") {
		t.Errorf("error missing delete/repair hint: %v", err)
	}
	got, rerr := os.ReadFile(p)
	if rerr != nil {
		t.Fatal(rerr)
	}
	if string(got) != content {
		t.Errorf("file changed: %q", got)
	}
}

func TestFileWithInvalidInstance(t *testing.T) {
	tests := []struct {
		name    string
		content string
	}{
		{"unknown type", `{"instances":[{"id":"x","type":"lidarr","name":"X","url":"http://x:1","apiKey":"supersecret123"}]}`},
		{"bad url", `{"instances":[{"id":"x","type":"sonarr","name":"X","url":"ftp://x","apiKey":"supersecret123"}]}`},
		{"bad id", `{"instances":[{"id":"X Y","type":"sonarr","name":"X","url":"http://x:1","apiKey":"supersecret123"}]}`},
		{"empty apikey", `{"instances":[{"id":"x","type":"sonarr","name":"X","url":"http://x:1","apiKey":""}]}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			p := writeFixture(t, dir, tt.content)
			_, err := config.Load(envFor(dir))
			if err == nil {
				t.Fatal("expected error")
			}
			if !strings.Contains(err.Error(), p) {
				t.Errorf("error missing path: %v", err)
			}
			if strings.Contains(err.Error(), "supersecret123") {
				t.Errorf("error leaks secret: %v", err)
			}
			got, _ := os.ReadFile(p)
			if string(got) != tt.content {
				t.Error("file changed")
			}
		})
	}
}

func TestDirNotWritable(t *testing.T) {
	if os.Getuid() == 0 {
		t.Skip("running as root")
	}
	dir := t.TempDir()
	if err := os.Chmod(dir, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(dir, 0o700) })
	_, err := config.Load(envFor(dir))
	if err == nil {
		t.Fatal("expected error")
	}
	if !strings.Contains(err.Error(), dir) {
		t.Errorf("error missing dir: %v", err)
	}
	if !strings.Contains(err.Error(), "PUID") {
		t.Errorf("error missing PUID hint: %v", err)
	}
}

func TestDirMissing(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "does-not-exist")
	_, err := config.Load(envFor(dir))
	if err == nil {
		t.Fatal("expected error")
	}
	if !strings.Contains(err.Error(), dir) {
		t.Errorf("error missing dir: %v", err)
	}
}

func TestLoadErrorsDoNotLeakAPIKey(t *testing.T) {
	const secret = "supersecret123"
	tests := []struct {
		name string
		env  []string
	}{
		{"bad url", []string{"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=ftp://x", "ARRHUB_SONARR_APIKEY=" + secret}},
		{"missing url", []string{"ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_APIKEY=" + secret}},
		{"bad type", []string{"ARRHUB_SONARR_TYPE=lidarr", "ARRHUB_SONARR_URL=http://x:1", "ARRHUB_SONARR_APIKEY=" + secret}},
		{"no type", []string{"ARRHUB_SONARR_URL=http://x:1", "ARRHUB_SONARR_APIKEY=" + secret}},
		{"bad id", []string{"ARRHUB_SO.NARR_TYPE=sonarr", "ARRHUB_SO.NARR_URL=http://x:1", "ARRHUB_SO.NARR_APIKEY=" + secret}},
		{"duplicate id", []string{"ARRHUB_Sonarr_TYPE=sonarr", "ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=http://x:1", "ARRHUB_SONARR_APIKEY=" + secret}},
		{"bad port", []string{"ARRHUB_PORT=abc", "ARRHUB_SONARR_TYPE=sonarr", "ARRHUB_SONARR_URL=http://x:1", "ARRHUB_SONARR_APIKEY=" + secret}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := config.Load(envFor(t.TempDir(), tt.env...))
			if err == nil {
				t.Fatal("expected error")
			}
			if strings.Contains(err.Error(), secret) {
				t.Errorf("error leaks API key: %v", err)
			}
		})
	}
}

func TestAddErrorsDoNotLeakAPIKey(t *testing.T) {
	const secret = "supersecret123"
	c := mustLoad(t, t.TempDir())
	in := validInstance()
	in.URL = "ftp://x"
	in.APIKey = secret
	err := c.Add(in)
	if err == nil {
		t.Fatal("expected error")
	}
	if strings.Contains(err.Error(), secret) {
		t.Errorf("error leaks API key: %v", err)
	}
}

func TestTrustedProxiesDefaultIsEmpty(t *testing.T) {
	c := mustLoad(t, t.TempDir())
	if len(c.TrustedProxies) != 0 {
		t.Errorf("TrustedProxies = %v, want empty", c.TrustedProxies)
	}
}

func TestTrustedProxies(t *testing.T) {
	p := netip.MustParsePrefix
	tests := []struct {
		name string
		val  string
		want []netip.Prefix
	}{
		{"cidr", "10.0.0.0/8", []netip.Prefix{p("10.0.0.0/8")}},
		{"single ipv4", "192.168.1.5", []netip.Prefix{p("192.168.1.5/32")}},
		{"single ipv6", "2001:db8::1", []netip.Prefix{p("2001:db8::1/128")}},
		{"ipv6 cidr", "fd00::/8", []netip.Prefix{p("fd00::/8")}},
		{"list", "10.0.0.0/8,172.16.0.5,fd00::/8", []netip.Prefix{p("10.0.0.0/8"), p("172.16.0.5/32"), p("fd00::/8")}},
		{"spaces", " 10.0.0.0/8 , 172.16.0.5 ,\tfd00::/8 ", []netip.Prefix{p("10.0.0.0/8"), p("172.16.0.5/32"), p("fd00::/8")}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := mustLoad(t, t.TempDir(), "ARRHUB_TRUSTED_PROXIES="+tt.val)
			if !slices.Equal(c.TrustedProxies, tt.want) {
				t.Errorf("TrustedProxies = %v, want %v", c.TrustedProxies, tt.want)
			}
		})
	}
}

func TestTrustedProxiesInvalidEntry(t *testing.T) {
	tests := []struct {
		val string
		bad string
	}{
		{"nonsense", "nonsense"},
		{"10.0.0.0/33", "10.0.0.0/33"},
		{"10.0.0.0/8,proxy.local", "proxy.local"},
		{"10.0.0.0/8, 300.1.1.1", "300.1.1.1"},
		{"fd00::/129", "fd00::/129"},
		{"10.0.0.1/", "10.0.0.1/"},
		{"10.0.0.0/8,,172.16.0.1", ""},
	}
	for _, tt := range tests {
		t.Run(tt.val, func(t *testing.T) {
			_, err := config.Load(envFor(t.TempDir(), "ARRHUB_TRUSTED_PROXIES="+tt.val))
			if err == nil {
				t.Fatal("expected error")
			}
			if !strings.Contains(err.Error(), "ARRHUB_TRUSTED_PROXIES") {
				t.Errorf("error does not name ARRHUB_TRUSTED_PROXIES: %v", err)
			}
			if !strings.Contains(err.Error(), tt.bad) {
				t.Errorf("error does not name the bad entry %q: %v", tt.bad, err)
			}
		})
	}
}
