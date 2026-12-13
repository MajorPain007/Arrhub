package oidc

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

const (
	cacheFor   = time.Hour
	keysReload = 5 * time.Minute
	failedFor  = 10 * time.Second
	leeway     = 60 * time.Second
	scopes     = "openid profile email"
)

type provider struct {
	issuer   string
	meta     Metadata
	keys     map[string]crypto.PublicKey
	fetched  time.Time
	reloaded time.Time
}

type failure struct {
	issuer string
	at     time.Time
	err    error
}

type audience []string

func (a *audience) UnmarshalJSON(b []byte) error {
	var one string
	if json.Unmarshal(b, &one) == nil {
		*a = audience{one}
		return nil
	}
	return json.Unmarshal(b, (*[]string)(a))
}

type claims struct {
	Iss               string   `json:"iss"`
	Aud               audience `json:"aud"`
	Azp               string   `json:"azp"`
	Sub               string   `json:"sub"`
	Nonce             string   `json:"nonce"`
	Exp               *float64 `json:"exp"`
	Iat               *float64 `json:"iat"`
	Nbf               *float64 `json:"nbf"`
	PreferredUsername string   `json:"preferred_username"`
	Email             string   `json:"email"`
}

func (c *Client) provider(ctx context.Context, issuer string) (*provider, error) {
	c.mu.Lock()
	p, down := c.cur, c.down
	c.mu.Unlock()
	if p != nil && p.issuer == issuer && time.Since(p.fetched) < cacheFor {
		return p, nil
	}
	if down.issuer == issuer && time.Since(down.at) < failedFor {
		return nil, down.err
	}
	m, keys, err := c.discover(ctx, issuer)
	if err != nil {
		if ctx.Err() == nil {
			c.mu.Lock()
			c.down = failure{issuer: issuer, at: time.Now(), err: err}
			c.mu.Unlock()
		}
		return nil, err
	}
	p = &provider{issuer: issuer, meta: m, keys: keys, fetched: time.Now()}
	c.mu.Lock()
	c.cur = p
	c.mu.Unlock()
	return p, nil
}

func (c *Client) AuthURL(ctx context.Context, o config.OIDC, redirect, state, nonce, challenge string) (string, error) {
	p, err := c.provider(ctx, o.Issuer)
	if err != nil {
		return "", err
	}
	u, err := url.Parse(p.meta.Authorization)
	if err != nil {
		return "", err
	}
	q := u.Query()
	for k, v := range map[string]string{"response_type": "code", "client_id": o.ClientID, "redirect_uri": redirect, "scope": scopes, "state": state, "nonce": nonce, "code_challenge": challenge, "code_challenge_method": "S256"} {
		q.Set(k, v)
	}
	u.RawQuery = q.Encode()
	return u.String(), nil
}

func (c *Client) Login(ctx context.Context, o config.OIDC, code, verifier, redirect, nonce string) (string, error) {
	p, err := c.provider(ctx, o.Issuer)
	if err != nil {
		return "", err
	}
	raw, err := c.exchange(ctx, p.meta.Token, o, code, verifier, redirect)
	if err != nil {
		return "", err
	}
	cl, err := c.verify(ctx, p, raw)
	if err != nil {
		return "", fmt.Errorf("ID token rejected: %w", err)
	}
	if err := cl.check(p.meta.Issuer, o.ClientID, nonce, time.Now()); err != nil {
		return "", fmt.Errorf("ID token rejected: %w", err)
	}
	for _, name := range []string{cl.PreferredUsername, cl.Email} {
		if name != "" {
			return name, nil
		}
	}
	return cl.Sub, nil
}

