package config_test

import (
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const authModeEnv = "ARRHUB_AUTH_MODE="

func TestAuthModeEnvAcceptsLocalAndNone(t *testing.T) {
	for _, m := range []string{"local", "none"} {
		t.Run(m, func(t *testing.T) {
			c := mustLoad(t, t.TempDir(), authModeEnv+m)
			if got := c.Auth().Mode; got != m {
				t.Errorf("Auth().Mode = %q, want %q", got, m)
			}
		})
	}
}

func TestAuthModeEnvEmptyChangesNothing(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("none"))
	if got := mustLoad(t, dir, authModeEnv).Auth().Mode; got != "none" {
		t.Errorf("Auth().Mode = %q, want none from file", got)
	}
}

func TestAuthModeEnvRejectsOtherValues(t *testing.T) {
	for _, m := range []string{"bogus", "LOCAL", "None", "OIDC", "true"} {
		t.Run(m, func(t *testing.T) {
			_, err := config.Load(envFor(t.TempDir(), authModeEnv+m))
			if err == nil || !strings.Contains(err.Error(), "ARRHUB_AUTH_MODE") {
				t.Errorf("Load error = %v, want one naming ARRHUB_AUTH_MODE", err)
			}
		})
	}
}

func TestAuthModeEnvBeatsFile(t *testing.T) {
	for _, tc := range [][2]string{{"local", "none"}, {"none", "local"}} {
		dir := t.TempDir()
		writeFixture(t, dir, authFixture(tc[0]))
		a := mustLoad(t, dir, authModeEnv+tc[1]).Auth()
		if a.Mode != tc[1] {
			t.Errorf("file %s, env %s: Mode = %q", tc[0], tc[1], a.Mode)
		}
		if a.Username != "alice" || a.PasswordHash != authHash {
			t.Errorf("credentials changed by env: %+v", a)
		}
	}
}

func TestAuthModeEnvIsNotWrittenToFile(t *testing.T) {
	dir := t.TempDir()
	p := writeFixture(t, dir, `{"instances":[],"auth":{"username":"alice","passwordHash":"`+authHash+`"}}`)
	c := mustLoad(t, dir, authModeEnv+"none")
	before, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	if a := rawAuth(t, p); a["mode"] == "none" {
		t.Errorf("env value written on load: %v", a)
	}

	a := c.Auth()
	a.Username = "bob"
	if err := c.SetAuth(a); err != nil {
		t.Fatal(err)
	}
	if got := rawAuth(t, p); got["mode"] == "none" || got["username"] != "bob" {
		t.Errorf("file auth after SetAuth = %v (before: %s)", got, before)
	}
	if got := mustLoad(t, dir).Auth(); got.Mode == "none" || got.Username != "bob" {
		t.Errorf("reload without env: %+v", got)
	}
}

func TestAuthModeEnvDoesNotLeakIntoNextStart(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("local"))
	mustLoad(t, dir, authModeEnv+"none")
	if got := mustLoad(t, dir).Auth().Mode; got != "local" {
		t.Errorf("Mode = %q after start without env, want local from file", got)
	}
}

func TestResetDeletesStoredMode(t *testing.T) {
	dir := t.TempDir()
	p := writeFixture(t, dir, authFixture("none"))
	c := mustLoad(t, dir, resetEnv(resetValue))
	if got := c.Auth(); !reflect.DeepEqual(got, config.Auth{Mode: config.ModeLocal}) {
		t.Errorf("Auth() after reset = %+v", got)
	}
	if a := rawAuth(t, p); a["mode"] == "none" {
		t.Errorf("mode none still in file: %v", a)
	}
	if got := mustLoad(t, dir, resetEnv(resetValue)).Auth().Mode; got != "local" {
		t.Errorf("Mode = %q after second start with same value", got)
	}
}
