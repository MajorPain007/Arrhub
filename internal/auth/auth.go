package auth

import (
	"cmp"
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"log/slog"
	"maps"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"path"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/go-webauthn/webauthn/webauthn"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/oidc"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	anonymous   = "anonymous"
	cookieName  = "arrhub_session"
	sessionIdle = 30 * 24 * time.Hour
	minPassword = 10
	maxUsername = 64
	hashScheme  = "pbkdf2-sha256"
	hashRounds  = 600000
	hashLen     = 32

	maxRejectedHosts = 20
	maxHostName      = 253

	setupWindow = 30 * time.Minute
)

type session struct {
	last, confirmed time.Time
	user            string
	secret          string
	ceremony        *webauthn.SessionData
}

type Auth struct {
	cfg     *config.Config
	log     *slog.Logger
	csrf    *http.CrossOriginProtection
	oidc    *oidc.Client
	party   *webauthn.WebAuthn
	started time.Time

	mu       sync.Mutex
	sessions map[string]session
	halves   map[string]halfLogin
	lastStep int64
	pending  map[string]attempt
	rejected map[string]bool

	loginMu sync.Mutex
	logins  *limiter
	tokens  *limiter
}

func New(cfg *config.Config, log *slog.Logger) *Auth {
	a := &Auth{
		cfg: cfg, log: log, csrf: http.NewCrossOriginProtection(), oidc: oidc.New(), started: time.Now(), party: newParty(cfg.PublicURL), sessions: map[string]session{}, halves: map[string]halfLogin{}, pending: map[string]attempt{}, rejected: map[string]bool{},
		logins: newLimiter("login", "login", true, log), tokens: newLimiter("token", "API token check", false, log),
	}
	if cur := cfg.Auth(); cur.PasswordHash == "" && cur.Mode != config.ModeNone {
		log.Warn("no login set up yet; open arrhub in the browser within 30 minutes to set it up, later restart the container first", "until", a.started.Add(setupWindow).Format(time.TimeOnly))
	}
	a.csrf.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		respond.Error(w, http.StatusForbidden, "cross-origin request rejected")
	}))
	return a
}

func (a *Auth) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/auth/status", a.status)
	mux.HandleFunc("POST /api/auth/setup", a.setup)
	mux.HandleFunc("POST /api/auth/login", a.login)
	mux.HandleFunc("POST /api/auth/login/code", a.loginCode)
	mux.HandleFunc("POST /api/auth/login/passkey/start", a.loginPasskeyStart)
	mux.HandleFunc("POST /api/auth/login/passkey", a.loginPasskey)
	mux.HandleFunc("GET /api/auth/mfa", a.getMFA)
	mux.HandleFunc("POST /api/auth/mfa/totp", a.startTOTP)
	mux.HandleFunc("PUT /api/auth/mfa/totp", a.confirmTOTP)
	mux.HandleFunc("DELETE /api/auth/mfa/totp", a.deleteTOTP)
	mux.HandleFunc("POST /api/auth/mfa/passkeys/start", a.startPasskey)
	mux.HandleFunc("POST /api/auth/mfa/passkeys", a.addPasskey)
	mux.HandleFunc("PUT /api/auth/mfa/passkeys/{id}", a.renamePasskey)
	mux.HandleFunc("DELETE /api/auth/mfa/passkeys/{id}", a.deletePasskey)
	mux.HandleFunc("POST /api/auth/logout", a.logout)
	mux.HandleFunc("POST /api/auth/password", a.password)
	mux.HandleFunc("PUT /api/auth/mode", a.mode)
	mux.HandleFunc("GET /api/auth/oidc", a.getOIDC)
	mux.HandleFunc("PUT /api/auth/oidc", a.putOIDC)
	mux.HandleFunc("POST /api/auth/oidc/test", a.testOIDC)
	mux.HandleFunc("GET /api/auth/oidc/start", a.startOIDC)
	mux.HandleFunc("GET /api/auth/oidc/callback", a.callbackOIDC)
	mux.HandleFunc("GET /api/tokens", a.listTokens)
	mux.HandleFunc("POST /api/tokens", a.createToken)
	mux.HandleFunc("DELETE /api/tokens/{id}", a.deleteToken)
	return mux
}

const OriginalPrefix = "/app/"

