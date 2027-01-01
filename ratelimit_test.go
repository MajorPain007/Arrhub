package main

import (
	"bytes"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	victim      = "198.51.100.7:4711"
	otherClient = "198.51.100.8:4711"
	adminAddr   = "203.0.113.250:1"
	proxyAddr   = "10.0.0.1:4711"
	wrongPass   = "definitely the wrong one"
)

type rlEnv struct {
	t     *testing.T
	h     http.Handler
	logs  *bytes.Buffer
	admin []string
}

func newRLEnv(t *testing.T, proxies string, setup bool) *rlEnv {
	t.Helper()
	env := []string{"ARRHUB_HOSTS=example.com,arrhub.local", "ARRHUB_CONFIG_DIR=" + t.TempDir()}
	if proxies != "" {
		env = append(env, "ARRHUB_TRUSTED_PROXIES="+proxies)
	}
	cfg, err := config.Load(env)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	logs := &bytes.Buffer{}
	log := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e := &rlEnv{t: t, h: routes(cfg, log), logs: logs}
	if setup {
		e.setup()
	}
	return e
}

func (e *rlEnv) setup() {
	t := e.t
	t.Helper()
	rec := e.at(adminAddr, http.MethodPost, "/api/auth/setup", setupBody, "X-Arrhub", "1")
	if rec.Code != http.StatusNoContent {
		t.Fatalf("setup = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
	for _, c := range rec.Result().Cookies() {
		if c.Name == "arrhub_session" {
			e.admin = []string{"X-Arrhub", "1", "Cookie", c.Name + "=" + c.Value}
		}
	}
	if e.admin == nil {
		t.Fatal("setup did not set the session cookie")
	}
}

func (e *rlEnv) at(remote, method, target, body string, headers ...string) *httptest.ResponseRecorder {
	e.t.Helper()
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	r.RemoteAddr = remote
	for i := 0; i+1 < len(headers); i += 2 {
		r.Header.Add(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, r)
	return rec
}

func (e *rlEnv) failLogin(remote string, headers ...string) *httptest.ResponseRecorder {
	e.t.Helper()
	headers = append([]string{"X-Arrhub", "1"}, headers...)
	return e.at(remote, http.MethodPost, "/api/auth/login", `{"username":"admin","password":"`+wrongPass+`"}`, headers...)
}

func (e *rlEnv) goodLogin(remote string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.at(remote, http.MethodPost, "/api/auth/login", `{"username":"admin","password":"`+adminPassword+`"}`, "X-Arrhub", "1")
}

func (e *rlEnv) session(remote string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.at(remote, http.MethodGet, "/api/instances", "", e.admin...)
}

func (e *rlEnv) strictTrip(remote string, headers ...string) *httptest.ResponseRecorder {
	e.t.Helper()
	for i := range 5 {
		if rec := e.failLogin(remote, headers...); rec.Code != http.StatusUnauthorized {
			e.t.Fatalf("failure %d from %s = %d, want 401 (body %q)", i+1, remote, rec.Code, rec.Body.String())
		}
	}
	rec := e.failLogin(remote, headers...)
	if rec.Code != http.StatusTooManyRequests {
		e.t.Fatalf("attempt 6 from %s = %d, want 429", remote, rec.Code)
	}
	return rec
}

func (e *rlEnv) trip(remote string, headers ...string) *httptest.ResponseRecorder {
	e.t.Helper()
	for range 6 {
		rec := e.failLogin(remote, headers...)
		if rec.Code == http.StatusTooManyRequests {
			return rec
		}
		if rec.Code != http.StatusUnauthorized {
			e.t.Fatalf("failure from %s = %d, want 401", remote, rec.Code)
		}
	}
	e.t.Fatalf("%s not locked after 6 failures", remote)
	return nil
}

func (e *rlEnv) expectOpen(remote string) {
	e.t.Helper()
	if rec := e.failLogin(remote); rec.Code != http.StatusUnauthorized {
		e.t.Errorf("failure from %s = %d, want 401 (not locked)", remote, rec.Code)
	}
}

func (e *rlEnv) expectLocked(remote string) {
	e.t.Helper()
	if rec := e.failLogin(remote); rec.Code != http.StatusTooManyRequests {
		e.t.Errorf("failure from %s = %d, want 429 (locked)", remote, rec.Code)
	}
}

func (e *rlEnv) warnLines() []string {
	var out []string
	for _, l := range strings.Split(e.logs.String(), "\n") {
		if strings.Contains(l, "level=WARN") && strings.Contains(l, "login locked") {
			out = append(out, l)
		}
	}
	return out
}

func retryAfter(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want 429", rec.Code)
	}
	v := rec.Header().Get("Retry-After")
	if v == "" {
		t.Fatal("429 lacks Retry-After")
	}
	if msg := errorMessage(t, rec); !strings.Contains(msg, v) {
		t.Errorf("error %q does not contain the seconds %q", msg, v)
	}
	return v
}

func TestRateLimitLoginLockAfterFiveFailuresWithRetryAfter(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		rec := e.strictTrip(victim)
		if got := retryAfter(t, rec); got != "60" {
			t.Errorf("Retry-After = %q, want 60", got)
		}
		e.expectOpen(otherClient)
		time.Sleep(61 * time.Second)
		e.expectOpen(victim)
	})
}

