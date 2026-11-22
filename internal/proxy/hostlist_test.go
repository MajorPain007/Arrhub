package proxy

import (
	"maps"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
)

func TestLockedHostFieldsMatchTheInterface(t *testing.T) {
	src, err := os.ReadFile("../../web/src/lib/host.ts")
	if err != nil {
		t.Fatal(err)
	}
	set := regexp.MustCompile(`(?s)new Set\(\[(.*?)\]\)`).FindSubmatch(src)
	if set == nil || !strings.Contains(string(src), "startsWith('oidc')") {
		t.Fatal("host.ts has no locked set or no oidc prefix")
	}
	var ui []string
	for _, m := range regexp.MustCompile(`'([a-z]+)'`).FindAllSubmatch(set[1], -1) {
		ui = append(ui, string(m[1]))
	}
	slices.Sort(ui)
	if got := slices.Sorted(maps.Keys(lockedHost)); !slices.Equal(got, ui) {
		t.Errorf("proxy locks %v, host.ts locks %v", got, ui)
	}
}
