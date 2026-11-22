package auth_test

import (
	"net/http"
	"testing"
	"testing/synctest"
	"time"
)

func TestSessionExpiresExactlyAfterThirtyDaysWithoutUse(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		e.mustSession(e.setup("admin", tenChars), http.StatusNoContent)
		kept := e.mustSession(e.login("admin", tenChars), http.StatusNoContent)
		expiring := e.mustSession(e.login("admin", tenChars), http.StatusNoContent)

		time.Sleep(30*day - time.Nanosecond)
		if !e.isLoggedIn(kept) {
			t.Fatal("session expired one nanosecond before 30 days")
		}
		time.Sleep(time.Nanosecond)
		if e.isLoggedIn(expiring) {
			t.Error("session still valid exactly 30 days after its last use")
		}
	})
}

func TestLoginLockEndsExactlyAfterItsDuration(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		e.mustSession(e.setup("admin", password), http.StatusNoContent)
		for range 5 {
			e.want(e.login("admin", wrongPass), http.StatusUnauthorized)
		}
		time.Sleep(time.Minute - time.Nanosecond)
		e.want(e.login("admin", password), http.StatusTooManyRequests)
		time.Sleep(time.Nanosecond)
		e.mustSession(e.login("admin", password), http.StatusNoContent)
	})
}
