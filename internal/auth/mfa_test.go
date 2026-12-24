package auth_test

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base32"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

const publicURL = "https://arrhub.example.com"

func codeFor(t *testing.T, secret string) string {
	t.Helper()
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(secret)
	if err != nil {
		t.Fatal(err)
	}
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, time.Now().Unix()/30)
	sum := mac.Sum(nil)
	return fmt.Sprintf("%06d", binary.BigEndian.Uint32(sum[sum[19]&0xf:])&0x7fffffff%1000000)
}

func cookieOf(rec *httptest.ResponseRecorder, name string) *http.Cookie {
	for _, c := range rec.Result().Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func (e *env) wantCode(rec *httptest.ResponseRecorder, status int, code string) {
	e.t.Helper()
	var out struct{ Code string }
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	if rec.Code != status || out.Code != code {
		e.t.Fatalf("answer = %d %q, want %d %q: %s", rec.Code, out.Code, status, code, rec.Body)
	}
}

func (e *env) enableTOTP(c *http.Cookie) string {
	e.t.Helper()
	rec := e.do(http.MethodPost, "/api/auth/mfa/totp", nil, withCookie(c))
	e.want(rec, http.StatusOK)
	var out struct{ Secret, QRPath string }
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || out.Secret == "" || out.QRPath == "" {
		e.t.Fatalf("setup = %s", rec.Body)
	}
	e.want(e.do(http.MethodPut, "/api/auth/mfa/totp", fields{"code": codeFor(e.t, out.Secret)}, withCookie(c)), http.StatusNoContent)
	return out.Secret
}

func (e *env) halfLogin(opts ...func(*http.Request)) *http.Cookie {
	e.t.Helper()
	rec := e.login("admin", password, opts...)
	e.want(rec, http.StatusOK)
	if sessionCookie(rec) != nil {
		e.t.Fatal("the password alone gave a session")
	}
	c := cookieOf(rec, "arrhub_login")
	if c == nil || !c.HttpOnly || c.SameSite != http.SameSiteStrictMode {
		e.t.Fatalf("login cookie = %+v", c)
	}
	return c
}

func TestTOTPIsOnlyActiveAfterACodeAndTheSecretIsNeverShownAgain(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
		other := e.mustSession(e.login("admin", password), http.StatusNoContent)
		e.want(e.do(http.MethodPut, "/api/auth/mfa/totp", fields{"code": "123456"}, withCookie(c)), http.StatusConflict)
		e.want(e.do(http.MethodPost, "/api/auth/mfa/totp", nil, withCookie(c)), http.StatusOK)
		e.wantCode(e.do(http.MethodPut, "/api/auth/mfa/totp", fields{"code": "abcdef"}, withCookie(c)), http.StatusForbidden, "wrong_code")
		if e.cfg.Auth().TOTPSecret != "" {
			t.Fatal("active before a right code")
		}
		e.mustSession(e.login("admin", password), http.StatusNoContent)
		secret := e.enableTOTP(c)
		if e.cfg.Auth().TOTPSecret != secret {
			t.Fatal("secret not stored")
		}
		if e.isLoggedIn(other) || !e.isLoggedIn(c) {
			t.Error("enabling must end the other sessions and keep this one")
		}
		e.bodies = nil
		e.remember(secret)
		rec := e.get("/api/auth/mfa", c)
		e.want(rec, http.StatusOK)
		if !strings.Contains(rec.Body.String(), `"code":true`) {
			t.Errorf("state = %s", rec.Body)
		}
		if _, raw := e.status(c); raw["twoFactor"] != true {
			t.Errorf("status = %v", raw)
		}
		if _, raw := e.status(nil); raw["twoFactor"] != false {
			t.Errorf("status without login = %v", raw)
		}
		info, err := os.Stat(filepath.Join(e.dir, config.FileName))
		if err != nil || info.Mode().Perm() != 0o600 {
			t.Errorf("file mode = %v, %v", info.Mode(), err)
		}
	})
}

