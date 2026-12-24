package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/oidc"
)

const (
	stateCookie = "arrhub_oidc"
	stateFor    = 10 * time.Minute
	maxPending  = 100
	maxPerAddr  = 10
	maxBrowser  = 64
)

type attempt struct {
	browser, verifier, nonce, redirect, addr string
	at                                       time.Time
}

func (a *Auth) startOIDC(w http.ResponseWriter, r *http.Request) {
	o := a.cfg.OIDC()
	if a.cfg.Auth().Mode != config.ModeOIDC || o.Missing() != "" {
		a.loginFailed(w, r, "config", "the login mode is not oidc or OIDC is not set up completely")
		return
	}
	browser := rand.Text()
	if c, err := r.Cookie(stateCookie); err == nil && c.Value != "" && len(c.Value) <= maxBrowser {
		browser = c.Value
	}
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	verifier := base64.RawURLEncoding.EncodeToString(b)
	sum := sha256.Sum256([]byte(verifier))
	state, nonce, redirect := rand.Text(), rand.Text(), a.redirectURL(r)
	target, err := a.oidc.AuthURL(r.Context(), o, redirect, state, nonce, base64.RawURLEncoding.EncodeToString(sum[:]))
	if err != nil {
		a.loginFailed(w, r, failCode(err), err.Error())
		return
	}
	now, addr := time.Now(), a.Sender(r)
	a.mu.Lock()
	var oldest, mine string
	n := 0
	for s, at := range a.pending {
		if now.Sub(at.at) >= stateFor {
			delete(a.pending, s)
			continue
		}
		if oldest == "" || at.at.Before(a.pending[oldest].at) {
			oldest = s
		}
		if at.addr == addr {
			n++
			if mine == "" || at.at.Before(a.pending[mine].at) {
				mine = s
			}
		}
	}
	switch {
	case n >= maxPerAddr:
		delete(a.pending, mine)
	case len(a.pending) >= maxPending:
		delete(a.pending, oldest)
	}
	a.pending[state] = attempt{browser: browser, verifier: verifier, nonce: nonce, redirect: redirect, addr: addr, at: now}
	a.mu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: stateCookie, Value: browser, Path: "/api/auth/oidc", MaxAge: int(stateFor.Seconds()), HttpOnly: true, Secure: secure(r), SameSite: http.SameSiteLaxMode})
	http.Redirect(w, r, target, http.StatusSeeOther)
}

func (a *Auth) callbackOIDC(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	a.mu.Lock()
	at, ok := a.pending[q.Get("state")]
	delete(a.pending, q.Get("state"))
	a.mu.Unlock()
	c, err := r.Cookie(stateCookie)
	if !ok || time.Since(at.at) >= stateFor || err != nil || subtle.ConstantTimeCompare([]byte(c.Value), []byte(at.browser)) != 1 {
		a.loginFailed(w, r, "expired", "state is unknown, expired, already used or belongs to another browser")
		return
	}
	if e := q.Get("error"); e != "" {
		a.loginFailed(w, r, "denied", fmt.Sprintf("the provider answered with error %.100q", e))
		return
	}
	o := a.cfg.OIDC()
	if a.cfg.Auth().Mode != config.ModeOIDC || o.Missing() != "" {
		a.loginFailed(w, r, "config", "the login mode is not oidc or OIDC is not set up completely")
		return
	}
	user, err := a.oidc.Login(r.Context(), o, q.Get("code"), at.verifier, at.redirect, at.nonce)
	if err != nil {
		a.loginFailed(w, r, failCode(err), err.Error())
		return
	}
	a.log.Info("login successful", "method", "oidc", "user", user)
	a.startSession(w, r, user, false)
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func failCode(err error) string {
	if errors.Is(err, oidc.ErrUnreachable) {
		return "unreachable"
	}
	return "rejected"
}

func (a *Auth) loginFailed(w http.ResponseWriter, r *http.Request, code, reason string) {
	a.log.Warn("OIDC login failed", "reason", reason)
	http.Redirect(w, r, "/#/login/failed/"+code, http.StatusSeeOther)
}