func TestRateLimitPasswordChangeCheckCountsAsLoginFailure(t *testing.T) {
	e := newRLEnv(t, "", true)
	for i := range 5 {
		rec := e.at(victim, http.MethodPost, "/api/auth/password", `{"current":"`+wrongPass+`","new":"another long passphrase here"}`, e.admin...)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("wrong current password %d = %d, want 403", i+1, rec.Code)
		}
	}
	rec := e.goodLogin(victim)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("login after 5 wrong current passwords = %d, want 429", rec.Code)
	}
	if len(rec.Result().Cookies()) != 0 {
		t.Error("locked login set a cookie")
	}
	if rec := e.session(victim); rec.Code != http.StatusOK {
		t.Errorf("valid token = %d, want 200", rec.Code)
	}
}

func TestRateLimitLockDurationDoublesUpToCap(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		for i, want := range []string{"60", "120", "240", "480", "900", "900"} {
			rec := e.trip(victim)
			if got := retryAfter(t, rec); got != want {
				t.Fatalf("lock %d: Retry-After = %s, want %s", i+1, got, want)
			}
			secs, err := strconv.Atoi(want)
			if err != nil {
				t.Fatal(err)
			}
			time.Sleep(time.Duration(secs)*time.Second + time.Second)
		}
	})
}

func TestRateLimitDoublingExpiresAfter24HoursWithoutFailure(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		e.trip(victim)
		time.Sleep(61 * time.Second)
		if got := retryAfter(t, e.trip(victim)); got != "120" {
			t.Fatalf("second lock Retry-After = %s, want 120", got)
		}
		time.Sleep(121*time.Second + 25*time.Hour)
		if got := retryAfter(t, e.trip(victim)); got != "60" {
			t.Errorf("lock after 24 h quiet Retry-After = %s, want 60", got)
		}
	})
}

func TestRateLimitDoublingStaysWithin24HoursOfFailures(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		e.trip(victim)
		time.Sleep(61 * time.Second)
		e.trip(victim)
		time.Sleep(121*time.Second + 12*time.Hour)
		if got := retryAfter(t, e.trip(victim)); got != "240" {
			t.Errorf("lock after 12 h Retry-After = %s, want 240", got)
		}
	})
}

func TestRateLimitOldFailuresDoNotCount(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		for range 4 {
			e.expectOpen(victim)
		}
		time.Sleep(15*time.Minute + time.Second)
		for range 5 {
			e.expectOpen(victim)
		}
		e.expectLocked(victim)
	})
}

func TestRateLimitFailuresInsideWindowAccumulate(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		for range 3 {
			e.expectOpen(victim)
		}
		time.Sleep(10 * time.Minute)
		e.expectOpen(victim)
		e.expectOpen(victim)
		e.expectLocked(victim)
	})
}