func TestLoginWithTOTPNeedsAFreshCode(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		secret := e.enableTOTP(e.mustSession(e.setup("admin", password), http.StatusNoContent))
		h := e.halfLogin()
		e.want(e.get("/api/instances", h), http.StatusUnauthorized)
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": codeFor(t, secret)}, withCookie(h)), http.StatusUnauthorized, "wrong_code")
		time.Sleep(time.Minute)
		code := codeFor(t, secret)
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": code}), http.StatusUnauthorized, "login_expired")
		c := e.mustSession(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": code}, withCookie(h)), http.StatusNoContent)
		if !e.isLoggedIn(c) {
			t.Fatal("no session after the code")
		}
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": code}, withCookie(h)), http.StatusUnauthorized, "login_expired")
		h = e.halfLogin()
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": code}, withCookie(h)), http.StatusUnauthorized, "wrong_code")
		time.Sleep(5 * time.Minute)
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": codeFor(t, secret)}, withCookie(h)), http.StatusUnauthorized, "login_expired")
	})
}

func TestWrongCodesCountForTheLoginLock(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		secret := e.enableTOTP(e.mustSession(e.setup("admin", password), http.StatusNoContent))
		h := e.halfLogin()
		for range 5 {
			e.want(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": "x"}, withCookie(h)), http.StatusUnauthorized)
		}
		time.Sleep(31 * time.Second)
		e.want(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": codeFor(t, secret)}, withCookie(h)), http.StatusTooManyRequests)
		e.want(e.login("admin", password), http.StatusTooManyRequests)
	})
}

func TestChangingFactorsNeedsAFreshFullLogin(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t, "ARRHUB_PUBLIC_URL="+publicURL)
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
		secret := e.enableTOTP(c)
		time.Sleep(10 * time.Minute)
		for _, call := range [][2]string{{http.MethodPost, "totp"}, {http.MethodPut, "totp"}, {http.MethodDelete, "totp"}, {http.MethodPost, "passkeys/start"}, {http.MethodPost, "passkeys"}, {http.MethodDelete, "passkeys/x"}} {
			e.wantCode(e.do(call[0], "/api/auth/mfa/"+call[1], fields{}, withCookie(c)), http.StatusForbidden, "confirm_login")
			e.wantCode(e.do(call[0], "/api/auth/mfa/"+call[1], fields{}), http.StatusUnauthorized, "login_required")
		}
		h := e.halfLogin(withCookie(c))
		e.wantCode(e.do(http.MethodDelete, "/api/auth/mfa/totp", nil, withCookie(c)), http.StatusForbidden, "confirm_login")
		next := e.mustSession(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": codeFor(t, secret)}, withCookie(h), withCookie(c)), http.StatusNoContent)
		if e.isLoggedIn(c) {
			t.Error("the old session survived the new login")
		}
		e.want(e.do(http.MethodDelete, "/api/auth/mfa/totp", nil, withCookie(next)), http.StatusNoContent)
		e.mustSession(e.login("admin", password), http.StatusNoContent)
	})
}

func TestPasswordChangeEndsHalfLogins(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
		secret := e.enableTOTP(c)
		h := e.halfLogin()
		e.want(e.do(http.MethodPost, "/api/auth/password", fields{"current": password, "new": tenChars}, withCookie(c)), http.StatusNoContent)
		time.Sleep(time.Minute)
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": codeFor(t, secret)}, withCookie(h)), http.StatusUnauthorized, "login_expired")
	})
}

func TestLocalLoginNeedsTheSecondFactorWithOIDC(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		e := newEnvIn(t, dir)
		e.enableTOTP(e.mustSession(e.setup("admin", password), http.StatusNoContent))
		e = newEnvIn(t, dir, "ARRHUB_AUTH_MODE=oidc", "ARRHUB_OIDC_ISSUER=https://id.example.com", "ARRHUB_OIDC_CLIENT_ID=a", "ARRHUB_OIDC_CLIENT_SECRET=b")
		e.halfLogin()
	})
}

