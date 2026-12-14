package api

import (
	"testing"
	"time"
)

func SetOverviewTTL(t *testing.T, d time.Duration) {
	t.Helper()
	old := overviewTTL
	overviewTTL = d
	t.Cleanup(func() { overviewTTL = old })
}

func SetClientLogRate(t *testing.T, n int) {
	t.Helper()
	old := clientLogRate
	clientLogRate = n
	t.Cleanup(func() { clientLogRate = old })
}