func (a *Auth) Middleware(next http.Handler) http.Handler {
	checked := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if slices.ContainsFunc(strings.Split(r.URL.Path, "/"), func(s string) bool { return s == "." || s == ".." }) {
			respond.Error(w, http.StatusBadRequest, "request rejected: path must not contain . or .. segments")
			return
		}
		next.ServeHTTP(w, r)
	})
	session := a.csrf.Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if host := hostName(r.Host); !a.hostAllowed(host) && r.URL.Path != "/healthz" {
			host = host[:min(len(host), maxHostName)]
			a.reject(host)
			respond.Error(w, http.StatusForbidden, fmt.Sprintf("arrhub does not answer to the host name %q; add it to ARRHUB_HOSTS and restart arrhub, or open arrhub by its IP address", host))
			return
		}
		p := path.Clean(r.URL.Path)
		original := strings.HasPrefix(p, OriginalPrefix)
		if original && !sameOrigin(r) {
			respond.Error(w, http.StatusForbidden, "request rejected: open this app inside the arrhub web interface")
			return
		}
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
		default:
			if !original && r.Header.Get("X-Arrhub") != "1" {
				respond.Error(w, http.StatusForbidden, "request rejected: header X-Arrhub: 1 is missing")
				return
			}
		}
		if original || strings.HasPrefix(p, "/api/") && !strings.HasPrefix(p, "/api/auth/") {
			user, ok := a.user(w, r)
			if !ok {
				respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
				return
			}
			r = withUser(r, user)
		}
		if strings.HasPrefix(p, "/api/i/") && !a.fromInterface(r, p) {
			a.log.Warn("instance request rejected, not from the web interface", "method", r.Method, "path", p, "fetchSite", r.Header.Get("Sec-Fetch-Site"), "fetchDest", r.Header.Get("Sec-Fetch-Dest"))
			respond.Error(w, http.StatusForbidden, "request rejected: requests to instances need the header X-Arrhub: 1 from the arrhub web interface, or an API token")
			return
		}
		checked.ServeHTTP(w, r)
	}))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if secret, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer "); ok && !strings.HasPrefix(path.Clean(r.URL.Path), OriginalPrefix) {
			a.bearer(w, r, secret, checked)
			return
		}
		session.ServeHTTP(w, r)
	})
}

func (a *Auth) status(w http.ResponseWriter, r *http.Request) {
	cur := a.cfg.Auth()
	s := struct {
		Mode          string   `json:"mode"`
		ModeLocked    bool     `json:"modeLocked"`
		OIDCLocked    bool     `json:"oidcLocked"`
		SetupRequired bool     `json:"setupRequired"`
		SetupOpen     bool     `json:"setupOpen"`
		SetupModes    []string `json:"setupModes,omitempty"`
		Authenticated bool     `json:"authenticated"`
		Username      string   `json:"username,omitempty"`
		TwoFactor     bool     `json:"twoFactor"`
		Language      string   `json:"language,omitempty"`
	}{Language: a.cfg.Language(), Mode: cur.Mode, ModeLocked: a.cfg.AuthMode != "", OIDCLocked: a.cfg.OIDCLocked(), SetupRequired: cur.PasswordHash == "", Authenticated: cur.Mode == config.ModeNone}
	if s.SetupRequired {
		s.SetupOpen, s.SetupModes = cur.Mode != config.ModeNone && a.setupOpen(), a.setupModes()
	}
	if _, user, ok := a.session(w, r); ok {
		s.Authenticated, s.Username, s.TwoFactor = true, cmp.Or(user, cur.Username), hasFactor(cur)
	}
	respond.JSON(w, http.StatusOK, s)
}