func TestResetRemovesAllFactors(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		e := newEnvIn(t, dir, "ARRHUB_PUBLIC_URL="+publicURL)
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
		e.enableTOTP(c)
		e.want(newAuthenticator(t).register(e, c), http.StatusNoContent)
		e = newEnvIn(t, dir, "ARRHUB_RESET_PASSWORD=1")
		if cur := e.cfg.Auth(); cur.TOTPSecret != "" || cur.Passkeys != nil || cur.PasswordHash != "" {
			t.Errorf("after reset = %+v", cur)
		}
		if n := strings.Join(e.cfg.Notices, " "); !strings.Contains(n, "two-factor") {
			t.Errorf("notices = %s", n)
		}
	})
}

type authenticator struct {
	t      *testing.T
	key    *ecdsa.PrivateKey
	id     []byte
	origin string
	rp     string
	count  uint32
	last   map[string]any
}

func newAuthenticator(t *testing.T) *authenticator {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	id := make([]byte, 32)
	_, _ = rand.Read(id)
	return &authenticator{t: t, key: key, id: id, origin: publicURL, rp: "arrhub.example.com", count: 1}
}

func (d *authenticator) clientData(kind string, options []byte) []byte {
	d.t.Helper()
	var o struct{ PublicKey struct{ Challenge string } }
	if err := json.Unmarshal(options, &o); err != nil || o.PublicKey.Challenge == "" {
		d.t.Fatalf("options = %s", options)
	}
	out, _ := json.Marshal(map[string]any{"type": kind, "challenge": o.PublicKey.Challenge, "origin": d.origin, "crossOrigin": false})
	return out
}

func (d *authenticator) data(flags byte) []byte {
	rp := sha256.Sum256([]byte(d.rp))
	return binary.BigEndian.AppendUint32(append(rp[:], flags), d.count)
}

func (d *authenticator) attest(options []byte) map[string]any {
	point, err := d.key.PublicKey.Bytes()
	if err != nil {
		d.t.Fatal(err)
	}
	data := append(d.data(0x45), make([]byte, 16)...)
	data = append(binary.BigEndian.AppendUint16(data, uint16(len(d.id))), d.id...)
	data = append(data, 0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21, 0x58, 32)
	data = append(append(data, point[1:33]...), 0x22, 0x58, 32)
	data = append(data, point[33:]...)
	object := append([]byte{0xa3, 0x63}, "fmt"...)
	object = append(append(object, 0x64), "none"...)
	object = append(append(object, 0x67), "attStmt"...)
	object = append(append(object, 0xa0, 0x68), "authData"...)
	object = append(append(object, 0x58, byte(len(data))), data...)
	return map[string]any{"id": b64(d.id), "rawId": b64(d.id), "type": "public-key", "response": map[string]any{
		"clientDataJSON": b64(d.clientData("webauthn.create", options)), "attestationObject": b64(object),
	}}
}

func (d *authenticator) assert(options []byte) map[string]any {
	client := d.clientData("webauthn.get", options)
	data := d.data(0x05)
	sum := sha256.Sum256(client)
	digest := sha256.Sum256(append(append([]byte{}, data...), sum[:]...))
	sig, err := ecdsa.SignASN1(rand.Reader, d.key, digest[:])
	if err != nil {
		d.t.Fatal(err)
	}
	return map[string]any{"id": b64(d.id), "rawId": b64(d.id), "type": "public-key", "response": map[string]any{
		"clientDataJSON": b64(client), "authenticatorData": b64(data), "signature": b64(sig),
	}}
}

func (d *authenticator) register(e *env, c *http.Cookie) *httptest.ResponseRecorder {
	d.t.Helper()
	rec := e.do(http.MethodPost, "/api/auth/mfa/passkeys/start", nil, withCookie(c))
	e.want(rec, http.StatusOK)
	d.last = map[string]any{"name": "MacBook", "credential": d.attest(rec.Body.Bytes())}
	return e.do(http.MethodPost, "/api/auth/mfa/passkeys", d.last, withCookie(c))
}