func (c *Client) exchange(ctx context.Context, endpoint string, o config.OIDC, code, verifier, redirect string) (string, error) {
	form := url.Values{"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {redirect}, "code_verifier": {verifier}, "client_id": {o.ClientID}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	req.SetBasicAuth(url.QueryEscape(o.ClientID), url.QueryEscape(o.ClientSecret))
	resp, err := c.http.Do(req)
	if err != nil {
		return "", fmt.Errorf("%w: cannot reach the token endpoint %s: %v", ErrUnreachable, endpoint, err)
	}
	defer func() { _ = resp.Body.Close() }()
	var body struct {
		IDToken string `json:"id_token"`
		Error   string `json:"error"`
	}
	decodeErr := json.NewDecoder(io.LimitReader(resp.Body, maxBody)).Decode(&body)
	switch {
	case resp.StatusCode >= 500:
		return "", fmt.Errorf("%w: the token endpoint %s answered %s", ErrUnreachable, endpoint, resp.Status)
	case resp.StatusCode != http.StatusOK:
		return "", fmt.Errorf("the token endpoint refused the code: %s, error %.100q", resp.Status, body.Error)
	case decodeErr != nil || body.IDToken == "":
		return "", errors.New("the token endpoint answered without an ID token")
	}
	return body.IDToken, nil
}

func (c *Client) verify(ctx context.Context, p *provider, raw string) (claims, error) {
	var cl claims
	parts := strings.Split(raw, ".")
	if len(parts) != 3 {
		return cl, errors.New("not a signed JWT")
	}
	hb, err1 := base64.RawURLEncoding.DecodeString(parts[0])
	cb, err2 := base64.RawURLEncoding.DecodeString(parts[1])
	sig, err3 := base64.RawURLEncoding.DecodeString(parts[2])
	var h struct{ Alg, Kid string }
	if err := errors.Join(err1, err2, err3, json.Unmarshal(hb, &h)); err != nil {
		return cl, errors.New("not a valid JWT")
	}
	if h.Alg != "RS256" && h.Alg != "ES256" {
		return cl, fmt.Errorf("algorithm %.20q is not allowed, only RS256 and ES256", h.Alg)
	}
	key, err := c.key(ctx, p, h.Kid)
	if err != nil {
		return cl, err
	}
	sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	ok := false
	switch k := key.(type) {
	case *rsa.PublicKey:
		ok = h.Alg == "RS256" && rsa.VerifyPKCS1v15(k, crypto.SHA256, sum[:], sig) == nil
	case *ecdsa.PublicKey:
		ok = h.Alg == "ES256" && len(sig) == 64 && ecdsa.Verify(k, sum[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:]))
	}
	if !ok {
		return cl, errors.New("signature is invalid")
	}
	if err := json.Unmarshal(cb, &cl); err != nil {
		return cl, errors.New("claims are not valid JSON")
	}
	return cl, nil
}

func (c *Client) key(ctx context.Context, p *provider, kid string) (crypto.PublicKey, error) {
	c.mu.Lock()
	k, ok := p.keys[kid]
	reload := !ok && time.Since(p.reloaded) >= keysReload
	if reload {
		p.reloaded = time.Now()
	}
	c.mu.Unlock()
	if ok {
		return k, nil
	}
	if !reload {
		return nil, fmt.Errorf("key %.100q is unknown and the keys were reloaded less than 5 minutes ago", kid)
	}
	keys, err := c.keys(ctx, p.meta.JWKS)
	if err != nil {
		return nil, err
	}
	c.mu.Lock()
	p.keys = keys
	k, ok = keys[kid]
	c.mu.Unlock()
	if !ok {
		return nil, fmt.Errorf("key %.100q is unknown to the provider", kid)
	}
	return k, nil
}

func (cl claims) check(issuer, clientID, nonce string, now time.Time) error {
	at := func(v *float64) time.Time { return time.Unix(int64(*v), 0) }
	switch {
	case cl.Iss != issuer:
		return fmt.Errorf("the token was not issued by %s", issuer)
	case !slices.Contains(cl.Aud, clientID):
		return errors.New("the token is not meant for this client ID")
	case len(cl.Aud) > 1 && cl.Azp != clientID:
		return errors.New("the token has several audiences and azp is not this client ID")
	case cl.Exp == nil || now.After(at(cl.Exp).Add(leeway)):
		return errors.New("the token has expired")
	case cl.Iat == nil || at(cl.Iat).After(now.Add(leeway)):
		return errors.New("the token was issued in the future or has no iat")
	case cl.Nbf != nil && at(cl.Nbf).After(now.Add(leeway)):
		return errors.New("the token is not valid yet")
	case subtle.ConstantTimeCompare([]byte(cl.Nonce), []byte(nonce)) != 1 || nonce == "":
		return errors.New("nonce does not match the login")
	case cl.Sub == "":
		return errors.New("the token has no subject")
	}
	return nil
}
