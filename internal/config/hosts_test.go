package config_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestHostsUnsetOrEmpty(t *testing.T) {
	for _, kv := range [][]string{nil, {"ARRHUB_HOSTS="}} {
		c := mustLoad(t, t.TempDir(), kv...)
		if len(c.Hosts) != 0 {
			t.Errorf("Hosts = %v, want empty for %v", c.Hosts, kv)
		}
	}
}

func TestHostsNormalized(t *testing.T) {
	tests := []struct {
		val  string
		want []string
	}{
		{"arrhub.example.com, NAS.local.", []string{"arrhub.example.com", "nas.local"}},
		{"  Arrhub  ", []string{"arrhub"}},
		{"a.example,b.example", []string{"a.example", "b.example"}},
		{"nas.local.", []string{"nas.local"}},
	}
	for _, tt := range tests {
		t.Run(tt.val, func(t *testing.T) {
			c := mustLoad(t, t.TempDir(), "ARRHUB_HOSTS="+tt.val)
			if !slices.Equal(c.Hosts, tt.want) {
				t.Errorf("Hosts = %q, want %q", c.Hosts, tt.want)
			}
		})
	}
}

func TestHostsInvalid(t *testing.T) {
	tests := []struct {
		val string
		bad string
	}{
		{"a.example,,b.example", ""},
		{"https://x", "https://x"},
		{"x:443", "x:443"},
		{"x/y", "x/y"},
		{"foo bar", "foo bar"},
		{"*", "*"},
		{"*.example.com", "*.example.com"},
		{"a.example,", ""},
	}
	for _, tt := range tests {
		t.Run(tt.val, func(t *testing.T) {
			c, err := config.Load(envFor(t.TempDir(), "ARRHUB_HOSTS="+tt.val))
			if err == nil {
				t.Fatalf("Load succeeded with Hosts = %v, want error", c.Hosts)
			}
			if !strings.Contains(err.Error(), "ARRHUB_HOSTS") {
				t.Errorf("error %q does not name ARRHUB_HOSTS", err)
			}
			if tt.bad != "" && !strings.Contains(err.Error(), tt.bad) {
				t.Errorf("error %q does not contain the bad entry %q", err, tt.bad)
			}
			if !strings.Contains(err.Error(), "arrhub.example.com") && !strings.Contains(err.Error(), "nas.local") {
				t.Errorf("error %q has no example of the right form", err)
			}
		})
	}
}
