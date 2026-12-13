package auth_test

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"
)

const (
	clientID     = "arrhub-client"
	clientSecret = "client-secret-value-1234"
)

type fakeIDP struct {
	t   *testing.T
	srv *httptest.Server
	rsa *rsa.PrivateKey
	ec  *ecdsa.PrivateKey

	mu        sync.Mutex
	issuer    string
	kid       string
	jwksHits  int
	discHits  int
	token     string
	tokenCode int
	form      map[string]string
	basicUser string
	basicPass string
}

func newIDP(t *testing.T) *fakeIDP {
	t.Helper()
	rk, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	ek, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeIDP{t: t, rsa: rk, ec: ek, kid: "rsa1", tokenCode: http.StatusOK}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		f.mu.Lock()
		f.discHits++
		f.mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]any{
			"issuer":                 f.iss(),
			"authorization_endpoint": f.srv.URL + "/authorize",
			"token_endpoint":         f.srv.URL + "/token",
			"jwks_uri":               f.srv.URL + "/jwks",
		})
	})
	mux.HandleFunc("GET /jwks", func(w http.ResponseWriter, _ *http.Request) {
		f.mu.Lock()
		f.jwksHits++
		kid := f.kid
		f.mu.Unlock()
		pub := f.ec.PublicKey
		ecBytes, _ := pub.Bytes()
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{
			{"kty": "RSA", "kid": kid, "use": "sig", "alg": "RS256", "n": b64(f.rsa.N.Bytes()), "e": b64(big.NewInt(int64(f.rsa.E)).Bytes())},
			{"kty": "EC", "kid": "ec1", "use": "sig", "crv": "P-256", "x": b64(ecBytes[1:33]), "y": b64(ecBytes[33:])},
		}})
	})
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseForm(); err != nil {
			t.Error(err)
		}
		form := map[string]string{}
		for k := range r.PostForm {
			form[k] = r.PostForm.Get(k)
		}
		u, p, _ := r.BasicAuth()
		u, _ = url.QueryUnescape(u)
		p, _ = url.QueryUnescape(p)
		f.mu.Lock()
		f.form, f.basicUser, f.basicPass = form, u, p
		code, tok := f.tokenCode, f.token
		f.mu.Unlock()
		if code != http.StatusOK {
			w.WriteHeader(code)
			_, _ = w.Write([]byte(`{"error":"invalid_grant"}`))
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"access_token": "access-token-value-xyz", "token_type": "Bearer", "id_token": tok})
	})
	f.srv = httptest.NewServer(mux)
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeIDP) iss() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.issuer != "" {
		return f.issuer
	}
	return f.srv.URL
}

func b64(b []byte) string {
	return base64.RawURLEncoding.EncodeToString(b)
}

func (f *fakeIDP) setToken(tok string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.token = tok
}

func (f *fakeIDP) setTokenStatus(code int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.tokenCode = code
}

func (f *fakeIDP) setKid(kid string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.kid = kid
}

func (f *fakeIDP) discoveries() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.discHits
}

func (f *fakeIDP) hits() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.jwksHits
}

func (f *fakeIDP) lastToken() (map[string]string, string, string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.form, f.basicUser, f.basicPass
}

func (f *fakeIDP) claims(nonce string) map[string]any {
	now := time.Now().Unix()
	return map[string]any{"iss": f.srv.URL, "aud": clientID, "sub": "user-1234", "preferred_username": "alice", "email": "alice@example.com", "exp": now + 300, "iat": now, "nonce": nonce}
}

func (f *fakeIDP) sign(alg, kid string, claims map[string]any) string {
	f.t.Helper()
	h, _ := json.Marshal(map[string]string{"alg": alg, "kid": kid, "typ": "JWT"})
	c, _ := json.Marshal(claims)
	input := b64(h) + "." + b64(c)
	sum := sha256.Sum256([]byte(input))
	var sig []byte
	var err error
	switch alg {
	case "RS256":
		sig, err = rsa.SignPKCS1v15(rand.Reader, f.rsa, crypto.SHA256, sum[:])
	case "ES256":
		var r, s *big.Int
		r, s, err = ecdsa.Sign(rand.Reader, f.ec, sum[:])
		if err == nil {
			sig = make([]byte, 64)
			r.FillBytes(sig[:32])
			s.FillBytes(sig[32:])
		}
	case "none":
	default:
		sig = []byte("not-a-real-signature")
	}
	if err != nil {
		f.t.Fatal(err)
	}
	return input + "." + b64(sig)
}
