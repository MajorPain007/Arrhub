package config_test

import (
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func shortInstance(short string) config.Instance {
	return config.Instance{ID: "kid", Type: "sonarr", Name: "Kid", URL: "http://x:8989", APIKey: "k", Short: short}
}

func TestEnvInstanceShort(t *testing.T) {
	c := mustLoad(t, t.TempDir(),
		"ARRHUB_X_TYPE=sonarr",
		"ARRHUB_X_URL=http://x:8989",
		"ARRHUB_X_APIKEY=abc",
		"ARRHUB_X_SHORT=Ani",
	)
	in, ok := find(c, "x")
	if !ok {
		t.Fatalf("x not found in %v", c.Instances())
	}
	if in.Short != "Ani" {
		t.Errorf("Short = %q, want Ani", in.Short)
	}
}

func TestEnvInstanceWithoutShortHasEmptyShort(t *testing.T) {
	c := mustLoad(t, t.TempDir(), "ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL=http://x:8989", "ARRHUB_X_APIKEY=abc")
	if in, _ := find(c, "x"); in.Short != "" {
		t.Errorf("Short = %q, want empty", in.Short)
	}
}

func TestEnvInstanceShortAcceptsEmptyDigitsAndUmlauts(t *testing.T) {
	for _, short := range []string{"", "A", "42", "a1B", "Kür"} {
		c := mustLoad(t, t.TempDir(),
			"ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL=http://x:8989", "ARRHUB_X_APIKEY=abc", "ARRHUB_X_SHORT="+short)
		if in, _ := find(c, "x"); in.Short != short {
			t.Errorf("Short = %q, want %q", in.Short, short)
		}
	}
}

func TestEnvInstanceShortErrors(t *testing.T) {
	base := []string{"ARRHUB_X_TYPE=sonarr", "ARRHUB_X_URL=http://x:8989", "ARRHUB_X_APIKEY=abc"}
	tests := []struct {
		name string
		env  []string
		want string
	}{
		{"too long", append(base[:3:3], "ARRHUB_X_SHORT=Anim"), "ARRHUB_X_SHORT"},
		{"hyphen", append(base[:3:3], "ARRHUB_X_SHORT=a-b"), "ARRHUB_X_SHORT"},
		{"space", append(base[:3:3], "ARRHUB_X_SHORT=a b"), "ARRHUB_X_SHORT"},
		{"punctuation", append(base[:3:3], "ARRHUB_X_SHORT=K!"), "ARRHUB_X_SHORT"},
		{"short without type", []string{"ARRHUB_X_SHORT=Ani", "ARRHUB_X_URL=http://x:8989", "ARRHUB_X_APIKEY=abc"}, "ARRHUB_X_TYPE is missing"},
		{"only short", []string{"ARRHUB_X_SHORT=Ani"}, "ARRHUB_X_SHORT is set but ARRHUB_X_TYPE is missing"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := config.Load(envFor(t.TempDir(), tt.env...))
			if err == nil {
				t.Fatal("expected error")
			}
			if !strings.Contains(err.Error(), tt.want) {
				t.Errorf("error does not contain %q: %v", tt.want, err)
			}
		})
	}
}

func TestAddAndUpdateStoreShortInFile(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)
	if err := c.Add(shortInstance("Kid")); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(c.Path())
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(raw), `"short": "Kid"`) && !strings.Contains(string(raw), `"short":"Kid"`) {
		t.Errorf("arrhub.json has no short field: %s", raw)
	}
	if in, _ := find(mustLoad(t, dir), "kid"); in.Short != "Kid" {
		t.Errorf("after reload Short = %q, want Kid", in.Short)
	}

	upd := shortInstance("Ani")
	upd.APIKey = ""
	if err := c.Update(upd); err != nil {
		t.Fatal(err)
	}
	if in, _ := find(mustLoad(t, dir), "kid"); in.Short != "Ani" {
		t.Errorf("after Update Short = %q, want Ani", in.Short)
	}

	upd.Short = ""
	if err := c.Update(upd); err != nil {
		t.Fatal(err)
	}
	if in, _ := find(mustLoad(t, dir), "kid"); in.Short != "" {
		t.Errorf("after clearing Short = %q, want empty", in.Short)
	}
}

func TestAddAllowsThreeRunesNotThreeBytes(t *testing.T) {
	c := mustLoad(t, t.TempDir())
	if err := c.Add(shortInstance("Kür")); err != nil {
		t.Fatalf("Add with 3 runes (4 bytes): %v", err)
	}
	upd := shortInstance("Üb1")
	upd.APIKey = ""
	if err := c.Update(upd); err != nil {
		t.Fatalf("Update with 3 runes: %v", err)
	}
}

func TestAddAndUpdateRejectInvalidShort(t *testing.T) {
	for _, short := range []string{"Kids", "K!", "a-b", "a b", "toolong", "ÜÜÜÜ"} {
		t.Run(short, func(t *testing.T) {
			dir := t.TempDir()
			c := mustLoad(t, dir)
			if err := c.Add(shortInstance(short)); !errors.Is(err, config.ErrInvalid) {
				t.Errorf("Add error = %v, want ErrInvalid", err)
			}
			if _, ok := find(c, "kid"); ok {
				t.Error("rejected instance was stored")
			}
			if err := c.Add(shortInstance("Kid")); err != nil {
				t.Fatal(err)
			}
			upd := shortInstance(short)
			upd.APIKey = ""
			if err := c.Update(upd); !errors.Is(err, config.ErrInvalid) {
				t.Errorf("Update error = %v, want ErrInvalid", err)
			}
			if in, _ := find(mustLoad(t, dir), "kid"); in.Short != "Kid" {
				t.Errorf("Short after rejected Update = %q, want Kid", in.Short)
			}
		})
	}
}
