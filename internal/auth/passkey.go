package auth

import (
	"bytes"
	"cmp"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/netip"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	maxPasskeys    = 20
	maxPasskeyName = 64
)

type owner struct {
	name  string
	creds []webauthn.Credential
}

func (o owner) WebAuthnID() []byte                         { return []byte("arrhub") }
func (o owner) WebAuthnName() string                       { return o.name }
func (o owner) WebAuthnDisplayName() string                { return o.name }
func (o owner) WebAuthnCredentials() []webauthn.Credential { return o.creds }

func newParty(publicURL string) *webauthn.WebAuthn {
	u, err := url.Parse(publicURL)
	if err != nil || u.Scheme != "https" && u.Hostname() != "localhost" {
		return nil
	}
	if _, err := netip.ParseAddr(u.Hostname()); err == nil {
		return nil
	}
	limit := webauthn.TimeoutConfig{Enforce: true, Timeout: halfFor, TimeoutUVD: halfFor}
	party, err := webauthn.New(&webauthn.Config{
		RPID: u.Hostname(), RPDisplayName: "arrhub", RPOrigins: []string{publicURL},
		Timeouts: webauthn.TimeoutsConfig{Login: limit, Registration: limit},
	})
	if err != nil {
		return nil
	}
	return party
}

func ownerOf(cur config.Auth) (owner, error) {
	o := owner{name: cur.Username}
	for _, p := range cur.Passkeys {
		var c webauthn.Credential
		if err := json.Unmarshal(p.Credential, &c); err != nil {
			return o, fmt.Errorf("stored passkey %q is broken: %w", p.Name, err)
		}
		o.creds = append(o.creds, c)
	}
	return o, nil
}

func noPasskeys(w http.ResponseWriter) {
	respond.Coded(w, http.StatusConflict, "passkey_unavailable", "passkeys need ARRHUB_PUBLIC_URL with the https address of arrhub; set it and restart arrhub", nil)
}

func (a *Auth) owner(w http.ResponseWriter) (owner, bool) {
	if a.party == nil {
		noPasskeys(w)
		return owner{}, false
	}
	o, err := ownerOf(a.cfg.Auth())
	if err != nil {
		a.fail(w, err)
	}
	return o, err == nil
}

func (a *Auth) loginPasskeyStart(w http.ResponseWriter, r *http.Request) {
	token, ok := a.half(w, r)
	if !ok {
		return
	}
	o, ok := a.owner(w)
	if !ok {
		return
	}
	options, ceremony, err := a.party.BeginLogin(o)
	if err != nil {
		a.fail(w, err)
		return
	}
	a.mu.Lock()
	if h, ok := a.halves[token]; ok {
		h.ceremony = ceremony
		a.halves[token] = h
	}
	a.mu.Unlock()
	respond.JSON(w, http.StatusOK, options)
}

func (a *Auth) loginPasskey(w http.ResponseWriter, r *http.Request) {
	token, ok := a.half(w, r)
	if !ok {
		return
	}
	o, ok := a.owner(w)
	if !ok {
		return
	}
	var raw json.RawMessage
	if !respond.Decode(w, r, &raw) {
		return
	}
	a.mu.Lock()
	h := a.halves[token]
	ceremony := h.ceremony
	if ceremony != nil {
		h.ceremony = nil
		a.halves[token] = h
	}
	a.mu.Unlock()
	if !a.check(w, r, func() bool { return a.usePasskey(o, ceremony, raw) }, http.StatusUnauthorized, "wrong_passkey", "the passkey was not accepted") {
		return
	}
	a.finishHalf(w, r, token, "local+passkey")
}

func (a *Auth) usePasskey(o owner, ceremony *webauthn.SessionData, raw []byte) bool {
	used, err := a.validPasskey(o, ceremony, raw)
	if err == nil {
		err = a.keepUsed(used)
	}
	if err != nil {
		a.log.Warn("passkey rejected", "reason", passkeyReason(err))
	}
	return err == nil
}

func (a *Auth) validPasskey(o owner, ceremony *webauthn.SessionData, raw []byte) (*webauthn.Credential, error) {
	if ceremony == nil {
		return nil, errors.New("no passkey login was started, or its challenge was already used")
	}
	parsed, err := protocol.ParseCredentialRequestResponseBytes(raw)
	if err != nil {
		return nil, err
	}
	used, err := a.party.ValidateLogin(o, *ceremony, parsed)
	if err == nil && used.Authenticator.CloneWarning {
		err = errors.New("the counter of the passkey went backwards, it may have been copied")
	}
	return used, err
}

func passkeyReason(err error) string {
	if p, ok := errors.AsType[*protocol.Error](err); ok {
		return strings.TrimSpace(p.Details + " " + p.DevInfo)
	}
	return err.Error()
}