func TestRateLimitRequestsDuringLockAreNotCounted(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		e.strictTrip(victim)
		for range 100 {
			e.expectLocked(victim)
		}
		time.Sleep(61 * time.Second)
		for range 5 {
			e.expectOpen(victim)
		}
		e.expectLocked(victim)
	})
}

func TestRateLimitLockedAddressDoesNotAffectOthers(t *testing.T) {
	e := newRLEnv(t, "", false)
	e.strictTrip(victim)
	for _, other := range []string{otherClient, "203.0.113.9:1", "[2001:db8::1]:1"} {
		e.expectOpen(other)
	}
}

func TestRateLimitIPv6CountsPerSlash64(t *testing.T) {
	e := newRLEnv(t, "", false)
	for i := range 3 {
		e.expectOpen(fmt.Sprintf("[2001:db8:1:2::%x]:4711", i+1))
	}
	e.expectOpen("[2001:db8:1:2:aaaa:bbbb:cccc:dddd]:4711")
	e.expectOpen("[2001:db8:1:2::99]:4711")
	e.expectLocked("[2001:db8:1:2::1234]:4711")
	e.expectOpen("[2001:db8:1:3::1]:4711")
}

func TestRateLimitMappedIPv4CountsAsIPv4(t *testing.T) {
	e := newRLEnv(t, "", false)
	e.expectOpen("198.51.100.7:1")
	e.expectOpen("[::ffff:198.51.100.7]:2")
	e.expectOpen("198.51.100.7:3")
	e.expectOpen("[::ffff:198.51.100.7]:4")
	e.expectOpen("198.51.100.7:5")
	e.expectLocked("198.51.100.7:6")
	e.expectLocked("[::ffff:198.51.100.7]:7")
	e.expectOpen("[::ffff:198.51.100.8]:7")
}

func TestRateLimitCorrectPasswordDuringLoginLockIs429WithoutCookie(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip(victim)
	rec := e.goodLogin(victim)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("correct login during lock = %d, want 429", rec.Code)
	}
	retryAfter(t, rec)
	if len(rec.Result().Cookies()) != 0 {
		t.Error("locked login set a cookie")
	}
	if rec := e.goodLogin(otherClient); rec.Code != http.StatusNoContent {
		t.Errorf("correct login from another address = %d, want 204", rec.Code)
	}
}

func TestRateLimitForgedForwardedForDoesNotHelpWithoutTrustedProxy(t *testing.T) {
	e := newRLEnv(t, "", false)
	for i := range 5 {
		if rec := e.failLogin(victim, "X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i+1), "X-Real-IP", fmt.Sprintf("192.0.2.%d", i+1)); rec.Code != http.StatusUnauthorized {
			t.Fatalf("failure %d = %d, want 401", i+1, rec.Code)
		}
	}
	if rec := e.failLogin(victim, "X-Forwarded-For", "203.0.113.200", "X-Real-IP", "192.0.2.200"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("failure with a fresh forged X-Forwarded-For = %d, want 429", rec.Code)
	}
}

func TestRateLimitDockerPeerWithoutTrustedProxiesIsNamedInTheLog(t *testing.T) {
	for _, c := range []struct {
		remote, proxies string
		want            bool
	}{{"172.18.0.3:1", "", true}, {"172.18.0.3:1", "172.18.0.0/16", false}, {victim, "", false}} {
		e := newRLEnv(t, c.proxies, false)
		e.failLogin(c.remote)
		if got := strings.Contains(e.logs.String(), "ARRHUB_TRUSTED_PROXIES"); got != c.want {
			t.Errorf("%s with proxies %q: hint = %v, want %v", c.remote, c.proxies, got, c.want)
		}
	}
}

func TestRateLimitForgedForwardedForCannotFrameAnotherAddress(t *testing.T) {
	e := newRLEnv(t, "", false)
	for range 5 {
		e.failLogin("192.0.2.50:1", "X-Forwarded-For", "198.51.100.7", "X-Real-IP", "198.51.100.7")
	}
	e.expectOpen(victim)
	e.expectLocked("192.0.2.50:1")
}

