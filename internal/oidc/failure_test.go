package oidc_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/oidc"
)

func authURL(c *oidc.Client, ctx context.Context, issuer string) error {
	_, err := c.AuthURL(ctx, config.OIDC{Issuer: issuer, ClientID: "arrhub"}, "http://192.0.2.1/cb", "s", "n", "c")
	return err
}

func TestAFailedDiscoveryIsRememberedOnlyForItsIssuerAndNotForCheck(t *testing.T) {
	key := rsaJWK(t, 2048, "sig")
	var down atomic.Bool
	down.Store(true)
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case down.Load():
			w.WriteHeader(http.StatusServiceUnavailable)
		case r.URL.Path == "/jwks":
			_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{key}})
		default:
			_ = json.NewEncoder(w).Encode(map[string]string{"issuer": srv.URL, "authorization_endpoint": srv.URL + "/a", "token_endpoint": srv.URL + "/t", "jwks_uri": srv.URL + "/jwks"})
		}
	}))
	t.Cleanup(srv.Close)
	other := serve(t, key)

	c := oidc.New()
	if err := authURL(c, context.Background(), srv.URL); err == nil {
		t.Fatal("AuthURL succeeded although the provider is down")
	}
	down.Store(false)
	if err := authURL(c, context.Background(), srv.URL); err == nil {
		t.Error("failure not remembered")
	}
	if _, _, err := c.Check(context.Background(), srv.URL); err != nil {
		t.Errorf("Check used the remembered failure: %v", err)
	}
	if err := authURL(c, context.Background(), other.URL); err != nil {
		t.Errorf("failure of one issuer was used for another: %v", err)
	}
}

func TestACanceledRequestIsNotRememberedAsFailure(t *testing.T) {
	srv := serve(t, rsaJWK(t, 2048, "sig"))
	c := oidc.New()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := authURL(c, ctx, srv.URL); err == nil {
		t.Fatal("AuthURL succeeded with a canceled request")
	}
	if err := authURL(c, context.Background(), srv.URL); err != nil {
		t.Errorf("canceled request was remembered as a failure: %v", err)
	}
}
