package main

import (
	"bytes"
	"encoding/json"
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

var wrongToken = "ah_" + strings.Repeat("C", 43)

type rlEnv struct {
	t     *testing.T
	h     http.Handler
	logs  *bytes.Buffer
	admin []string
	token string
}

func newRLEnv(t *testing.T, proxies string, setup bool) *rlEnv {
	t.Helper()
	env := []string{"ARRHUB_CONFIG_DIR=" + t.TempDir()}
	if proxies != "" {
		env = append(env, "ARRHUB_TRUSTED_PROXIES="+proxies)
	}
	cfg, err := config.Load(env)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	logs := &bytes.Buffer{}
	log := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	e := &rlEnv{t: t, h: routes(cfg, log, "test"), logs: logs}
	if setup {
		e.setup()
	}
	return e
}

func (e *rlEnv) setup() {
	t := e.t
	t.Helper()
	rec := e.at(adminAddr, http.MethodPost, "/api/auth/setup", `{"username":"admin","password":"`+tokenPassword+`"}`, "X-Arrhub", "1")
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
	rec = e.at(adminAddr, http.MethodPost, "/api/tokens", `{"name":"ci","scope":"full"}`, e.admin...)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create token = %d, want 201 (body %q)", rec.Code, rec.Body.String())
	}
	var c createdToken
	if err := json.Unmarshal(rec.Body.Bytes(), &c); err != nil {
		t.Fatalf("token response is not JSON: %v", err)
	}
	e.token = c.Token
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
	return e.at(remote, http.MethodPost, "/api/auth/login", `{"username":"admin","password":"`+tokenPassword+`"}`, "X-Arrhub", "1")
}

func (e *rlEnv) failToken(remote string, headers ...string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.at(remote, http.MethodGet, "/api/instances", "", append(bearer(wrongToken), headers...)...)
}

func (e *rlEnv) validToken(remote string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.at(remote, http.MethodGet, "/api/instances", "", bearer(e.token)...)
}

func (e *rlEnv) session(remote string) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.at(remote, http.MethodGet, "/api/instances", "", e.admin...)
}

func (e *rlEnv) fail(kind, remote string, headers ...string) *httptest.ResponseRecorder {
	e.t.Helper()
	if kind == "login" {
		return e.failLogin(remote, headers...)
	}
	return e.failToken(remote, headers...)
}

func (e *rlEnv) strictTrip(kind, remote string, headers ...string) *httptest.ResponseRecorder {
	e.t.Helper()
	for i := range 5 {
		if rec := e.fail(kind, remote, headers...); rec.Code != http.StatusUnauthorized {
			e.t.Fatalf("%s failure %d from %s = %d, want 401 (body %q)", kind, i+1, remote, rec.Code, rec.Body.String())
		}
	}
	rec := e.fail(kind, remote, headers...)
	if rec.Code != http.StatusTooManyRequests {
		e.t.Fatalf("%s attempt 6 from %s = %d, want 429", kind, remote, rec.Code)
	}
	return rec
}

func (e *rlEnv) trip(kind, remote string, headers ...string) *httptest.ResponseRecorder {
	e.t.Helper()
	for range 6 {
		rec := e.fail(kind, remote, headers...)
		if rec.Code == http.StatusTooManyRequests {
			return rec
		}
		if rec.Code != http.StatusUnauthorized {
			e.t.Fatalf("%s failure from %s = %d, want 401", kind, remote, rec.Code)
		}
	}
	e.t.Fatalf("%s from %s not locked after 6 failures", kind, remote)
	return nil
}

func (e *rlEnv) expectOpen(kind, remote string) {
	e.t.Helper()
	if rec := e.fail(kind, remote); rec.Code != http.StatusUnauthorized {
		e.t.Errorf("%s failure from %s = %d, want 401 (not locked)", kind, remote, rec.Code)
	}
}

func (e *rlEnv) expectLocked(kind, remote string) {
	e.t.Helper()
	if rec := e.fail(kind, remote); rec.Code != http.StatusTooManyRequests {
		e.t.Errorf("%s failure from %s = %d, want 429 (locked)", kind, remote, rec.Code)
	}
}

type lockEntry struct {
	IP      string `json:"ip"`
	Kind    string `json:"kind"`
	Seconds int    `json:"seconds"`
}

