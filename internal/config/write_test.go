//go:build unix

package config_test

import (
	"os"
	"os/signal"
	"strings"
	"syscall"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestAddReportsAFailedWriteOfTheConfigFile(t *testing.T) {
	dir := t.TempDir()
	c := mustLoad(t, dir)

	var old syscall.Rlimit
	if err := syscall.Getrlimit(syscall.RLIMIT_FSIZE, &old); err != nil {
		t.Skipf("no file size limit available: %v", err)
	}
	signal.Ignore(syscall.SIGXFSZ)
	t.Cleanup(func() { signal.Reset(syscall.SIGXFSZ) })
	if err := syscall.Setrlimit(syscall.RLIMIT_FSIZE, &syscall.Rlimit{Cur: 1, Max: old.Max}); err != nil {
		t.Skipf("cannot lower the file size limit: %v", err)
	}
	err := c.Add(config.Instance{ID: "a", Type: "sonarr", Name: "A", URL: "http://x:8989", APIKey: "k"})
	if restore := syscall.Setrlimit(syscall.RLIMIT_FSIZE, &old); restore != nil {
		t.Fatalf("cannot restore the file size limit: %v", restore)
	}
	if err == nil || !strings.Contains(err.Error(), "cannot write") {
		t.Fatalf("Add = %v, want an error that says the config file could not be written", err)
	}
	if _, ok := find(c, "a"); ok {
		t.Error("the instance is listed although writing the file failed")
	}
	if entries, _ := os.ReadDir(dir); len(entries) != 0 {
		t.Errorf("the directory holds %d leftovers after the failed write", len(entries))
	}
}
