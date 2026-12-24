package auth

import (
	"cmp"
	"crypto/rand"
	"maps"
	"net/http"
	"time"

	"github.com/go-webauthn/webauthn/webauthn"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	halfCookie   = "arrhub_login"
	halfFor      = 5 * time.Minute
	confirmedFor = 10 * time.Minute
	wrongCode    = "the code is wrong or was already used"
)

type halfLogin struct {
	at       time.Time
	ceremony *webauthn.SessionData
}

func hasFactor(cur config.Auth) bool {
	return cur.TOTPSecret != "" || len(cur.Passkeys) > 0
}

func (a *Auth) startHalf(w http.ResponseWriter, r *http.Request) {
	cur := a.cfg.Auth()
	next := struct {
		Code          bool   `json:"code"`
		Passkey       bool   `json:"passkey"`
		PasskeyOrigin string `json:"passkeyOrigin,omitempty"`
	}{Code: cur.TOTPSecret != "", Passkey: len(cur.Passkeys) > 0 && a.party != nil}
	if !next.Code && !next.Passkey {
		noPasskeys(w)
		return
	}
	if next.Passkey {
		next.PasskeyOrigin = a.cfg.PublicURL
	}
	token := rand.Text()
	a.mu.Lock()
	maps.DeleteFunc(a.halves, func(_ string, h halfLogin) bool { return time.Since(h.at) >= halfFor })
	a.halves[token] = halfLogin{at: time.Now()}
	a.mu.Unlock()
	setHalfCookie(w, r, token, int(halfFor.Seconds()))
	respond.JSON(w, http.StatusOK, next)
}

func setHalfCookie(w http.ResponseWriter, r *http.Request, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{Name: halfCookie, Value: value, Path: "/api/auth/login", MaxAge: maxAge, HttpOnly: true, Secure: secure(r), SameSite: http.SameSiteStrictMode})
}

func (a *Auth) half(w http.ResponseWriter, r *http.Request) (string, bool) {
	if c, err := r.Cookie(halfCookie); err == nil {
		a.mu.Lock()
		defer a.mu.Unlock()
		if h, ok := a.halves[c.Value]; ok && time.Since(h.at) < halfFor {
			return c.Value, true
		}
	}
	respond.Coded(w, http.StatusUnauthorized, "login_expired", "the login has expired, enter the password again", nil)
	return "", false
}

func (a *Auth) finishHalf(w http.ResponseWriter, r *http.Request, token, method string) {
	a.mu.Lock()
	_, ok := a.halves[token]
	delete(a.halves, token)
	a.mu.Unlock()
	if !ok {
		respond.Coded(w, http.StatusUnauthorized, "login_expired", "the login has expired, enter the password again", nil)
		return
	}
	setHalfCookie(w, r, "", -1)
	a.finishLogin(w, r, method)
}

func (a *Auth) finishLogin(w http.ResponseWriter, r *http.Request, method string) {
	user := a.dropSession(r)
	a.log.Info("login successful", "method", method, "user", cmp.Or(user, config.ModeLocal))
	a.startSession(w, r, user, true)
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) loginCode(w http.ResponseWriter, r *http.Request) {
	token, ok := a.half(w, r)
	if !ok {
		return
	}
	var req struct {
		Code string `json:"code"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	if !a.check(w, r, func() bool { return a.useCode(req.Code) }, http.StatusUnauthorized, "wrong_code", wrongCode) {
		return
	}
	a.finishHalf(w, r, token, "local+code")
}

func (a *Auth) editSession(token string, edit func(*session)) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if s, ok := a.sessions[token]; ok {
		edit(&s)
		a.sessions[token] = s
	}
}

func (a *Auth) confirmed(w http.ResponseWriter, r *http.Request) (string, session, bool) {
	token, _, ok := a.session(w, r)
	if !ok {
		respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
		return "", session{}, false
	}
	a.mu.Lock()
	s := a.sessions[token]
	a.mu.Unlock()
	if time.Since(s.confirmed) >= confirmedFor {
		respond.Coded(w, http.StatusForbidden, "confirm_login", "changing the two-factor login needs a login with password within the last 10 minutes, log in with POST /api/auth/login again", nil)
		return "", session{}, false
	}
	return token, s, true
}

func (a *Auth) changeFactors(w http.ResponseWriter, r *http.Request, token, what string, edit func(*config.Auth) bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	cur := a.cfg.Auth()
	if !edit(&cur) {
		respond.Error(w, http.StatusNotFound, "this passkey does not exist")
		return
	}
	if err := a.cfg.SetAuth(cur); err != nil {
		a.fail(w, err)
		return
	}
	s := a.sessions[token]
	s.secret, s.ceremony = "", nil
	a.sessions[token] = s
	a.endOthers(token)
	a.log.Info(what+", other sessions ended", "user", cmp.Or(s.user, config.ModeLocal), "ip", a.Sender(r))
	w.WriteHeader(http.StatusNoContent)
}

type passkeyInfo struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Created time.Time `json:"created"`
}

func (a *Auth) getMFA(w http.ResponseWriter, r *http.Request) {
	if !a.authorized(w, r) {
		respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
		return
	}
	cur := a.cfg.Auth()
	out := struct {
		Username      string        `json:"username"`
		Confirmed     bool          `json:"confirmed"`
		Code          bool          `json:"code"`
		Passkeys      []passkeyInfo `json:"passkeys"`
		PasskeyOrigin string        `json:"passkeyOrigin,omitempty"`
	}{Username: cur.Username, Code: cur.TOTPSecret != "", Passkeys: []passkeyInfo{}}
	if token, _, ok := a.session(w, r); ok {
		a.mu.Lock()
		out.Confirmed = time.Since(a.sessions[token].confirmed) < confirmedFor
		a.mu.Unlock()
	}
	if a.party != nil {
		out.PasskeyOrigin = a.cfg.PublicURL
	}
	for _, p := range cur.Passkeys {
		out.Passkeys = append(out.Passkeys, passkeyInfo{p.ID, p.Name, p.Created})
	}
	respond.JSON(w, http.StatusOK, out)
}