func (e *rlEnv) diag() (raw string, locks []lockEntry) {
	e.t.Helper()
	rec := e.at(adminAddr, http.MethodGet, "/api/diag", "", e.admin...)
	if rec.Code != http.StatusOK {
		e.t.Fatalf("GET /api/diag = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	var body struct {
		Locks []lockEntry `json:"locks"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		e.t.Fatalf("diag is not JSON: %v", err)
	}
	return rec.Body.String(), body.Locks
}

func (e *rlEnv) warnLines(kind string) []string {
	var out []string
	for _, l := range strings.Split(e.logs.String(), "\n") {
		if strings.Contains(l, "level=WARN") && strings.Contains(l, "kind="+kind) {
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

func TestRateLimitWrongTokensDoNotLockLogin(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.trip("token", victim)
	rec := e.goodLogin(victim)
	if rec.Code != http.StatusNoContent {
		t.Errorf("correct login after token lock = %d, want 204 (body %q)", rec.Code, rec.Body.String())
	}
	if rec := e.failLogin(victim); rec.Code != http.StatusUnauthorized {
		t.Errorf("wrong login after token lock = %d, want 401 (login counter is separate)", rec.Code)
	}
}

func TestRateLimitWrongLoginsDoNotLockTokenChecks(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip("login", victim)
	if rec := e.validToken(victim); rec.Code != http.StatusOK {
		t.Errorf("valid token after login lock = %d, want 200", rec.Code)
	}
	if rec := e.failToken(victim); rec.Code != http.StatusUnauthorized {
		t.Errorf("wrong token after login lock = %d, want 401 (token counter is separate)", rec.Code)
	}
}

func TestRateLimitTokenLockAfterFiveFailuresWithRetryAfter(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		rec := e.strictTrip("token", victim)
		if got := retryAfter(t, rec); got != "60" {
			t.Errorf("Retry-After = %q, want 60", got)
		}
		e.expectOpen("token", otherClient)
		e.expectOpen("token", "203.0.113.9:1")
		time.Sleep(61 * time.Second)
		e.expectOpen("token", victim)
	})
}

func TestRateLimitLoginLockAfterFiveFailuresWithRetryAfter(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		rec := e.strictTrip("login", victim)
		if got := retryAfter(t, rec); got != "60" {
			t.Errorf("Retry-After = %q, want 60", got)
		}
		e.expectOpen("login", otherClient)
		time.Sleep(61 * time.Second)
		e.expectOpen("login", victim)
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
	if rec := e.validToken(victim); rec.Code != http.StatusOK {
		t.Errorf("valid token = %d, want 200", rec.Code)
	}
}

func TestRateLimitLockDurationDoublesUpToCap(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		for i, want := range []string{"60", "120", "240", "480", "900", "900"} {
			rec := e.trip("token", victim)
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

func TestRateLimitLoginLockDurationDoubles(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		for i, want := range []string{"60", "120", "240"} {
			rec := e.trip("login", victim)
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
		e := newRLEnv(t, "", true)
		e.trip("token", victim)
		time.Sleep(61 * time.Second)
		if got := retryAfter(t, e.trip("token", victim)); got != "120" {
			t.Fatalf("second lock Retry-After = %s, want 120", got)
		}
		time.Sleep(121*time.Second + 25*time.Hour)
		if got := retryAfter(t, e.trip("token", victim)); got != "60" {
			t.Errorf("lock after 24 h quiet Retry-After = %s, want 60", got)
		}
	})
}

func TestRateLimitDoublingStaysWithin24HoursOfFailures(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		e.trip("token", victim)
		time.Sleep(61 * time.Second)
		e.trip("token", victim)
		time.Sleep(121*time.Second + 12*time.Hour)
		if got := retryAfter(t, e.trip("token", victim)); got != "240" {
			t.Errorf("lock after 12 h Retry-After = %s, want 240", got)
		}
	})
}

func TestRateLimitOldFailuresDoNotCount(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		for range 4 {
			e.expectOpen("token", victim)
		}
		time.Sleep(15*time.Minute + time.Second)
		for range 5 {
			e.expectOpen("token", victim)
		}
		e.expectLocked("token", victim)
	})
}

func TestRateLimitFailuresInsideWindowAccumulate(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		for range 3 {
			e.expectOpen("token", victim)
		}
		time.Sleep(10 * time.Minute)
		e.expectOpen("token", victim)
		e.expectOpen("token", victim)
		e.expectLocked("token", victim)
	})
}

func TestRateLimitRequestsDuringLockAreNotCounted(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		e.strictTrip("token", victim)
		for range 100 {
			e.expectLocked("token", victim)
		}
		time.Sleep(61 * time.Second)
		for range 5 {
			e.expectOpen("token", victim)
		}
		e.expectLocked("token", victim)
	})
}

func TestRateLimitLockedAddressDoesNotAffectOthers(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip("token", victim)
	for _, other := range []string{otherClient, "203.0.113.9:1", "[2001:db8::1]:1"} {
		e.expectOpen("token", other)
	}
}

func TestRateLimitIPv6CountsPerSlash64(t *testing.T) {
	e := newRLEnv(t, "", true)
	for i := range 3 {
		e.expectOpen("token", fmt.Sprintf("[2001:db8:1:2::%x]:4711", i+1))
	}
	e.expectOpen("token", "[2001:db8:1:2:aaaa:bbbb:cccc:dddd]:4711")
	e.expectOpen("token", "[2001:db8:1:2::99]:4711")
	e.expectLocked("token", "[2001:db8:1:2::1234]:4711")
	e.expectOpen("token", "[2001:db8:1:3::1]:4711")
}

func TestRateLimitIPv6LoginCountsPerSlash64(t *testing.T) {
	e := newRLEnv(t, "", false)
	for i := range 5 {
		e.expectOpen("login", fmt.Sprintf("[2001:db8:1:2::%x]:4711", i+1))
	}
	e.expectLocked("login", "[2001:db8:1:2::99]:4711")
	e.expectOpen("login", "[2001:db8:1:3::1]:4711")
}

func TestRateLimitMappedIPv4CountsAsIPv4(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.expectOpen("token", "198.51.100.7:1")
	e.expectOpen("token", "[::ffff:198.51.100.7]:2")
	e.expectOpen("token", "198.51.100.7:3")
	e.expectOpen("token", "[::ffff:198.51.100.7]:4")
	e.expectOpen("token", "198.51.100.7:5")
	e.expectLocked("token", "198.51.100.7:6")
	e.expectLocked("token", "[::ffff:198.51.100.7]:7")
	e.expectOpen("token", "[::ffff:198.51.100.8]:7")
}

func TestRateLimitValidTokenAndSessionPassDuringLocks(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip("token", victim)
	if rec := e.validToken(victim); rec.Code != http.StatusOK {
		t.Errorf("valid token during token lock = %d, want 200", rec.Code)
	}
	if rec := e.session(victim); rec.Code != http.StatusOK {
		t.Errorf("session during token lock = %d, want 200", rec.Code)
	}
	if rec := e.failToken(victim); rec.Code != http.StatusTooManyRequests {
		t.Errorf("wrong token during token lock = %d, want 429", rec.Code)
	}
	e.strictTrip("login", victim)
	if rec := e.validToken(victim); rec.Code != http.StatusOK {
		t.Errorf("valid token during both locks = %d, want 200", rec.Code)
	}
	if rec := e.session(victim); rec.Code != http.StatusOK {
		t.Errorf("session during login lock = %d, want 200", rec.Code)
	}
}

func TestRateLimitCorrectPasswordDuringLoginLockIs429WithoutCookie(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip("login", victim)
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
	for _, kind := range []string{"token", "login"} {
		t.Run(kind, func(t *testing.T) {
			e := newRLEnv(t, "", kind == "token")
			for i := range 5 {
				rec := e.fail(kind, victim, "X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i+1), "X-Real-IP", fmt.Sprintf("192.0.2.%d", i+1))
				if rec.Code != http.StatusUnauthorized {
					t.Fatalf("failure %d = %d, want 401", i+1, rec.Code)
				}
			}
			rec := e.fail(kind, victim, "X-Forwarded-For", "203.0.113.200", "X-Real-IP", "192.0.2.200")
			if rec.Code != http.StatusTooManyRequests {
				t.Errorf("failure with a fresh forged X-Forwarded-For = %d, want 429", rec.Code)
			}
		})
	}
}

func TestRateLimitForgedForwardedForCannotFrameAnotherAddress(t *testing.T) {
	e := newRLEnv(t, "", true)
	for range 5 {
		e.failToken("192.0.2.50:1", "X-Forwarded-For", "198.51.100.7", "X-Real-IP", "198.51.100.7")
	}
	e.expectOpen("token", victim)
	e.expectLocked("token", "192.0.2.50:1")
}

func TestRateLimitUntrustedPeerIgnoresHeadersEvenWithProxiesConfigured(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", true)
	peer := "192.0.2.50:1"
	for i := range 5 {
		e.failToken(peer, "X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i+1))
	}
	e.expectLocked("token", peer)
	e.expectOpen("token", "203.0.113.1:1")
}

func TestRateLimitTrustedProxyUsesForwardedFor(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8, 172.16.0.5", true)
	for range 5 {
		e.failToken(proxyAddr, "X-Forwarded-For", "198.51.100.7")
	}
	rec := e.failToken(proxyAddr, "X-Forwarded-For", "198.51.100.7")
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("sixth failure from the same client = %d, want 429", rec.Code)
	}
	if rec := e.failToken(proxyAddr, "X-Forwarded-For", "198.51.100.8"); rec.Code != http.StatusUnauthorized {
		t.Errorf("other client behind the same proxy = %d, want 401", rec.Code)
	}
	if rec := e.failToken("172.16.0.5:9", "X-Forwarded-For", "198.51.100.7"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("same client via the second proxy (single IP entry) = %d, want 429", rec.Code)
	}
	if rec := e.validToken(victim); rec.Code != http.StatusOK {
		t.Errorf("valid token = %d, want 200", rec.Code)
	}
}

func TestRateLimitTrustedProxyReadsForwardedForRightToLeft(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", true)
	for i := range 5 {
		rec := e.failToken(proxyAddr, "X-Forwarded-For", fmt.Sprintf("1.1.1.%d, 198.51.100.7, 10.0.0.2", i+1))
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("failure %d = %d, want 401", i+1, rec.Code)
		}
	}
	if rec := e.failToken(proxyAddr, "X-Forwarded-For", "9.9.9.9, 198.51.100.7, 10.0.0.2"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("client with a forged leftmost entry = %d, want 429 (rightmost untrusted entry counts)", rec.Code)
	}
	if rec := e.failToken(proxyAddr, "X-Forwarded-For", "198.51.100.7, 198.51.100.8, 10.0.0.2"); rec.Code != http.StatusUnauthorized {
		t.Errorf("different rightmost untrusted entry = %d, want 401", rec.Code)
	}
}

func TestRateLimitTrustedProxyJoinsMultipleForwardedForHeaders(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", true)
	for i := range 5 {
		e.failToken(proxyAddr, "X-Forwarded-For", fmt.Sprintf("1.1.1.%d", i+1), "X-Forwarded-For", "198.51.100.7, 10.0.0.2")
	}
	if rec := e.failToken(proxyAddr, "X-Forwarded-For", "2.2.2.2", "X-Forwarded-For", "198.51.100.7, 10.0.0.2"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("client across two header lines = %d, want 429", rec.Code)
	}
	if rec := e.failToken(proxyAddr, "X-Forwarded-For", "198.51.100.7", "X-Forwarded-For", "198.51.100.8"); rec.Code != http.StatusUnauthorized {
		t.Errorf("last header line names another client = %d, want 401", rec.Code)
	}
}

func TestRateLimitTrustedProxyFallsBackToRealIP(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", true)
	for range 5 {
		e.failToken(proxyAddr, "X-Real-IP", "198.51.100.7")
	}
	if rec := e.failToken(proxyAddr, "X-Real-IP", "198.51.100.7"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("sixth failure with X-Real-IP = %d, want 429", rec.Code)
	}
	if rec := e.failToken(proxyAddr, "X-Real-IP", "198.51.100.8"); rec.Code != http.StatusUnauthorized {
		t.Errorf("other X-Real-IP = %d, want 401", rec.Code)
	}
}

func TestRateLimitForwardedForWinsOverRealIP(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", true)
	for i := range 5 {
		e.failToken(proxyAddr, "X-Forwarded-For", "198.51.100.7", "X-Real-IP", fmt.Sprintf("192.0.2.%d", i+1))
	}
	if rec := e.failToken(proxyAddr, "X-Forwarded-For", "198.51.100.7", "X-Real-IP", "192.0.2.99"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("failure with a fresh X-Real-IP = %d, want 429", rec.Code)
	}
}

func TestRateLimitTrustedProxyWithoutHeadersCountsThePeer(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", true)
	for range 5 {
		e.failToken(proxyAddr)
	}
	e.expectLocked("token", proxyAddr)
	e.expectOpen("token", "10.0.0.2:1")
}

func TestRateLimitTrustedProxyAppliesToLogin(t *testing.T) {
	e := newRLEnv(t, "10.0.0.0/8", false)
	for range 5 {
		e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.7")
	}
	if rec := e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.7"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("login from the locked client = %d, want 429", rec.Code)
	}
	if rec := e.failLogin(proxyAddr, "X-Forwarded-For", "198.51.100.8"); rec.Code != http.StatusUnauthorized {
		t.Errorf("login from another client = %d, want 401", rec.Code)
	}
}

func TestRateLimitEmergencyBrakeBlocksAllLogins(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", false)
		for i := range 50 {
			rec := e.failLogin(fmt.Sprintf("198.51.100.%d:1", i+1))
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("failure %d = %d, want 401", i+1, rec.Code)
			}
		}
		e.setup()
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
		if rec := e.validToken("203.0.113.79:1"); rec.Code != http.StatusOK {
			t.Errorf("valid token during emergency brake = %d, want 200", rec.Code)
		}
		if rec := e.session("203.0.113.79:1"); rec.Code != http.StatusOK {
			t.Errorf("session during emergency brake = %d, want 200", rec.Code)
		}
		if rec := e.failToken("203.0.113.80:1"); rec.Code != http.StatusUnauthorized {
			t.Errorf("wrong token during emergency brake = %d, want 401", rec.Code)
		}
		if got := e.warnLines("login"); len(got) != 1 || !strings.Contains(got[0], "ip=all") || !strings.Contains(got[0], "seconds=300") {
			t.Errorf("emergency brake log lines = %q, want one with ip=all seconds=300", got)
		}
		time.Sleep(5*time.Minute + time.Second)
		if rec := e.goodLogin("203.0.113.81:1"); rec.Code != http.StatusNoContent {
			t.Errorf("correct login after the brake expired = %d, want 204", rec.Code)
		}
	})
}

func TestRateLimitEmergencyBrakeIgnoresTokenFailures(t *testing.T) {
	e := newRLEnv(t, "", false)
	for i := range 100 {
		e.failToken(fmt.Sprintf("10.20.%d.%d:1", i/200, i%200+1))
	}
	if rec := e.failLogin("203.0.113.77:1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("login after 100 wrong tokens = %d, want 401", rec.Code)
	}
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

func TestRateLimitLockLogsOneWarning(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip("token", victim)
	for range 10 {
		e.failToken(victim)
	}
	lines := e.warnLines("token")
	if len(lines) != 1 {
		t.Fatalf("WARN lines with kind=token = %d, want 1: %q", len(lines), lines)
	}
	for _, want := range []string{"ip=198.51.100.7", "seconds=60"} {
		if !strings.Contains(lines[0], want) {
			t.Errorf("log line %q lacks %q", lines[0], want)
		}
	}
	e.strictTrip("login", otherClient)
	lines = e.warnLines("login")
	if len(lines) != 1 {
		t.Fatalf("WARN lines with kind=login = %d, want 1: %q", len(lines), lines)
	}
	for _, want := range []string{"ip=198.51.100.8", "seconds=60"} {
		if !strings.Contains(lines[0], want) {
			t.Errorf("log line %q lacks %q", lines[0], want)
		}
	}
}

func TestRateLimitLogShowsIPv6NetworkAndGrowingDuration(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		e.trip("token", "[2001:db8:1:2::1]:4711")
		time.Sleep(61 * time.Second)
		e.trip("token", "[2001:db8:1:2::99]:4711")
		lines := e.warnLines("token")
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

func TestRateLimitLogsContainNoSecrets(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip("token", victim)
	e.strictTrip("login", victim)
	for _, s := range []string{wrongToken, strings.Repeat("C", 43), wrongPass, tokenPassword, e.token, hashOf(e.token), hashOf(wrongToken)} {
		if strings.Contains(e.logs.String(), s) {
			t.Errorf("log contains a secret: %q", s)
		}
	}
	if len(e.warnLines("token")) == 0 || len(e.warnLines("login")) == 0 {
		t.Error("no lock lines in the log, the check proves nothing")
	}
}

func TestRateLimitDiagLocksIsEmptyArrayWithoutLocks(t *testing.T) {
	e := newRLEnv(t, "", true)
	raw, locks := e.diag()
	if !strings.Contains(raw, `"locks":[]`) {
		t.Errorf(`diag lacks "locks":[]: %s`, raw)
	}
	if len(locks) != 0 {
		t.Errorf("locks = %v, want none", locks)
	}
}

func TestRateLimitDiagListsLocksAndDropsExpired(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newRLEnv(t, "", true)
		e.strictTrip("token", victim)
		time.Sleep(30*time.Second + 500*time.Millisecond)
		e.strictTrip("login", otherClient)
		_, locks := e.diag()
		if len(locks) != 2 {
			t.Fatalf("locks = %+v, want 2 entries", locks)
		}
		for _, l := range locks {
			switch l.Kind {
			case "token":
				if l.IP != "198.51.100.7" || l.Seconds != 30 {
					t.Errorf("token lock = %+v, want 198.51.100.7 with 30 s left", l)
				}
			case "login":
				if l.IP != "198.51.100.8" || l.Seconds != 60 {
					t.Errorf("login lock = %+v, want 198.51.100.8 with 60 s", l)
				}
			default:
				t.Errorf("unexpected kind %q", l.Kind)
			}
		}
		time.Sleep(30 * time.Second)
		_, locks = e.diag()
		if len(locks) != 1 || locks[0].Kind != "login" {
			t.Errorf("after the token lock expired locks = %+v, want only the login lock", locks)
		}
		time.Sleep(time.Minute)
		raw, locks := e.diag()
		if len(locks) != 0 || !strings.Contains(raw, `"locks":[]`) {
			t.Errorf("after all locks expired diag = %s, want empty array", raw)
		}
	})
}

func TestRateLimitDiagShowsEmergencyBrake(t *testing.T) {
	e := newRLEnv(t, "", false)
	for i := range 50 {
		e.failLogin(fmt.Sprintf("198.51.100.%d:1", i+1))
	}
	e.setup()
	e.failLogin("203.0.113.77:1")
	_, locks := e.diag()
	found := false
	for _, l := range locks {
		if l.IP == "all" && l.Kind == "login" {
			found = true
			if l.Seconds <= 0 || l.Seconds > 300 {
				t.Errorf("brake seconds = %d, want 1..300", l.Seconds)
			}
		}
	}
	if !found {
		t.Errorf("locks = %+v, want an entry with ip all and kind login", locks)
	}
}

func TestRateLimitTokenTrackingIsBounded(t *testing.T) {
	e := newRLEnv(t, "", true)
	e.strictTrip("token", victim)
	for i := range 10050 {
		e.failToken(fmt.Sprintf("10.9.%d.%d:1", i/200, i%200+1))
	}
	if rec := e.failToken(victim); rec.Code != http.StatusTooManyRequests {
		t.Errorf("locked address after flood = %d, want 429", rec.Code)
	}
	if rec := e.validToken(victim); rec.Code != http.StatusOK {
		t.Errorf("valid token after flood = %d, want 200", rec.Code)
	}
}

func TestRateLimitLoginTrackingIsBounded(t *testing.T) {
	e := newRLEnv(t, "", false)
	e.strictTrip("login", victim)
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
		for _, kind := range []string{"token", "login"} {
			e.strictTrip(kind, victim)
			time.Sleep(time.Minute)
			if rec := e.fail(kind, victim); rec.Code != http.StatusUnauthorized {
				t.Errorf("%s failure when the lock ends = %d, want 401", kind, rec.Code)
			}
		}
	})
}
