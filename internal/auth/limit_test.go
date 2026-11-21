package auth

import (
	"fmt"
	"log/slog"
	"net/http/httptest"
	"net/netip"
	"testing"
	"testing/synctest"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

func addr(i int) string {
	return fmt.Sprintf("10.%d.%d.%d", i>>16&255, i>>8&255, i&255)
}

func TestLimiterStaysBoundedAndKeepsLocks(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("token", "API token check", false, slog.New(slog.DiscardHandler))
		for range maxFailures {
			l.fail("192.0.2.1")
		}
		for i := range 3 * maxTracked {
			l.fail(addr(i))
			if len(l.addrs) > maxTracked {
				t.Fatalf("%d addresses tracked, want at most %d", len(l.addrs), maxTracked)
			}
		}
		if l.wait("192.0.2.1") <= 0 {
			t.Error("locked address was forgotten by the flood")
		}
	})
}

func TestLimiterStaysBoundedWhenAllAreLocked(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("token", "API token check", false, slog.New(slog.DiscardHandler))
		for i := range maxTracked + 10 {
			for range maxFailures {
				l.fail(addr(i))
			}
		}
		if len(l.addrs) > maxTracked {
			t.Errorf("%d addresses tracked, want at most %d", len(l.addrs), maxTracked)
		}
	})
}

func TestLimiterSweepsStaleAddresses(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("login", "login", true, slog.New(slog.DiscardHandler))
		for i := range 20 {
			l.fail(addr(i))
		}
		time.Sleep(levelReset - sweepEvery)
		l.fail("192.0.2.1")
		time.Sleep(sweepEvery)
		l.fail("192.0.2.2")
		if len(l.addrs) != 2 {
			t.Errorf("%d addresses tracked an hour after the last sweep, want only the 2 recent ones", len(l.addrs))
		}
	})
}

func TestSender(t *testing.T) {
	a := &Auth{cfg: &config.Config{TrustedProxies: []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8")}}}
	for _, c := range []struct {
		name, remote, xff, real, want string
	}{
		{"untrusted peer", "198.51.100.1:1", "203.0.113.9", "203.0.113.8", "198.51.100.1"},
		{"trusted peer", "10.0.0.1:1", "203.0.113.9", "", "203.0.113.9"},
		{"skips trusted hops", "10.0.0.1:1", "203.0.113.9, 10.0.0.2", "", "203.0.113.9"},
		{"only trusted hops", "10.0.0.1:1", "10.0.0.3, 10.0.0.2", "", "10.0.0.3"},
		{"broken hop keeps last trusted", "10.0.0.1:1", "203.0.113.9, junk, 10.0.0.2", "", "10.0.0.2"},
		{"real ip", "10.0.0.1:1", "", "203.0.113.8", "203.0.113.8"},
		{"broken real ip", "10.0.0.1:1", "", "junk", "10.0.0.1"},
		{"ipv6 zone", "[fe80::1%eth0]:1", "", "", "fe80::/64"},
		{"mapped ipv4 hop", "10.0.0.1:1", "::ffff:203.0.113.9", "", "203.0.113.9"},
		{"mapped ipv4 real ip", "10.0.0.1:1", "", "::ffff:203.0.113.8", "203.0.113.8"},
		{"mapped ipv4 peer", "[::ffff:198.51.100.1]:1", "", "", "198.51.100.1"},
	} {
		t.Run(c.name, func(t *testing.T) {
			r := httptest.NewRequest("GET", "http://arrhub.local/", nil)
			r.RemoteAddr = c.remote
			if c.xff != "" {
				r.Header.Set("X-Forwarded-For", c.xff)
			}
			if c.real != "" {
				r.Header.Set("X-Real-IP", c.real)
			}
			if got := a.Sender(r); got != c.want {
				t.Errorf("sender = %q, want %q", got, c.want)
			}
		})
	}
}

func lockFor(l *limiter, ip string) time.Duration {
	for range maxFailures {
		l.fail(ip)
	}
	return l.wait(ip)
}

func TestLimiterStageResetsAfterADayWithoutFailureEvenWithoutSweep(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("token", "API token check", false, slog.New(slog.DiscardHandler))
		if got := lockFor(l, "192.0.2.1"); got != lockTime {
			t.Fatalf("first lock = %v, want %v", got, lockTime)
		}
		time.Sleep(levelReset)
		l.swept = time.Now()
		if got := lockFor(l, "192.0.2.1"); got != lockTime {
			t.Errorf("lock a day after the last failure = %v, want %v", got, lockTime)
		}
	})
}

