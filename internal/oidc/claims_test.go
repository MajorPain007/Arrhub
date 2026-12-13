package oidc

import (
	"encoding/json"
	"testing"
	"time"
)

func TestClaimsCheck(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	n := func(d time.Duration) *float64 { v := float64(now.Add(d).Unix()); return &v }
	good := func() claims {
		return claims{Iss: "https://id", Aud: audience{"app"}, Sub: "s", Nonce: "n", Exp: n(time.Minute), Iat: n(0)}
	}
	for _, tc := range []struct {
		name string
		edit func(*claims)
		ok   bool
	}{
		{"good", func(*claims) {}, true},
		{"exp at the edge of the leeway", func(c *claims) { c.Exp = n(-60 * time.Second) }, true},
		{"exp past the leeway", func(c *claims) { c.Exp = n(-61 * time.Second) }, false},
		{"iat at the edge", func(c *claims) { c.Iat = n(60 * time.Second) }, true},
		{"iat past the edge", func(c *claims) { c.Iat = n(61 * time.Second) }, false},
		{"nbf at the edge", func(c *claims) { c.Nbf = n(60 * time.Second) }, true},
		{"nbf past the edge", func(c *claims) { c.Nbf = n(61 * time.Second) }, false},
		{"no exp", func(c *claims) { c.Exp = nil }, false},
		{"no iat", func(c *claims) { c.Iat = nil }, false},
		{"issuer", func(c *claims) { c.Iss = "https://id/" }, false},
		{"audience", func(c *claims) { c.Aud = audience{"other"} }, false},
		{"several audiences with azp", func(c *claims) { c.Aud, c.Azp = audience{"other", "app"}, "app" }, true},
		{"several audiences without azp", func(c *claims) { c.Aud = audience{"other", "app"} }, false},
		{"nonce", func(c *claims) { c.Nonce = "x" }, false},
		{"empty nonce", func(c *claims) { c.Nonce = "" }, false},
		{"no subject", func(c *claims) { c.Sub = "" }, false},
	} {
		c := good()
		tc.edit(&c)
		nonce := "n"
		if tc.name == "empty nonce" {
			nonce = ""
		}
		if err := c.check("https://id", "app", nonce, now); (err == nil) != tc.ok {
			t.Errorf("%s: check = %v, want ok %v", tc.name, err, tc.ok)
		}
	}
}

func TestAudienceAcceptsStringOrList(t *testing.T) {
	var c claims
	if err := json.Unmarshal([]byte(`{"aud":"app"}`), &c); err != nil || len(c.Aud) != 1 || c.Aud[0] != "app" {
		t.Errorf("string aud = %v, %v", c.Aud, err)
	}
	if err := json.Unmarshal([]byte(`{"aud":["a","b"]}`), &c); err != nil || len(c.Aud) != 2 {
		t.Errorf("list aud = %v, %v", c.Aud, err)
	}
	if err := json.Unmarshal([]byte(`{"aud":5}`), &c); err == nil {
		t.Error("numeric aud accepted")
	}
}