func (a *Auth) setup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mode     string `json:"mode"`
		Username string `json:"username"`
		Password string `json:"password"`
		oidcInput
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	cur := a.cfg.Auth()
	if cur.PasswordHash != "" {
		alreadySet(w)
		return
	}
	if !a.check(w, r, func() bool { return cur.Mode == config.ModeNone || a.setupOpen() }, http.StatusForbidden, "setup_closed", "arrhub can only be set up within 30 minutes after it starts. Restart the container to set up arrhub") {
		return
	}
	if modes := a.setupModes(); !slices.Contains(modes, req.Mode) {
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("mode %q cannot be chosen, allowed: %s", req.Mode, strings.Join(modes, ", ")))
		return
	}
	if req.Mode == config.ModeNone {
		a.setupNone(w)
		return
	}
	if n := utf8.RuneCountInString(req.Username); n < 1 || n > maxUsername {
		respond.Coded(w, http.StatusBadRequest, "username_length", fmt.Sprintf("username must have 1 to %d characters", maxUsername), nil)
		return
	}
	if !a.checkNewPassword(w, req.Password) {
		return
	}
	o := a.merged(req.oidcInput)
	if req.Mode == config.ModeOIDC {
		if err := config.CheckIssuer(o.Issuer); o.Issuer != "" && err != nil {
			respond.Error(w, http.StatusBadRequest, "issuer "+err.Error())
			return
		}
		if !a.oidcReady(w, r, o) {
			return
		}
	}
	hash, ok := a.hash(w, req.Password)
	if !ok {
		return
	}
	if req.Mode == config.ModeOIDC && !a.cfg.OIDCLocked() {
		if err := a.cfg.SetOIDC(o); err != nil {
			a.fail(w, err)
			return
		}
	}
	set, err := a.setInitial(config.Auth{Mode: req.Mode, Username: req.Username, PasswordHash: hash})
	if err != nil {
		a.fail(w, err)
		return
	}
	if !set {
		alreadySet(w)
		return
	}
	a.log.Info("login set up", "mode", req.Mode)
	a.startSession(w, r, "", true)
	w.WriteHeader(http.StatusNoContent)
}

func alreadySet(w http.ResponseWriter) {
	respond.Coded(w, http.StatusConflict, "password_exists", "a password is already set; log in, or set ARRHUB_RESET_PASSWORD to a new value and restart arrhub to reset it", nil)
}

func (a *Auth) setupNone(w http.ResponseWriter) {
	if a.cfg.Auth().Mode == config.ModeNone {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	set, err := a.setInitial(config.Auth{Mode: config.ModeNone})
	if err != nil {
		a.fail(w, err)
		return
	}
	if !set {
		alreadySet(w)
		return
	}
	a.log.Warn("login disabled in the setup, everyone who can reach arrhub has full access")
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) setupOpen() bool {
	return time.Since(a.started) < setupWindow
}

func (a *Auth) setupModes() []string {
	if a.cfg.AuthMode != "" {
		return []string{a.cfg.AuthMode}
	}
	return []string{config.ModeLocal, config.ModeNone, config.ModeOIDC}
}

func (a *Auth) setInitial(next config.Auth) (bool, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cfg.Auth().PasswordHash != "" {
		return false, nil
	}
	return true, a.cfg.SetAuth(next)
}

func (a *Auth) login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	if !a.check(w, r, func() bool { return a.credentialsOK(req.Username, req.Password) }, http.StatusUnauthorized, "wrong_login", "wrong username or password") {
		return
	}
	if hasFactor(a.cfg.Auth()) {
		a.startHalf(w, r)
		return
	}
	a.finishLogin(w, r, config.ModeLocal)
}

func (a *Auth) logout(w http.ResponseWriter, r *http.Request) {
	a.dropSession(r)
	setCookie(w, r, "", -1)
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) dropSession(r *http.Request) string {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return ""
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	user := a.sessions[c.Value].user
	delete(a.sessions, c.Value)
	return user
}

