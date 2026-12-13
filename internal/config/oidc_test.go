package config_test

import (
	"errors"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	issuerEnv = "ARRHUB_OIDC_ISSUER="
	clientEnv = "ARRHUB_OIDC_CLIENT_ID="
	secretEnv = "ARRHUB_OIDC_CLIENT_SECRET="
)

func TestOIDCFromEnvIsLocked(t *testing.T) {
	c := mustLoad(t, t.TempDir(), issuerEnv+"https://id.example.com/", clientEnv+"arrhub", secretEnv+"s3cret-value")
	want := config.OIDC{Issuer: "https://id.example.com", ClientID: "arrhub", ClientSecret: "s3cret-value"}
	if got := c.OIDC(); got != want {
		t.Errorf("OIDC() = %+v, want %+v", got, want)
	}
	if !c.OIDCLocked() {
		t.Error("OIDCLocked() = false with ARRHUB_OIDC_* set")
	}
	if err := c.SetOIDC(config.OIDC{Issuer: "https://other.example.com", ClientID: "x", ClientSecret: "y"}); !errors.Is(err, config.ErrOIDCLocked) {
		t.Errorf("SetOIDC with env = %v, want ErrOIDCLocked", err)
	}
	if _, err := os.Stat(c.Path()); err == nil {
		t.Error("arrhub.json written although OIDC is set by env")
	}
}

func TestOIDCEnvNeedsAllThree(t *testing.T) {
	for _, tc := range []struct {
		env     []string
		missing string
	}{
		{[]string{issuerEnv + "https://id.example.com", clientEnv + "arrhub"}, "ARRHUB_OIDC_CLIENT_SECRET"},
		{[]string{secretEnv + "s"}, "ARRHUB_OIDC_ISSUER"},
		{[]string{issuerEnv + "https://id.example.com", secretEnv + "s"}, "ARRHUB_OIDC_CLIENT_ID"},
	} {
		_, err := config.Load(envFor(t.TempDir(), tc.env...))
		if err == nil || !strings.Contains(err.Error(), tc.missing) {
			t.Errorf("env %v: Load error = %v, want one naming %s", tc.env, err, tc.missing)
		}
	}
}

func TestOIDCIssuerMustBeHTTPSExceptLocal(t *testing.T) {
	for _, ok := range []string{"https://id.example.com", "http://localhost:1411", "http://127.0.0.1:1411", "http://192.0.2.10", "http://[::1]:8080"} {
		if err := config.CheckIssuer(ok); err != nil {
			t.Errorf("CheckIssuer(%q) = %v, want nil", ok, err)
		}
	}
	for _, bad := range []string{"", "http://id.example.com", "ftp://id.example.com", "https://", "https://user:pw@id.example.com", "id.example.com", "https://id.example.com?x=1", "https://id.example.com#a"} {
		if err := config.CheckIssuer(bad); err == nil {
			t.Errorf("CheckIssuer(%q) = nil, want an error", bad)
		}
	}
	_, err := config.Load(envFor(t.TempDir(), issuerEnv+"http://id.example.com", clientEnv+"a", secretEnv+"b"))
	if err == nil || !strings.Contains(err.Error(), "ARRHUB_OIDC_ISSUER") {
		t.Errorf("Load with http issuer = %v, want an error naming ARRHUB_OIDC_ISSUER", err)
	}
}

