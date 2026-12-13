package oidc

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	maxBody    = 1 << 20
	minRSABits = 2048
)

var ErrUnreachable = errors.New("provider not reachable")

type Metadata struct {
	Issuer        string `json:"issuer"`
	Authorization string `json:"authorization_endpoint"`
	Token         string `json:"token_endpoint"`
	JWKS          string `json:"jwks_uri"`
}

type Client struct {
	http *http.Client

	mu   sync.Mutex
	cur  *provider
	down failure
}

func New() *Client {
	return &Client{http: &http.Client{
		Timeout:       10 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

func (c *Client) Check(ctx context.Context, issuer string) (Metadata, int, error) {
	m, keys, err := c.discover(ctx, issuer)
	return m, len(keys), err
}

func (c *Client) discover(ctx context.Context, issuer string) (Metadata, map[string]crypto.PublicKey, error) {
	var m Metadata
	if err := c.getJSON(ctx, issuer+"/.well-known/openid-configuration", &m); err != nil {
		return Metadata{}, nil, err
	}
	if strings.TrimSuffix(m.Issuer, "/") != issuer {
		return Metadata{}, nil, fmt.Errorf("the provider names its issuer %q, but arrhub is set to %q; enter the issuer exactly as the provider names it", m.Issuer, issuer)
	}
	for _, e := range []struct{ name, v string }{{"authorization_endpoint", m.Authorization}, {"token_endpoint", m.Token}, {"jwks_uri", m.JWKS}} {
		if err := config.CheckIssuer(e.v); err != nil {
			return Metadata{}, nil, fmt.Errorf("the discovery document of %s has an unusable %s: %w", issuer, e.name, err)
		}
	}
	keys, err := c.keys(ctx, m.JWKS)
	if err != nil {
		return Metadata{}, nil, err
	}
	return m, keys, nil
}

func (c *Client) keys(ctx context.Context, uri string) (map[string]crypto.PublicKey, error) {
	var set struct {
		Keys []struct {
			Kty, Kid, Use, Crv, N, E, X, Y string
		} `json:"keys"`
	}
	if err := c.getJSON(ctx, uri, &set); err != nil {
		return nil, err
	}
	out := map[string]crypto.PublicKey{}
	for _, k := range set.Keys {
		if k.Use != "" && k.Use != "sig" {
			continue
		}
		var key crypto.PublicKey
		switch {
		case k.Kty == "RSA":
			key = rsaKey(k.N, k.E)
		case k.Kty == "EC" && k.Crv == "P-256":
			key = ecKey(k.X, k.Y)
		}
		if key != nil {
			out[k.Kid] = key
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("%s has no usable signing key, arrhub needs RS256 with at least 2048 bits or ES256", uri)
	}
	return out, nil
}

func rsaKey(n, e string) crypto.PublicKey {
	nb, err1 := base64.RawURLEncoding.DecodeString(n)
	eb, err2 := base64.RawURLEncoding.DecodeString(e)
	if err1 != nil || err2 != nil || len(eb) == 0 || len(eb) > 4 {
		return nil
	}
	k := &rsa.PublicKey{N: new(big.Int).SetBytes(nb), E: int(new(big.Int).SetBytes(eb).Int64())}
	if k.N.BitLen() < minRSABits || k.E < 3 {
		return nil
	}
	return k
}

func ecKey(x, y string) crypto.PublicKey {
	xb, err1 := base64.RawURLEncoding.DecodeString(x)
	yb, err2 := base64.RawURLEncoding.DecodeString(y)
	if err1 != nil || err2 != nil || len(xb) != 32 || len(yb) != 32 {
		return nil
	}
	k, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), append(append([]byte{4}, xb...), yb...))
	if err != nil {
		return nil
	}
	return k
}

func (c *Client) getJSON(ctx context.Context, url string, v any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return fmt.Errorf("%w: %s: %v", ErrUnreachable, url, err)
	}
	req.Header.Set("Accept", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("%w: cannot reach %s: %v", ErrUnreachable, url, err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%w: %s answered %s", ErrUnreachable, url, resp.Status)
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxBody)).Decode(v); err != nil {
		return fmt.Errorf("%s did not return valid JSON: %v", url, err)
	}
	return nil
}