func TestRateLimitUntrustedPeerIgnoresHeadersEvenWithProxiesConfigured(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", false)
	peer := "192.0.2.50:1"
	for i := range 5 {
		e.failLogin(peer, "X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i+1))
	}
	e.expectLocked(peer)
	e.expectOpen("203.0.113.1:1")
}

func TestRateLimitTrustedProxyUsesForwardedFor(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8, 172.16.0.5", true)
	for range 5 {
		e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.7")
	}
	rec := e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.7")
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("sixth failure from the same client = %d, want 429", rec.Code)
	}
	if rec := e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.8"); rec.Code != http.StatusUnauthorized {
		t.Errorf("other client behind the same proxy = %d, want 401", rec.Code)
	}
	if rec := e.failLogin("172.16.0.5:9", "X-Forwarded-For", "198.51.100.7"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("same client via the second proxy (single IP entry) = %d, want 429", rec.Code)
	}
	if rec := e.session(victim); rec.Code != http.StatusOK {
		t.Errorf("valid token = %d, want 200", rec.Code)
	}
}

func TestRateLimitTrustedProxyReadsForwardedForRightToLeft(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", false)
	for i := range 5 {
		rec := e.failLogin(proxyAddr, "X-Forwarded-For", fmt.Sprintf("1.1.1.%d, 198.51.100.7, 10.0.0.2", i+1))
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("failure %d = %d, want 401", i+1, rec.Code)
		}
	}
	if rec := e.failLogin(proxyAddr, "X-Forwarded-For", "9.9.9.9, 198.51.100.7, 10.0.0.2"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("client with a forged leftmost entry = %d, want 429 (rightmost untrusted entry counts)", rec.Code)
	}
	if rec := e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.7, 198.51.100.8, 10.0.0.2"); rec.Code != http.StatusUnauthorized {
		t.Errorf("different rightmost untrusted entry = %d, want 401", rec.Code)
	}
}

func TestRateLimitTrustedProxyJoinsMultipleForwardedForHeaders(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", false)
	for i := range 5 {
		e.failLogin(proxyAddr, "X-Forwarded-For", fmt.Sprintf("1.1.1.%d", i+1), "X-Forwarded-For", "198.51.100.7, 10.0.0.2")
	}
	if rec := e.failLogin(proxyAddr, "X-Forwarded-For", "2.2.2.2", "X-Forwarded-For", "198.51.100.7, 10.0.0.2"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("client across two header lines = %d, want 429", rec.Code)
	}
	if rec := e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.7", "X-Forwarded-For", "198.51.100.8"); rec.Code != http.StatusUnauthorized {
		t.Errorf("last header line names another client = %d, want 401", rec.Code)
	}
}

func TestRateLimitTrustedProxyFallsBackToRealIP(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", false)
	for range 5 {
		e.failLogin(proxyAddr, "X-Real-IP", "198.51.100.7")
	}
	if rec := e.failLogin(proxyAddr, "X-Real-IP", "198.51.100.7"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("sixth failure with X-Real-IP = %d, want 429", rec.Code)
	}
	if rec := e.failLogin(proxyAddr, "X-Real-IP", "198.51.100.8"); rec.Code != http.StatusUnauthorized {
		t.Errorf("other X-Real-IP = %d, want 401", rec.Code)
	}
}

func TestRateLimitForwardedForWinsOverRealIP(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", false)
	for i := range 5 {
		e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.7", "X-Real-IP", fmt.Sprintf("192.0.2.%d", i+1))
	}
	if rec := e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.7", "X-Real-IP", "192.0.2.99"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("failure with a fresh X-Real-IP = %d, want 429", rec.Code)
	}
}

func TestRateLimitTrustedProxyWithoutHeadersCountsThePeer(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", false)
	for range 5 {
		e.failLogin(proxyAddr)
	}
	e.expectLocked(proxyAddr)
	e.expectOpen("10.0.0.2:1")
}

