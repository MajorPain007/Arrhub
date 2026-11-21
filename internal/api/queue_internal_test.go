package api

import "testing"

func TestPercentOfEmptySizeIsZero(t *testing.T) {
	for _, c := range []struct{ size, left, want float64 }{{0, 0, 0}, {0, 5, 0}, {-1, 0, 0}, {200, 50, 75}, {3, 2, 33.3}} {
		if got := percent(c.size, c.left); got != c.want {
			t.Errorf("percent(%v, %v) = %v, want %v", c.size, c.left, got, c.want)
		}
	}
}

func TestSecondsReadsArrAndSabTimes(t *testing.T) {
	for in, want := range map[string]int64{
		"00:10:00":         600,
		"0:01:30":          90,
		"1.02:03:04":       93784,
		"1:02:03:04":       93784,
		"00:00:01.5000000": 1,
		"":                 0,
		"10:00":            0,
		"1:2:3:4:5":        0,
		"x:00:00":          0,
	} {
		if got := seconds(in); got != want {
			t.Errorf("seconds(%q) = %d, want %d", in, got, want)
		}
	}
}