func (d *authenticator) login(e *env, h *http.Cookie) *httptest.ResponseRecorder {
	d.t.Helper()
	rec := e.do(http.MethodPost, "/api/auth/login/passkey/start", nil, withCookie(h))
	e.want(rec, http.StatusOK)
	d.count++
	d.last = d.assert(rec.Body.Bytes())
	return e.do(http.MethodPost, "/api/auth/login/passkey", d.last, withCookie(h))
}

func TestPasskeyIsAddedAndLogsIn(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t, "ARRHUB_PUBLIC_URL="+publicURL)
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
		d := newAuthenticator(t)
		e.want(d.register(e, c), http.StatusNoContent)
		e.wantCode(e.do(http.MethodPost, "/api/auth/mfa/passkeys", d.last, withCookie(c)), http.StatusBadRequest, "wrong_passkey")

		h := e.halfLogin()
		e.want(e.do(http.MethodPost, "/api/auth/login/code", fields{"code": ""}, withCookie(h)), http.StatusUnauthorized)
		c = e.mustSession(d.login(e, h), http.StatusNoContent)
		if !strings.Contains(string(e.cfg.Auth().Passkeys[0].Credential), `"signCount": 2`) && !strings.Contains(string(e.cfg.Auth().Passkeys[0].Credential), `"signCount":2`) {
			t.Errorf("counter not kept: %s", e.cfg.Auth().Passkeys[0].Credential)
		}

		var state struct{ Passkeys []struct{ ID, Name string } }
		_ = json.Unmarshal(e.get("/api/auth/mfa", c).Body.Bytes(), &state)
		if len(state.Passkeys) != 1 || state.Passkeys[0].Name != "MacBook" {
			t.Fatalf("passkeys = %+v", state)
		}
		path := "/api/auth/mfa/passkeys/" + state.Passkeys[0].ID
		e.want(e.do(http.MethodPut, path, fields{"name": " iPhone "}, withCookie(c)), http.StatusNoContent)
		if n := e.cfg.Auth().Passkeys[0].Name; n != "iPhone" {
			t.Errorf("name = %q", n)
		}
		e.want(e.do(http.MethodPut, path, fields{"name": ""}, withCookie(c)), http.StatusBadRequest)
		e.want(e.do(http.MethodPut, path+"x", fields{"name": "a"}, withCookie(c)), http.StatusNotFound)
		e.want(e.do(http.MethodPut, path, fields{"name": "a"}), http.StatusUnauthorized)
		e.want(e.do(http.MethodDelete, path+"x", nil, withCookie(c)), http.StatusNotFound)
		e.want(e.do(http.MethodDelete, path, nil, withCookie(c)), http.StatusNoContent)
		e.mustSession(e.login("admin", password), http.StatusNoContent)
	})
}

func TestPasskeyLoginRejectsForgeries(t *testing.T) {
	for name, change := range map[string]func(*authenticator){
		"wrong origin":      func(d *authenticator) { d.origin = "https://evil.example.com" },
		"wrong rp":          func(d *authenticator) { d.rp = "evil.example.com" },
		"wrong key":         func(d *authenticator) { d.key = newAuthenticator(d.t).key },
		"unknown passkey":   func(d *authenticator) { d.id = newAuthenticator(d.t).id },
		"counter goes back": func(d *authenticator) { d.count = 0 },
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				e := newEnv(t, "ARRHUB_PUBLIC_URL="+publicURL)
				d := newAuthenticator(t)
				d.count = 5
				e.want(d.register(e, e.mustSession(e.setup("admin", password), http.StatusNoContent)), http.StatusNoContent)
				h := e.halfLogin()
				change(d)
				e.wantCode(d.login(e, h), http.StatusUnauthorized, "wrong_passkey")
			})
		})
	}
}

