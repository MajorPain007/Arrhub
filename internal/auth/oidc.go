package auth

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

type oidcInput struct {
	Issuer       string `json:"issuer"`
	ClientID     string `json:"clientId"`
	ClientSecret string `json:"clientSecret"`
}

func (a *Auth) merged(in oidcInput) config.OIDC {
	stored := a.cfg.OIDC()
	if a.cfg.OIDCLocked() {
		return stored
	}
	o := config.OIDC{Issuer: strings.TrimSuffix(in.Issuer, "/"), ClientID: in.ClientID, ClientSecret: in.ClientSecret}
	if o.Issuer == "" {
		o.Issuer = stored.Issuer
	}
	if o.ClientID == "" {
		o.ClientID = stored.ClientID
	}
	if o.ClientSecret == "" && o.Issuer == stored.Issuer {
		o.ClientSecret = stored.ClientSecret
	}
	return o
}

func (a *Auth) getOIDC(w http.ResponseWriter, r *http.Request) {
	if !a.authorized(w, r) {
		respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
		return
	}
	o := a.cfg.OIDC()
	respond.JSON(w, http.StatusOK, struct {
		Issuer      string `json:"issuer"`
		ClientID    string `json:"clientId"`
		SecretSet   bool   `json:"secretSet"`
		Locked      bool   `json:"locked"`
		RedirectURL string `json:"redirectUrl"`
	}{o.Issuer, o.ClientID, o.ClientSecret != "", a.cfg.OIDCLocked(), a.redirectURL(r)})
}

func (a *Auth) putOIDC(w http.ResponseWriter, r *http.Request) {
	user, ok := a.user(w, r)
	if !ok {
		respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
		return
	}
	var req oidcInput
	if !respond.Decode(w, r, &req) {
		return
	}
	if a.cfg.Auth().Mode == config.ModeOIDC && !a.cfg.OIDCLocked() {
		if err := config.CheckIssuer(strings.TrimSuffix(req.Issuer, "/")); err != nil {
			respond.Error(w, http.StatusBadRequest, "issuer "+err.Error())
			return
		}
		if !a.oidcReady(w, r, a.merged(req)) {
			return
		}
	}
	err := a.cfg.SetOIDC(a.merged(req))
	switch {
	case errors.Is(err, config.ErrOIDCLocked):
		respond.Error(w, http.StatusConflict, err.Error())
	case errors.Is(err, config.ErrInvalidOIDC):
		respond.Error(w, http.StatusBadRequest, err.Error())
	case err != nil:
		a.fail(w, err)
	default:
		a.log.Info("OIDC settings saved", "issuer", a.cfg.OIDC().Issuer, "user", user)
		w.WriteHeader(http.StatusNoContent)
	}
}

func (a *Auth) testOIDC(w http.ResponseWriter, r *http.Request) {
	if !a.authorized(w, r) && !a.setupPending() {
		respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
		return
	}
	var req oidcInput
	if !respond.Decode(w, r, &req) {
		return
	}
	o := a.merged(req)
	if err := config.CheckIssuer(o.Issuer); err != nil {
		respond.Error(w, http.StatusBadRequest, "issuer "+err.Error())
		return
	}
	m, keys, err := a.oidc.Check(r.Context(), o.Issuer)
	if err != nil {
		a.log.Warn("OIDC test failed", "issuer", o.Issuer, "error", err)
		respond.Error(w, http.StatusBadGateway, err.Error())
		return
	}
	respond.JSON(w, http.StatusOK, struct {
		Issuer        string `json:"issuer"`
		Authorization string `json:"authorizationEndpoint"`
		Token         string `json:"tokenEndpoint"`
		JWKS          string `json:"jwksUri"`
		Keys          int    `json:"keys"`
	}{m.Issuer, m.Authorization, m.Token, m.JWKS, keys})
}

func (a *Auth) oidcReady(w http.ResponseWriter, r *http.Request, o config.OIDC) bool {
	if m := o.Missing(); m != "" {
		respond.Coded(w, http.StatusConflict, "oidc_incomplete", "OIDC is not set up completely, missing: "+m, map[string]string{"missing": m})
		return false
	}
	if _, _, err := a.oidc.Check(r.Context(), o.Issuer); err != nil {
		a.log.Warn("OIDC test failed", "issuer", o.Issuer, "error", err)
		respond.Coded(w, http.StatusBadGateway, "oidc_test_failed", fmt.Sprintf("OIDC test failed, fix the settings and try again: %v", err), map[string]string{"reason": err.Error()})
		return false
	}
	return true
}

func (a *Auth) setupPending() bool {
	cur := a.cfg.Auth()
	return cur.PasswordHash == "" && cur.Mode != config.ModeNone && a.setupOpen()
}

func (a *Auth) redirectURL(r *http.Request) string {
	base := a.cfg.PublicURL
	if base == "" {
		base = "http://" + r.Host
		if secure(r) {
			base = "https://" + r.Host
		}
	}
	return base + "/api/auth/oidc/callback"
}
