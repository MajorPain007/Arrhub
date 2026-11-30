package api

import (
	"testing"
	"time"
)

func HistoryTimeout() time.Duration { return historyTimeout }

func SetHistoryTimeout(t *testing.T, d time.Duration) {
	t.Helper()
	old := historyTimeout
	historyTimeout = d
	t.Cleanup(func() { historyTimeout = old })
}
