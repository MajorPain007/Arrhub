//go:build integration

package testenv

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"strings"
	"testing"
	"time"
)

func appCode(t *testing.T, secret string, step int64) string {
	t.Helper()
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(secret)
	if err != nil {
		t.Fatal(err)
	}
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, step)
	sum := mac.Sum(nil)
	return fmt.Sprintf("%06d", binary.BigEndian.Uint32(sum[sum[19]&0xf:])&0x7fffffff%1000000)
}

func TestLoginWithAnAuthenticatorCode(t *testing.T) {
	c := session(t)
	send := func(c *http.Client, method, path string, in map[string]string, want int) []byte {
		t.Helper()
		a := fetch(t, c, method, arrhub+path, in, nil)
		if a.status != want {
			t.Fatalf("%s %s = %d %s, want %d", method, path, a.status, a.body, want)
		}
		return a.body
	}
	var setup struct{ Secret string }
	_ = json.Unmarshal(send(c, http.MethodPost, "/api/auth/mfa/totp", nil, http.StatusOK), &setup)
	step := time.Now().Unix() / 30
	send(c, http.MethodPut, "/api/auth/mfa/totp", map[string]string{"code": appCode(t, setup.Secret, step)}, http.StatusNoContent)
	t.Cleanup(func() { send(c, http.MethodDelete, "/api/auth/mfa/totp", nil, http.StatusNoContent) })

	jar, _ := cookiejar.New(nil)
	next := &http.Client{Jar: jar, Timeout: 30 * time.Second}
	if b := send(next, http.MethodPost, "/api/auth/login", map[string]string{"username": user, "password": password}, http.StatusOK); strings.Contains(string(b), setup.Secret) {
		t.Error("the login answer contains the secret")
	}
	send(next, http.MethodGet, "/api/instances", nil, http.StatusUnauthorized)
	send(next, http.MethodPost, "/api/auth/login/code", map[string]string{"code": appCode(t, setup.Secret, step)}, http.StatusUnauthorized)
	send(next, http.MethodPost, "/api/auth/login/code", map[string]string{"code": appCode(t, setup.Secret, step+1)}, http.StatusNoContent)
	send(next, http.MethodGet, "/api/instances", nil, http.StatusOK)
}