func (a *Auth) keepUsed(used *webauthn.Credential) error {
	raw, err := json.Marshal(used)
	if err != nil {
		return err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	cur := a.cfg.Auth()
	o, err := ownerOf(cur)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(o.creds, func(c webauthn.Credential) bool { return bytes.Equal(c.ID, used.ID) })
	if i < 0 {
		return errors.New("the passkey was removed")
	}
	if o.creds[i].Authenticator.SignCount == used.Authenticator.SignCount && o.creds[i].Flags == used.Flags {
		return nil
	}
	cur.Passkeys = slices.Clone(cur.Passkeys)
	cur.Passkeys[i].Credential = raw
	return a.cfg.SetAuth(cur)
}

func (a *Auth) startPasskey(w http.ResponseWriter, r *http.Request) {
	token, _, ok := a.confirmed(w, r)
	if !ok {
		return
	}
	o, ok := a.owner(w)
	if !ok {
		return
	}
	if len(o.creds) >= maxPasskeys {
		respond.Error(w, http.StatusConflict, fmt.Sprintf("at most %d passkeys, remove one first", maxPasskeys))
		return
	}
	options, ceremony, err := a.party.BeginRegistration(o, webauthn.WithExclusions(webauthn.Credentials(o.creds).CredentialDescriptors()))
	if err != nil {
		a.fail(w, err)
		return
	}
	a.editSession(token, func(s *session) { s.ceremony = ceremony })
	respond.JSON(w, http.StatusOK, options)
}

func passkeyName(w http.ResponseWriter, name string) (string, bool) {
	name = strings.TrimSpace(name)
	if n := utf8.RuneCountInString(name); n < 1 || n > maxPasskeyName {
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("name must have 1 to %d characters", maxPasskeyName))
		return "", false
	}
	return name, true
}

func (a *Auth) addPasskey(w http.ResponseWriter, r *http.Request) {
	token, s, ok := a.confirmed(w, r)
	if !ok {
		return
	}
	o, ok := a.owner(w)
	if !ok {
		return
	}
	var req struct {
		Name       string          `json:"name"`
		Credential json.RawMessage `json:"credential"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	name, ok := passkeyName(w, req.Name)
	if !ok {
		return
	}
	a.editSession(token, func(s *session) { s.ceremony = nil })
	raw, err := a.newPasskey(o, s.ceremony, req.Credential)
	if err != nil {
		a.log.Warn("passkey not added", "reason", passkeyReason(err))
		respond.Coded(w, http.StatusBadRequest, "wrong_passkey", "the passkey was not accepted", nil)
		return
	}
	a.changeFactors(w, r, token, "passkey added", func(cur *config.Auth) bool {
		cur.Passkeys = append(slices.Clone(cur.Passkeys), config.Passkey{ID: rand.Text(), Name: name, Created: time.Now().UTC().Truncate(time.Second), Credential: raw})
		return true
	})
}

func (a *Auth) newPasskey(o owner, ceremony *webauthn.SessionData, raw []byte) ([]byte, error) {
	if ceremony == nil {
		return nil, errors.New("no passkey setup was started, or its challenge was already used")
	}
	parsed, err := protocol.ParseCredentialCreationResponseBytes(raw)
	if err != nil {
		return nil, err
	}
	c, err := a.party.CreateCredential(o, *ceremony, parsed)
	if err != nil {
		return nil, err
	}
	return json.Marshal(c)
}

func (a *Auth) renamePasskey(w http.ResponseWriter, r *http.Request) {
	_, user, ok := a.session(w, r)
	if !ok {
		respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
		return
	}
	var req struct {
		Name string `json:"name"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	name, ok := passkeyName(w, req.Name)
	if !ok {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	cur := a.cfg.Auth()
	i := slices.IndexFunc(cur.Passkeys, func(p config.Passkey) bool { return p.ID == r.PathValue("id") })
	if i < 0 {
		respond.Error(w, http.StatusNotFound, "this passkey does not exist")
		return
	}
	cur.Passkeys = slices.Clone(cur.Passkeys)
	cur.Passkeys[i].Name = name
	if err := a.cfg.SetAuth(cur); err != nil {
		a.fail(w, err)
		return
	}
	a.log.Info("passkey renamed", "user", cmp.Or(user, config.ModeLocal))
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) deletePasskey(w http.ResponseWriter, r *http.Request) {
	token, _, ok := a.confirmed(w, r)
	if !ok {
		return
	}
	a.changeFactors(w, r, token, "passkey removed", func(cur *config.Auth) bool {
		before := len(cur.Passkeys)
		cur.Passkeys = slices.DeleteFunc(slices.Clone(cur.Passkeys), func(p config.Passkey) bool { return p.ID == r.PathValue("id") })
		return len(cur.Passkeys) < before
	})
}
