package auth_test

import (
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

func TestChoosingNoLoginAgainDoesNotWriteTheFile(t *testing.T) {
	e := newEnv(t)
	e.want(e.setupMode("none"), http.StatusNoContent)
	file := filepath.Join(e.dir, "arrhub.json")
	before, err := os.Stat(file)
	if err != nil {
		t.Fatal(err)
	}
	e.want(e.setupMode("none"), http.StatusNoContent)
	after, err := os.Stat(file)
	if err != nil {
		t.Fatal(err)
	}
	if !os.SameFile(before, after) || !before.ModTime().Equal(after.ModTime()) {
		t.Fatal("the second request wrote arrhub.json again")
	}
}
