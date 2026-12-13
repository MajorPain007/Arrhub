package auth

import (
	"cmp"
	"log/slog"
	"math"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	failWindow     = 15 * time.Minute
	maxFailures    = 5
	lockTime       = 60 * time.Second
	maxLockTime    = 15 * time.Minute
	levelReset     = 24 * time.Hour
	globalFailures = 50
	globalLockTime = 5 * time.Minute
	maxTracked     = 10000
	pruneTo        = maxTracked * 9 / 10
	sweepEvery     = time.Hour
	allAddresses   = "all"
)

type Lock struct {
	IP      string `json:"ip"`
	Kind    string `json:"kind"`
	Seconds int    `json:"seconds"`
}

type strikes struct {
	failures    []time.Time
	last        time.Time
	lockedUntil time.Time
	lockTime    time.Duration
}

func (s *strikes) add(now time.Time, threshold int, d time.Duration) bool {
	s.last = now
	s.failures = append(slices.DeleteFunc(s.failures, func(t time.Time) bool { return now.Sub(t) >= failWindow }), now)
	if len(s.failures) < threshold {
		return false
	}
	s.failures, s.lockedUntil, s.lockTime = nil, now.Add(d), d
	return true
}

type limiter struct {
	kind   string
	what   string
	global bool
	log    *slog.Logger

	mu    sync.Mutex
	addrs map[string]*strikes
	all   strikes
	swept time.Time
}

func newLimiter(kind, what string, global bool, log *slog.Logger) *limiter {
	return &limiter{kind: kind, what: what, global: global, log: log, addrs: map[string]*strikes{}, swept: time.Now()}
}

func (l *limiter) wait(ip string) time.Duration {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	wait := l.all.lockedUntil.Sub(now)
	if s, ok := l.addrs[ip]; ok {
		wait = max(wait, s.lockedUntil.Sub(now))
	}
	return wait
}

func (l *limiter) fail(ip string) {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	switch {
	case len(l.addrs) >= maxTracked:
		l.prune(now, pruneTo)
	case now.Sub(l.swept) >= sweepEvery:
		l.prune(now, maxTracked)
	}
	s := l.addrs[ip]
	if s == nil {
		s = &strikes{}
		l.addrs[ip] = s
	}
	if s.lockedUntil.After(now) {
		return
	}
	if now.Sub(s.last) >= levelReset {
		s.lockTime = 0
	}
	next := lockTime
	if s.lockTime > 0 {
		next = min(2*s.lockTime, maxLockTime)
	}
	if s.add(now, maxFailures, next) {
		l.log.Warn(l.what+" locked for this address after too many failures", "kind", l.kind, "ip", ip, "seconds", int(next.Seconds()))
	} else {
		l.log.Warn(l.what+" failed", "ip", ip, "failures", len(s.failures))
	}
	if l.global && !l.all.lockedUntil.After(now) && l.all.add(now, globalFailures, globalLockTime) {
		l.log.Warn(l.what+" locked for all addresses after too many failures", "kind", l.kind, "ip", allAddresses, "seconds", int(globalLockTime.Seconds()))
	}
}

func (l *limiter) prune(now time.Time, keep int) {
	l.swept = now
	for ip, s := range l.addrs {
		if now.Sub(s.last) >= levelReset || len(l.addrs) >= keep && !s.lockedUntil.After(now) {
			delete(l.addrs, ip)
		}
	}
	for ip := range l.addrs {
		if len(l.addrs) < keep {
			return
		}
		delete(l.addrs, ip)
	}
}

func (l *limiter) locks() []Lock {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	var out []Lock
	if wait := l.all.lockedUntil.Sub(now); wait > 0 {
		out = append(out, Lock{IP: allAddresses, Kind: l.kind, Seconds: seconds(wait)})
	}
	for ip, s := range l.addrs {
		if wait := s.lockedUntil.Sub(now); wait > 0 {
			out = append(out, Lock{IP: ip, Kind: l.kind, Seconds: seconds(wait)})
		}
	}
	return out
}

func (a *Auth) Locks() []Lock {
	out := append(append([]Lock{}, a.logins.locks()...), a.tokens.locks()...)
	slices.SortFunc(out, func(x, y Lock) int { return cmp.Or(cmp.Compare(x.Kind, y.Kind), cmp.Compare(x.IP, y.IP)) })
	return out
}

func seconds(d time.Duration) int {
	return int(math.Ceil(d.Seconds()))
}

func tooMany(w http.ResponseWriter, wait time.Duration, what string) {
	secs := strconv.Itoa(seconds(wait))
	w.Header().Set("Retry-After", secs)
	respond.Coded(w, http.StatusTooManyRequests, "too_many", "too many "+what+", try again in "+secs+" s", map[string]string{"seconds": secs})
}

func (a *Auth) Sender(r *http.Request) string {
	peer, _ := netip.ParseAddrPort(r.RemoteAddr)
	addr := peer.Addr().Unmap()
	if a.trusted(addr) {
		hops := r.Header.Values("X-Forwarded-For")
		if len(hops) == 0 {
			hops = []string{r.Header.Get("X-Real-IP")}
		}
		for _, h := range slices.Backward(strings.Split(strings.Join(hops, ","), ",")) {
			hop, err := netip.ParseAddr(strings.TrimSpace(h))
			if err != nil {
				break
			}
			addr = hop.Unmap()
			if !a.trusted(addr) {
				break
			}
		}
	}
	if addr.Is6() {
		p, _ := addr.Prefix(64)
		return p.String()
	}
	return addr.String()
}

func (a *Auth) trusted(addr netip.Addr) bool {
	return slices.ContainsFunc(a.cfg.TrustedProxies, func(p netip.Prefix) bool { return p.Contains(addr) })
}