func (a *Auth) password(w http.ResponseWriter, r *http.Request) {
	token, user, ok := a.session(w, r)
	user = cmp.Or(user, config.ModeLocal)
	if a.cfg.Auth().Mode == config.ModeNone {
		user, ok = anonymous, true
	}
	if !ok {
		respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
		return
	}
	var req struct {
		Current string `json:"current"`
		New     string `json:"new"`
	}
	if !respond.Decode(w, r, &req) || !a.checkNewPassword(w, req.New) {
		return
	}
	if !a.check(w, r, func() bool { return a.credentialsOK(a.cfg.Auth().Username, req.Current) }, http.StatusForbidden, "wrong_password", "current password is wrong") {
		return
	}
	hash, ok := a.hash(w, req.New)
	if !ok {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	cur := a.cfg.Auth()
	cur.PasswordHash = hash
	if err := a.cfg.SetAuth(cur); err != nil {
		a.fail(w, err)
		return
	}
	a.endOthers(token)
	a.log.Info("password changed, other sessions ended", "user", user)
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) endOthers(token string) {
	maps.DeleteFunc(a.sessions, func(t string, _ session) bool { return t != token })
	clear(a.halves)
}

func (a *Auth) mode(w http.ResponseWriter, r *http.Request) {
	user, ok := a.user(w, r)
	if !ok {
		respond.Coded(w, http.StatusUnauthorized, "login_required", "login required", nil)
		return
	}
	var req struct {
		Mode string `json:"mode"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	if req.Mode != config.ModeLocal && req.Mode != config.ModeNone && req.Mode != config.ModeOIDC {
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("mode %q is unknown, allowed: %s, %s, %s", req.Mode, config.ModeLocal, config.ModeNone, config.ModeOIDC))
		return
	}
	if a.cfg.AuthMode != "" {
		respond.Coded(w, http.StatusConflict, "mode_locked", fmt.Sprintf("the login mode is set by ARRHUB_AUTH_MODE=%s; change or remove the variable and restart arrhub", a.cfg.AuthMode), nil)
		return
	}
	switch {
	case req.Mode == config.ModeLocal && a.cfg.Auth().PasswordHash == "":
		respond.Coded(w, http.StatusConflict, "no_login", "no login exists yet; create it with POST /api/auth/setup (mode local, username, password)", nil)
		return
	case req.Mode == config.ModeOIDC && a.cfg.Auth().PasswordHash == "":
		respond.Coded(w, http.StatusConflict, "oidc_needs_login", "OIDC needs a local password as emergency access; create the login first with POST /api/auth/setup (mode local, username, password)", nil)
		return
	case req.Mode == config.ModeOIDC && !a.oidcReady(w, r, a.cfg.OIDC()):
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	cur := a.cfg.Auth()
	cur.Mode = req.Mode
	if err := a.cfg.SetAuth(cur); err != nil {
		a.fail(w, err)
		return
	}
	if req.Mode != config.ModeOIDC {
		for t, s := range a.sessions {
			if s.user != "" {
				delete(a.sessions, t)
			}
		}
	}
	if req.Mode == config.ModeNone {
		a.log.Warn("login disabled, everyone who can reach arrhub has full access", "user", user)
	} else {
		a.log.Info("login enabled", "mode", req.Mode, "user", user)
	}
	w.WriteHeader(http.StatusNoContent)
}

func sameOrigin(r *http.Request) bool {
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" {
		return site == "same-origin"
	}
	from, err := url.Parse(cmp.Or(r.Header.Get("Origin"), r.Header.Get("Referer")))
	return err == nil && from.Host == r.Host
}

func (a *Auth) fromInterface(r *http.Request, p string) bool {
	site := r.Header.Get("Sec-Fetch-Site")
	if site != "" && site != "same-origin" {
		return false
	}
	if r.Header.Get("X-Arrhub") == "1" {
		return true
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return false
	}
	if site == "" {
		ref, err := url.Parse(r.Header.Get("Referer"))
		if err != nil || ref.Host != r.Host {
			return false
		}
	} else if r.Header.Get("Sec-Fetch-Dest") != "image" {
		return false
	}
	id, rest, _ := strings.Cut(strings.TrimPrefix(p, "/api/i/"), "/")
	in, _ := a.cfg.Instance(id)
	return ImagePath(in.Type, rest)
}

func ImagePath(typ, rest string) bool {
	return slices.ContainsFunc(imagePaths[typ], func(prefix string) bool { return strings.HasPrefix(rest, prefix) }) && readPathChars.MatchString(rest)
}

func hostName(h string) string {
	if host, _, err := net.SplitHostPort(h); err == nil {
		h = host
	}
	return strings.TrimSuffix(strings.ToLower(strings.Trim(h, "[]")), ".")
}

func (a *Auth) hostAllowed(host string) bool {
	_, err := netip.ParseAddr(host)
	return err == nil || host == "localhost" || slices.Contains(a.cfg.Hosts, host)
}

func (a *Auth) reject(host string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.rejected[host] || len(a.rejected) >= maxRejectedHosts {
		return
	}
	a.rejected[host] = true
	a.log.Warn("request for an unknown host name rejected; if arrhub should answer to it, add it to ARRHUB_HOSTS", "host", host)
}

func (a *Auth) RejectedHosts() []string {
	a.mu.Lock()
	defer a.mu.Unlock()
	return slices.Sorted(maps.Keys(a.rejected))
}

func (a *Auth) authorized(w http.ResponseWriter, r *http.Request) bool {
	_, ok := a.user(w, r)
	return ok
}

func (a *Auth) user(w http.ResponseWriter, r *http.Request) (string, bool) {
	if a.cfg.Auth().Mode == config.ModeNone {
		return anonymous, true
	}
	_, user, ok := a.session(w, r)
	return cmp.Or(user, config.ModeLocal), ok
}

func withUser(r *http.Request, user string) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), userKey{}, user))
}

func User(r *http.Request) string {
	user, _ := r.Context().Value(userKey{}).(string)
	return user
}

func (a *Auth) session(w http.ResponseWriter, r *http.Request) (string, string, bool) {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return "", "", false
	}
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	s, ok := a.sessions[c.Value]
	if !ok || now.Sub(s.last) >= sessionIdle {
		delete(a.sessions, c.Value)
		return "", "", false
	}
	s.last = now
	a.sessions[c.Value] = s
	setCookie(w, r, c.Value, int(sessionIdle.Seconds()))
	return c.Value, s.user, true
}

func (a *Auth) startSession(w http.ResponseWriter, r *http.Request, user string, confirmed bool) {
	token := rand.Text()
	now := time.Now()
	s := session{last: now, user: user}
	if confirmed {
		s.confirmed = now
	}
	a.mu.Lock()
	for t, s := range a.sessions {
		if now.Sub(s.last) >= sessionIdle {
			delete(a.sessions, t)
		}
	}
	a.sessions[token] = s
	a.mu.Unlock()
	setCookie(w, r, token, int(sessionIdle.Seconds()))
}

func (a *Auth) check(w http.ResponseWriter, r *http.Request, ok func() bool, status int, code, msg string) bool {
	ip := a.Sender(r)
	a.loginMu.Lock()
	defer a.loginMu.Unlock()
	if wait := a.logins.wait(ip); wait > 0 {
		tooMany(w, wait, "failed logins")
		return false
	}
	if ok() {
		return true
	}
	a.logins.fail(ip)
	respond.Coded(w, status, code, msg, nil)
	return false
}

func (a *Auth) credentialsOK(username, password string) bool {
	cur := a.cfg.Auth()
	userOK := subtle.ConstantTimeCompare([]byte(username), []byte(cur.Username)) == 1
	return checkHash(cur.PasswordHash, password) && userOK
}

func (a *Auth) checkNewPassword(w http.ResponseWriter, password string) bool {
	if utf8.RuneCountInString(password) < minPassword {
		respond.Coded(w, http.StatusBadRequest, "password_short", fmt.Sprintf("password must have at least %d characters", minPassword), nil)
		return false
	}
	return true
}

func (a *Auth) hash(w http.ResponseWriter, password string) (string, bool) {
	salt := rand.Text()
	key, err := pbkdf2.Key(sha256.New, password, []byte(salt), hashRounds, hashLen)
	if err != nil {
		a.fail(w, fmt.Errorf("cannot hash password: %w", err))
		return "", false
	}
	return hashScheme + "$" + strconv.Itoa(hashRounds) + "$" + salt + "$" + base64.RawStdEncoding.EncodeToString(key), true
}

func checkHash(stored, password string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != hashScheme || parts[1] != strconv.Itoa(hashRounds) {
		return false
	}
	want, err := base64.RawStdEncoding.DecodeString(parts[3])
	if err != nil {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, password, []byte(parts[2]), hashRounds, hashLen)
	return err == nil && subtle.ConstantTimeCompare(got, want) == 1
}

func (a *Auth) fail(w http.ResponseWriter, err error) {
	a.log.Error("auth request failed", "error", err)
	respond.Error(w, http.StatusInternalServerError, err.Error())
}

func setCookie(w http.ResponseWriter, r *http.Request, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   secure(r),
		SameSite: http.SameSiteStrictMode,
	})
}

func secure(r *http.Request) bool {
	return r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
}