func TestLimiterLockEndsExactlyAfterItsDuration(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("login", "login", true, slog.New(slog.DiscardHandler))
		lockFor(l, "192.0.2.1")
		time.Sleep(lockTime)
		if w := l.wait("192.0.2.1"); w > 0 {
			t.Errorf("wait = %v when the lock ends, want none", w)
		}
		if locks := l.locks(); len(locks) != 0 {
			t.Errorf("locks = %v when the lock ends, want none", locks)
		}
		for i := range globalFailures - maxFailures {
			l.fail(addr(i))
		}
		time.Sleep(globalLockTime)
		if locks := l.locks(); len(locks) != 0 {
			t.Errorf("locks = %v when the brake ends, want none", locks)
		}
	})
}

func TestLimiterFailureExactlyAWindowOldIsDropped(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("token", "API token check", false, slog.New(slog.DiscardHandler))
		for range maxFailures - 1 {
			l.fail("192.0.2.1")
		}
		time.Sleep(failWindow)
		for range maxFailures - 1 {
			l.fail("192.0.2.1")
		}
		if w := l.wait("192.0.2.1"); w > 0 {
			t.Errorf("locked by failures from a full window ago, wait %v", w)
		}
	})
}

func TestLimiterPrunesToItsLowMark(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("token", "API token check", false, slog.New(slog.DiscardHandler))
		for i := range maxTracked {
			l.addrs[addr(i)] = &strikes{last: time.Now(), lockedUntil: time.Now().Add(lockTime)}
		}
		l.fail("192.0.2.1")
		if len(l.addrs) != 9000 {
			t.Errorf("%d addresses after pruning, want 9000", len(l.addrs))
		}
	})
}

func TestTokenFailuresFromManyAddressesLockNoOtherAddress(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()})
		if err != nil {
			t.Fatal(err)
		}
		a := New(cfg, slog.New(slog.DiscardHandler))
		for i := range 2 * globalFailures {
			a.tokens.fail(addr(i))
		}
		if w := a.tokens.wait("192.0.2.1"); w > 0 {
			t.Errorf("fresh address waits %v after wrong tokens from many addresses, want no lock", w)
		}
		for _, l := range a.Locks() {
			if l.IP == allAddresses {
				t.Errorf("lock for all addresses: %+v", l)
			}
		}
		for i := range 2 * globalFailures {
			a.logins.fail(addr(i))
		}
		if a.logins.wait("192.0.2.1") <= 0 {
			t.Error("logins have no emergency brake, the test proves nothing")
		}
	})
}

func TestLimiterPruneKeepsLockedAndDropsUnlocked(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("token", "API token check", false, slog.New(slog.DiscardHandler))
		now := time.Now()
		locked := pruneTo - 1
		for i := range maxTracked {
			s := &strikes{last: now, failures: []time.Time{now}}
			if i < locked {
				s.lockedUntil = now.Add(lockTime)
			}
			l.addrs[addr(i)] = s
		}
		l.fail("192.0.2.1")
		for i := range maxTracked {
			if _, kept := l.addrs[addr(i)]; kept != (i < locked) {
				t.Errorf("address %s (locked %v) kept = %v", addr(i), i < locked, kept)
			}
		}
		if len(l.addrs) != locked+1 {
			t.Errorf("%d addresses after pruning, want %d locked plus the new one", len(l.addrs), locked)
		}
	})
}

func TestLimiterLockDoublesUpToTheCap(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLimiter("token", "API token check", false, slog.New(slog.DiscardHandler))
		for _, want := range []time.Duration{lockTime, 2 * lockTime, 4 * lockTime, 8 * lockTime, maxLockTime, maxLockTime} {
			if got := lockFor(l, "192.0.2.1"); got != want {
				t.Fatalf("lock = %v, want %v", got, want)
			}
			time.Sleep(want)
		}
	})
}