func TestRateLimitEmergencyBrakeBlocksAllLogins(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		for i := range 50 {
			rec := e.failLogin(fmt.Sprintf("198.51.100.%d:1", i+1))
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("failure %d = %d, want 401", i+1, rec.Code)
			}
		}
		rec := e.failLogin("203.0.113.77:1")
		if got := retryAfter(t, rec); got != "300" {
			t.Errorf("Retry-After = %s, want 300", got)
		}
		rec = e.goodLogin("203.0.113.78:1")
		if rec.Code != http.StatusTooManyRequests {
			t.Errorf("correct login during emergency brake = %d, want 429", rec.Code)
		}
		if len(rec.Result().Cookies()) != 0 {
			t.Error("login during emergency brake set a cookie")
		}
		if rec := e.session("203.0.113.79:1"); rec.Code != http.StatusOK {
			t.Errorf("valid token during emergency brake = %d, want 200", rec.Code)
		}
		if rec := e.session("203.0.113.79:1"); rec.Code != http.StatusOK {
			t.Errorf("session during emergency brake = %d, want 200", rec.Code)
		}
		if got := e.warnLines(); len(got) != 1 || !strings.Contains(got[0], "ip=all") || !strings.Contains(got[0], "seconds=300") {
			t.Errorf("emergency brake log lines = %q, want one with ip=all seconds=300", got)
		}
		time.Sleep(5*time.Minute + time.Second)
		if rec := e.goodLogin("203.0.113.81:1"); rec.Code != http.StatusNoContent {
			t.Errorf("correct login after the brake expired = %d, want 204", rec.Code)
		}
	})
}

func TestRateLimitFortyNineFailuresDoNotTripEmergencyBrake(t *testing.T) {
	e := newRLEnv(t, "", false)
	for i := range 49 {
		e.failLogin(fmt.Sprintf("198.51.100.%d:1", i+1))
	}
	if rec := e.failLogin("203.0.113.77:1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("50th failure = %d, want 401", rec.Code)
	}
	if rec := e.failLogin("203.0.113.78:1"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("login after 50 failures = %d, want 429", rec.Code)
	}
}

func TestRateLimitLogShowsIPv6NetworkAndGrowingDuration(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		e.trip("[2001:db8:1:2::1]:4711")
		time.Sleep(61 * time.Second)
		e.trip("[2001:db8:1:2::99]:4711")
		lines := e.warnLines()
		if len(lines) != 2 {
			t.Fatalf("WARN lines = %d, want 2: %q", len(lines), lines)
		}
		if !strings.Contains(lines[0], "ip=2001:db8:1:2::/64") || !strings.Contains(lines[0], "seconds=60") {
			t.Errorf("first line = %q", lines[0])
		}
		if !strings.Contains(lines[1], "ip=2001:db8:1:2::/64") || !strings.Contains(lines[1], "seconds=120") {
			t.Errorf("second line = %q", lines[1])
		}
	})
}

func TestRateLimitLockLogsOneWarningWithoutSecrets(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip(victim)
	for range 10 {
		e.failLogin(victim)
	}
	lines := e.warnLines()
	if len(lines) != 1 || !strings.Contains(lines[0], "ip=198.51.100.7") || !strings.Contains(lines[0], "seconds=60") {
		t.Errorf("lock lines = %q, want one with ip=198.51.100.7 seconds=60", lines)
	}
	for _, s := range []string{wrongPass, adminPassword} {
		if strings.Contains(e.logs.String(), s) {
			t.Error("log contains a password")
		}
	}
}

func TestRateLimitLoginTrackingIsBounded(t *testing.T) {
	e := newRLEnv(t, "", false)
	e.strictTrip(victim)
	for i := range 10050 {
		e.failLogin(fmt.Sprintf("10.9.%d.%d:1", i/200, i%200+1))
	}
	if rec := e.failLogin(victim); rec.Code != http.StatusTooManyRequests {
		t.Errorf("locked address after flood = %d, want 429", rec.Code)
	}
}

func TestRateLimitLockEndsExactlyOnTime(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		e.strictTrip(victim)
		time.Sleep(time.Minute)
		e.expectOpen(victim)
	})
}