func TestSetOIDCKeepsSecretWhenEmptyAndWritesOnlyOnChange(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if c.OIDCLocked() {
		t.Fatal("OIDCLocked() = true without env")
	}
	if err := c.SetOIDC(config.OIDC{Issuer: "https://id.example.com/", ClientID: "arrhub", ClientSecret: "first-secret"}); err != nil {
		t.Fatal(err)
	}
	if err := c.SetOIDC(config.OIDC{Issuer: "https://id.example.com", ClientID: "arrhub2"}); err != nil {
		t.Fatal(err)
	}
	want := config.OIDC{Issuer: "https://id.example.com", ClientID: "arrhub2", ClientSecret: "first-secret"}
	if got := mustLoad(t, dir).OIDC(); got != want {
		t.Errorf("after reload OIDC() = %+v, want %+v", got, want)
	}
	if err := os.Chmod(dir, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(dir, 0o700) })
	if err := c.SetOIDC(config.OIDC{Issuer: "https://id.example.com", ClientID: "arrhub2"}); err != nil {
		t.Errorf("unchanged SetOIDC tried to write: %v", err)
	}
	if err := c.SetOIDC(config.OIDC{Issuer: "https://other.example.com", ClientID: "arrhub2"}); !errors.Is(err, config.ErrInvalidOIDC) || !strings.Contains(err.Error(), "secret") {
		t.Errorf("SetOIDC with a new issuer and no secret = %v, want ErrInvalidOIDC asking for the secret", err)
	}
	if err := c.SetOIDC(config.OIDC{Issuer: "http://id.example.com", ClientID: "x"}); !errors.Is(err, config.ErrInvalidOIDC) {
		t.Errorf("SetOIDC with http issuer = %v, want ErrInvalidOIDC", err)
	}
}

func TestOIDCComplete(t *testing.T) {
	if (config.OIDC{Issuer: "https://a", ClientID: "b"}).Missing() == "" {
		t.Error("Missing() empty without secret")
	}
	if m := (config.OIDC{}).Missing(); !strings.Contains(m, "issuer") || !strings.Contains(m, "client ID") || !strings.Contains(m, "client secret") {
		t.Errorf("Missing() = %q", m)
	}
	if m := (config.OIDC{Issuer: "https://a", ClientID: "b", ClientSecret: "c"}).Missing(); m != "" {
		t.Errorf("Missing() = %q for a complete setting", m)
	}
}

func TestAuthModeOIDCFromEnvAndFile(t *testing.T) {
	if got := mustLoad(t, t.TempDir(), authModeEnv+"oidc").Auth().Mode; got != config.ModeOIDC {
		t.Errorf("env oidc: Mode = %q", got)
	}
	dir := t.TempDir()
	writeFixture(t, dir, authFixture("oidc"))
	if got := mustLoad(t, dir).Auth().Mode; got != config.ModeOIDC {
		t.Errorf("file oidc: Mode = %q", got)
	}
}

func TestModeOIDCWithoutSettingsGivesANotice(t *testing.T) {
	c := mustLoad(t, t.TempDir(), authModeEnv+"oidc")
	if !slices.ContainsFunc(c.Notices, func(n string) bool { return strings.Contains(n, "missing: issuer, client ID, client secret") }) {
		t.Errorf("Notices = %v", c.Notices)
	}
	c = mustLoad(t, t.TempDir(), authModeEnv+"oidc", issuerEnv+"https://id.example.com", clientEnv+"a", secretEnv+"b")
	if len(c.Notices) != 0 {
		t.Errorf("Notices = %v with complete settings", c.Notices)
	}
}

func TestPublicURLHostIsAllowed(t *testing.T) {
	c := mustLoad(t, t.TempDir(), "ARRHUB_HOSTS=nas.local", "ARRHUB_PUBLIC_URL=https://Arrhub.Example.com/")
	if !slices.Contains(c.Hosts, "arrhub.example.com") || !slices.Contains(c.Hosts, "nas.local") {
		t.Errorf("Hosts = %v", c.Hosts)
	}
	if c.PublicURL != "https://arrhub.example.com" {
		t.Errorf("PublicURL = %q", c.PublicURL)
	}
	for _, bad := range []string{"arrhub.example.com", "ftp://x", "https://x/sub", "https://u:p@x", "https://x?a=1"} {
		_, err := config.Load(envFor(t.TempDir(), "ARRHUB_PUBLIC_URL="+bad))
		if err == nil || !strings.Contains(err.Error(), "ARRHUB_PUBLIC_URL") {
			t.Errorf("ARRHUB_PUBLIC_URL=%q: Load error = %v", bad, err)
		}
	}
}
