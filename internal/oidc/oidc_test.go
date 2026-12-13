package oidc_test

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/oidc"
)

func b64(b []byte) string {
	return base64.RawURLEncoding.EncodeToString(b)
}

func rsaJWK(t *testing.T, bits int, use string) map[string]string {
	t.Helper()
	k, err := rsa.GenerateKey(rand.Reader, bits)
	if err != nil {
		t.Fatal(err)
	}
	return map[string]string{"kty": "RSA", "kid": "r", "use": use, "n": b64(k.N.Bytes()), "e": b64(big.NewInt(int64(k.E)).Bytes())}
}

func ecJWK(t *testing.T, curve elliptic.Curve, crv string) map[string]string {
	t.Helper()
	k, err := ecdsa.GenerateKey(curve, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	b, err := k.PublicKey.Bytes()
	if err != nil {
		t.Fatal(err)
	}
	n := (len(b) - 1) / 2
	return map[string]string{"kty": "EC", "kid": "e", "crv": crv, "x": b64(b[1 : 1+n]), "y": b64(b[1+n:])}
}

func serve(t *testing.T, keys ...map[string]string) *httptest.Server {
	t.Helper()
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/.well-known/openid-configuration":
			_ = json.NewEncoder(w).Encode(map[string]string{"issuer": srv.URL, "authorization_endpoint": srv.URL + "/a", "token_endpoint": srv.URL + "/t", "jwks_uri": srv.URL + "/jwks"})
		case "/jwks":
			_ = json.NewEncoder(w).Encode(map[string]any{"keys": keys})
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestCheckCountsOnlyUsableSigningKeys(t *testing.T) {
	good := rsaJWK(t, 2048, "sig")
	enc := rsaJWK(t, 2048, "enc")
	short := rsaJWK(t, 1024, "")
	p256 := ecJWK(t, elliptic.P256(), "P-256")
	p384 := ecJWK(t, elliptic.P384(), "P-384")
	badEC := map[string]string{"kty": "EC", "crv": "P-256", "x": b64(make([]byte, 32)), "y": b64(make([]byte, 32))}
	shortEC := map[string]string{"kty": "EC", "crv": "P-256", "x": p256["x"][:20], "y": p256["y"]}
	oct := map[string]string{"kty": "oct", "k": b64([]byte("secret"))}
	smallE := map[string]string{"kty": "RSA", "n": good["n"], "e": b64([]byte{1})}
	srv := serve(t, good, enc, short, p256, p384, badEC, shortEC, oct, smallE)
	m, n, err := oidc.New().Check(context.Background(), srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	if n != 2 || m.Token != srv.URL+"/t" || m.JWKS != srv.URL+"/jwks" {
		t.Errorf("Check = %+v, %d keys, want 2 usable keys", m, n)
	}
}

func TestCheckWithoutUsableKeyFails(t *testing.T) {
	srv := serve(t, rsaJWK(t, 1024, "sig"), rsaJWK(t, 2048, "enc"))
	if _, _, err := oidc.New().Check(context.Background(), srv.URL); err == nil || !strings.Contains(err.Error(), "no usable signing key") {
		t.Errorf("Check = %v", err)
	}
}

func TestCheckDoesNotFollowRedirects(t *testing.T) {
	target := serve(t, rsaJWK(t, 2048, "sig"))
	hop := httptest.NewServer(http.RedirectHandler(target.URL+"/.well-known/openid-configuration", http.StatusFound))
	t.Cleanup(hop.Close)
	if _, _, err := oidc.New().Check(context.Background(), hop.URL); err == nil || !strings.Contains(err.Error(), "302") {
		t.Errorf("Check through a redirect = %v, want an error naming 302", err)
	}
}

func TestCheckRejectsPlainHTTPEndpointsOfARemoteHost(t *testing.T) {
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]string{"issuer": srv.URL, "authorization_endpoint": srv.URL + "/a", "token_endpoint": "http://id.example.com/t", "jwks_uri": srv.URL + "/jwks"})
	}))
	t.Cleanup(srv.Close)
	if _, _, err := oidc.New().Check(context.Background(), srv.URL); err == nil || !strings.Contains(err.Error(), "token_endpoint") {
		t.Errorf("Check = %v", err)
	}
}