func TestPasskeyChallengeCountsOnceAndExpires(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t, "ARRHUB_PUBLIC_URL="+publicURL)
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
		d := newAuthenticator(t)
		wrong := newAuthenticator(t)
		wrong.origin = "https://evil.example.com"
		e.wantCode(wrong.register(e, c), http.StatusBadRequest, "wrong_passkey")
		rec := e.do(http.MethodPost, "/api/auth/mfa/passkeys/start", nil, withCookie(c))
		time.Sleep(5*time.Minute + time.Second)
		e.wantCode(e.do(http.MethodPost, "/api/auth/mfa/passkeys", map[string]any{"name": "late", "credential": d.attest(rec.Body.Bytes())}, withCookie(c)), http.StatusBadRequest, "wrong_passkey")
		e.want(d.register(e, c), http.StatusNoContent)

		retry := e.halfLogin()
		options := e.do(http.MethodPost, "/api/auth/login/passkey/start", nil, withCookie(retry)).Body.Bytes()
		d.origin = "https://evil.example.com"
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/passkey", d.assert(options), withCookie(retry)), http.StatusUnauthorized, "wrong_passkey")
		d.origin = publicURL
		d.count++
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/passkey", d.assert(options), withCookie(retry)), http.StatusUnauthorized, "wrong_passkey")

		h := e.halfLogin()
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/passkey", fields{}, withCookie(h)), http.StatusUnauthorized, "wrong_passkey")
		e.mustSession(d.login(e, h), http.StatusNoContent)
		used := d.last
		h = e.halfLogin()
		e.want(e.do(http.MethodPost, "/api/auth/login/passkey/start", nil, withCookie(h)), http.StatusOK)
		e.wantCode(e.do(http.MethodPost, "/api/auth/login/passkey", used, withCookie(h)), http.StatusUnauthorized, "wrong_passkey")
	})
}

func TestPasskeysNeedAnHTTPSPublicURL(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		for _, u := range []string{"", "http://arrhub.example.com", "https://192.0.2.1"} {
			var kv []string
			if u != "" {
				kv = []string{"ARRHUB_PUBLIC_URL=" + u}
			}
			e := newEnv(t, kv...)
			c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
			e.wantCode(e.do(http.MethodPost, "/api/auth/mfa/passkeys/start", nil, withCookie(c)), http.StatusConflict, "passkey_unavailable")
			if strings.Contains(e.get("/api/auth/mfa", c).Body.String(), "passkeyOrigin") {
				t.Errorf("%q offers passkeys", u)
			}
		}
		dir := t.TempDir()
		e := newEnvIn(t, dir, "ARRHUB_PUBLIC_URL="+publicURL)
		e.want(newAuthenticator(t).register(e, e.mustSession(e.setup("admin", password), http.StatusNoContent)), http.StatusNoContent)
		e = newEnvIn(t, dir)
		rec := e.login("admin", password)
		e.wantCode(rec, http.StatusConflict, "passkey_unavailable")
		if sessionCookie(rec) != nil {
			t.Error("a passkey that cannot be used must not open the login")
		}
	})
}

func TestTheStateSaysHowLongTheLoginCountsAsConfirmed(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		c := e.mustSession(e.setup("admin", password), http.StatusNoContent)
		confirmed := func() bool {
			var state struct{ Confirmed bool }
			_ = json.Unmarshal(e.get("/api/auth/mfa", c).Body.Bytes(), &state)
			return state.Confirmed
		}
		if !confirmed() {
			t.Error("a login that was just made is not confirmed")
		}
		time.Sleep(10 * time.Minute)
		if confirmed() {
			t.Error("the login still counts as confirmed after its time")
		}
	})
}

func TestTheHalfLoginCookieIsRemovedByTheSecondStep(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e := newEnv(t)
		secret := e.enableTOTP(e.mustSession(e.setup("admin", password), http.StatusNoContent))
		time.Sleep(time.Minute)
		rec := e.do(http.MethodPost, "/api/auth/login/code", fields{"code": codeFor(t, secret)}, withCookie(e.halfLogin()))
		e.want(rec, http.StatusNoContent)
		if c := cookieOf(rec, "arrhub_login"); c == nil || c.MaxAge >= 0 {
			t.Errorf("cookie after the login = %v", c)
		}
	})
}
