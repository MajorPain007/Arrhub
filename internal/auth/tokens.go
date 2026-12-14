package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	tokenPrefix  = "ah_"
	tokenBytes   = 32
	maxTokenName = 64
)

var (
	readPaths = map[string][]string{
		"sonarr":   arrReadPaths,
		"radarr":   arrReadPaths,
		"prowlarr": {"api/v1/indexer", "api/v1/indexerstats", "api/v1/history", "api/v1/health", "api/v1/system/status"},
		"seerr":    {"api/v1/request", "api/v1/issue", "api/v1/status", "api/v1/movie", "api/v1/tv"},
	}
	arrReadPaths = []string{
		"api/v3/queue", "api/v3/history", "api/v3/calendar", "api/v3/wanted", "api/v3/series", "api/v3/movie",
		"api/v3/episode", "api/v3/episodefile", "api/v3/moviefile", "api/v3/system/status", "api/v3/health",
		"api/v3/diskspace", "api/v3/command", "MediaCover",
	}
	imagePaths    = map[string][]string{"sonarr": {"MediaCover/", "MediaCoverProxy/"}, "radarr": {"MediaCover/", "MediaCoverProxy/"}}
	sabReadModes  = []string{"queue", "history", "version", "warnings", "server_stats"}
	readPathChars = regexp.MustCompile(`^[A-Za-z0-9/._-]*$`)
	indexerFeed   = regexp.MustCompile(`^api/v1/indexer/[^/]*/`)
)

type readKey struct{}

type userKey struct{}

type tokenView struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	Scope    string    `json:"scope"`
	Created  time.Time `json:"created"`
	LastUsed time.Time `json:"lastUsed,omitzero"`
	Token    string    `json:"token,omitempty"`
}

func view(t config.Token) tokenView {
	return tokenView{ID: t.ID, Name: t.Name, Scope: t.Scope, Created: t.Created, LastUsed: t.LastUsed}
}

func (a *Auth) listTokens(w http.ResponseWriter, _ *http.Request) {
	out := []tokenView{}
	for _, t := range a.cfg.Tokens() {
		out = append(out, view(t))
	}
	respond.JSON(w, http.StatusOK, out)
}

func (a *Auth) createToken(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name  string `json:"name"`
		Scope string `json:"scope"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	if n := utf8.RuneCountInString(req.Name); n < 1 || n > maxTokenName {
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("token name must have 1 to %d characters", maxTokenName))
		return
	}
	if req.Scope != config.ScopeRead && req.Scope != config.ScopeFull {
		respond.Error(w, http.StatusBadRequest, fmt.Sprintf("scope %q is unknown, allowed: %s, %s", req.Scope, config.ScopeRead, config.ScopeFull))
		return
	}
	b := make([]byte, tokenBytes)
	_, _ = rand.Read(b)
	secret := tokenPrefix + base64.RawURLEncoding.EncodeToString(b)
	t := config.Token{ID: strings.ToLower(rand.Text()), Name: req.Name, Scope: req.Scope, Hash: tokenHash(secret), Created: time.Now().UTC().Truncate(time.Second)}
	if err := a.cfg.AddToken(t); err != nil {
		a.fail(w, err)
		return
	}
	a.log.Info("API token created", "id", t.ID, "name", t.Name, "scope", t.Scope, "user", User(r))
	v := view(t)
	v.Token = secret
	respond.JSON(w, http.StatusCreated, v)
}

func (a *Auth) deleteToken(w http.ResponseWriter, r *http.Request) {
	t, err := a.cfg.DeleteToken(r.PathValue("id"))
	switch {
	case errors.Is(err, config.ErrTokenNotFound):
		respond.Error(w, http.StatusNotFound, err.Error())
	case err != nil:
		a.fail(w, err)
	default:
		a.log.Info("API token revoked", "id", t.ID, "name", t.Name, "user", User(r))
		w.WriteHeader(http.StatusNoContent)
	}
}

func (a *Auth) bearer(w http.ResponseWriter, r *http.Request, secret string, next http.Handler) {
	t, ok := a.lookup(secret)
	if !ok {
		ip := a.Sender(r)
		if wait := a.tokens.wait(ip); wait > 0 {
			tooMany(w, wait, "wrong API tokens from this address")
			return
		}
		a.tokens.fail(ip)
		respond.Error(w, http.StatusUnauthorized, "API token is invalid or revoked")
		return
	}
	p := path.Clean(r.URL.Path)
	msg := ""
	switch {
	case t.Scope == config.ScopeRead && !a.readAllowed(r, p):
		msg = "read token: this request needs a token with full access"
	case managed(p):
		msg = "API tokens cannot manage logins or tokens, use the web interface"
	}
	if msg != "" {
		a.log.Warn("API token request rejected", "token", t.Name, "scope", t.Scope, "method", r.Method, "path", p)
		respond.Error(w, http.StatusForbidden, msg)
		return
	}
	a.cfg.TouchToken(t.ID, time.Now().UTC().Truncate(time.Second))
	if t.Scope == config.ScopeRead {
		r = r.WithContext(context.WithValue(r.Context(), readKey{}, true))
	}
	next.ServeHTTP(w, withUser(r, "token:"+t.Name))
}

func ReadOnly(r *http.Request) bool {
	return r.Context().Value(readKey{}) != nil
}

func (a *Auth) lookup(secret string) (config.Token, bool) {
	want := []byte(tokenHash(secret))
	var found config.Token
	ok := false
	for _, t := range a.cfg.Tokens() {
		if subtle.ConstantTimeCompare([]byte(t.Hash), want) == 1 {
			found, ok = t, true
		}
	}
	return found, ok
}

func tokenHash(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}

func managed(p string) bool {
	return strings.HasPrefix(p, "/api/auth") || strings.HasPrefix(p, "/api/tokens")
}

func (a *Auth) readAllowed(r *http.Request, p string) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodHead || managed(p) {
		return false
	}
	rest, proxied := strings.CutPrefix(p, "/api/i/")
	if !proxied {
		return true
	}
	id, rest, _ := strings.Cut(rest, "/")
	in, ok := a.cfg.Instance(id)
	if !ok || !readPathChars.MatchString(rest) {
		return false
	}
	if in.Type == "sabnzbd" {
		q, err := url.ParseQuery(r.URL.RawQuery)
		return err == nil && rest == "api" && len(q["mode"]) == 1 && slices.Contains(sabReadModes, q.Get("mode")) && !q.Has("name")
	}
	if in.Type == "prowlarr" && indexerFeed.MatchString(rest) {
		return false
	}
	return slices.ContainsFunc(readPaths[in.Type], func(allowed string) bool {
		return rest == allowed || strings.HasPrefix(rest, allowed+"/")
	})
}
