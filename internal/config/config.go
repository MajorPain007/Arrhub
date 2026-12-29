package config

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"maps"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	FileName    = "arrhub.json"
	DefaultPort = 9797
)

const (
	ModeLocal = "local"
	ModeNone  = "none"
	ModeOIDC  = "oidc"
)

const (
	ScopeRead = "read"
	ScopeFull = "full"
)

var modes = []string{ModeLocal, ModeNone, ModeOIDC}

var Types = []string{"sonarr", "radarr", "sabnzbd", "prowlarr"}

var (
	ErrNotFound = errors.New("instance not found")
	ErrLocked   = errors.New("instance is defined by environment variables and can only be changed there")
	ErrExists   = errors.New("an instance with this ID already exists")
	ErrInvalid  = errors.New("invalid instance")

	ErrTokenNotFound = errors.New("API token not found")
	ErrInvalidOIDC   = errors.New("invalid OIDC settings")
	ErrOIDCLocked    = errors.New("OIDC is set by ARRHUB_OIDC_ISSUER, ARRHUB_OIDC_CLIENT_ID and ARRHUB_OIDC_CLIENT_SECRET; change the variables and restart arrhub")
)

var (
	idPattern   = regexp.MustCompile(`^[a-z0-9_-]{1,32}$`)
	hostPattern = regexp.MustCompile(`^[a-z0-9_-]+(\.[a-z0-9_-]+)*$`)
	logLevels   = map[string]slog.Level{"debug": slog.LevelDebug, "info": slog.LevelInfo, "warn": slog.LevelWarn, "error": slog.LevelError}
)

type Instance struct {
	ID      string `json:"id"`
	Type    string `json:"type"`
	Name    string `json:"name"`
	Short   string `json:"short,omitempty"`
	URL     string `json:"url"`
	APIKey  string `json:"apiKey"`
	FromEnv bool   `json:"-"`

	HideCalendar  bool `json:"hideCalendar,omitempty"`
	HideDashboard bool `json:"hideDashboard,omitempty"`
}

type Auth struct {
	Mode         string `json:"mode"`
	Username     string `json:"username"`
	PasswordHash string `json:"passwordHash"`
	TOTPSecret   string `json:"totpSecret,omitempty"`

	Passkeys []Passkey `json:"passkeys,omitempty"`
}

type Passkey struct {
	ID         string          `json:"id"`
	Name       string          `json:"name"`
	Created    time.Time       `json:"created"`
	Credential json.RawMessage `json:"credential"`
}

type OIDC struct {
	Issuer       string `json:"issuer"`
	ClientID     string `json:"clientId"`
	ClientSecret string `json:"clientSecret"`
}

func (o OIDC) Missing() string {
	var out []string
	for _, f := range []struct{ name, v string }{{"issuer", o.Issuer}, {"client ID", o.ClientID}, {"client secret", o.ClientSecret}} {
		if f.v == "" {
			out = append(out, f.name)
		}
	}
	return strings.Join(out, ", ")
}

func CheckIssuer(s string) error {
	u, err := url.Parse(s)
	if err != nil || u.Host == "" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.ForceQuery {
		return fmt.Errorf("%q must be a URL like https://id.example.com without user, query or fragment", s)
	}
	if u.Scheme == "https" {
		return nil
	}
	_, ipErr := netip.ParseAddr(u.Hostname())
	if u.Scheme == "http" && (ipErr == nil || u.Hostname() == "localhost") {
		return nil
	}
	return fmt.Errorf("%q must use https, http is only allowed for localhost and IP addresses", s)
}

type Token struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	Scope    string    `json:"scope"`
	Hash     string    `json:"hash"`
	Created  time.Time `json:"created"`
	LastUsed time.Time `json:"lastUsed,omitzero"`
}

type file struct {
	Instances []Instance `json:"instances"`
	Auth      Auth       `json:"auth,omitzero"`
	Tokens    []Token    `json:"tokens,omitempty"`
	Layout    Layout     `json:"layout,omitzero"`
	Language  string     `json:"language,omitempty"`
	OIDC      OIDC       `json:"oidc,omitzero"`
	ResetHash string     `json:"resetHash,omitempty"`
}

type Config struct {
	Port           int
	Dir            string
	LogLevel       slog.Level
	ResetPassword  string
	AuthMode       string
	TrustedProxies []netip.Prefix
	Hosts          []string
	PublicURL      string
	Notices        []string

	mu      sync.Mutex
	env     []Instance
	envOIDC *OIDC
	file    file
}

func Load(environ []string) (*Config, error) {
	env := make(map[string]string, len(environ))
	for _, kv := range environ {
		k, v, _ := strings.Cut(kv, "=")
		env[k] = v
	}
	c := &Config{Port: DefaultPort, Dir: "/config", LogLevel: slog.LevelInfo}
	if err := c.loadSettings(env); err != nil {
		return nil, err
	}
	var err error
	if c.env, err = envInstances(env); err != nil {
		return nil, err
	}
	if err := checkWritable(c.Dir); err != nil {
		return nil, err
	}
	if c.file, err = readFile(c.Dir); err != nil {
		return nil, err
	}
	for _, in := range c.file.Instances {
		if c.envIndex(in.ID) >= 0 {
			c.Notices = append(c.Notices, fmt.Sprintf("instance %q in %s is ignored because ARRHUB_%s_* defines the same ID", in.ID, FileName, strings.ToUpper(in.ID)))
		}
	}
	if c.ResetPassword != "" {
		if err := c.resetPassword(); err != nil {
			return nil, err
		}
	}
	if m := c.OIDC().Missing(); c.Auth().Mode == ModeOIDC && m != "" {
		c.Notices = append(c.Notices, "the login mode is oidc, but OIDC is not set up completely (missing: "+m+"); sign in at /#/login/local and complete Settings > Login, or set ARRHUB_OIDC_ISSUER, ARRHUB_OIDC_CLIENT_ID and ARRHUB_OIDC_CLIENT_SECRET")
	}
	return c, nil
}

func (c *Config) loadSettings(env map[string]string) error {
	if v, ok := env["ARRHUB_PORT"]; ok {
		p, err := strconv.Atoi(v)
		if err != nil || p < 1 || p > 65535 {
			return fmt.Errorf("ARRHUB_PORT=%q is not a valid port, use a number from 1 to 65535", v)
		}
		c.Port = p
	}
	if v, ok := env["ARRHUB_CONFIG_DIR"]; ok {
		c.Dir = v
	}
	if v, ok := env["ARRHUB_LOG_LEVEL"]; ok {
		l, ok := logLevels[strings.ToLower(v)]
		if !ok {
			return fmt.Errorf("ARRHUB_LOG_LEVEL=%q is not valid, allowed: debug, info, warn, error", v)
		}
		c.LogLevel = l
	}
	if v := env["ARRHUB_RESET_PASSWORD"]; v != "" {
		if on, err := strconv.ParseBool(v); err != nil || on {
			c.ResetPassword = v
		}
	}
	if v := env["ARRHUB_AUTH_MODE"]; v != "" {
		if !slices.Contains(modes, v) {
			return fmt.Errorf("ARRHUB_AUTH_MODE=%q is not valid, allowed: %s; remove it to choose the mode in the web interface", v, strings.Join(modes, ", "))
		}
		c.AuthMode = v
	}
	if v := strings.TrimSpace(env["ARRHUB_HOSTS"]); v != "" {
		for _, s := range strings.Split(v, ",") {
			h := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(s)), ".")
			if !hostPattern.MatchString(h) {
				return fmt.Errorf("ARRHUB_HOSTS entry %q is not a host name, use a comma-separated list of names without scheme and port, like arrhub.example.com,nas.local", strings.TrimSpace(s))
			}
			c.Hosts = append(c.Hosts, h)
		}
	}
	if v := env["ARRHUB_PUBLIC_URL"]; v != "" {
		u, err := url.Parse(v)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || strings.Trim(u.Path, "/") != "" || u.RawQuery != "" || u.Fragment != "" {
			return fmt.Errorf("ARRHUB_PUBLIC_URL=%q is not valid, use the address you open arrhub with, like https://arrhub.example.com, without path", v)
		}
		c.PublicURL = u.Scheme + "://" + strings.ToLower(u.Host)
		c.Hosts = append(c.Hosts, strings.ToLower(u.Hostname()))
	}
	if err := c.loadOIDC(env); err != nil {
		return err
	}
	if v := strings.TrimSpace(env["ARRHUB_TRUSTED_PROXIES"]); v != "" {
		for _, s := range strings.Split(v, ",") {
			s = strings.TrimSpace(s)
			p, err := parsePrefix(s)
			if err != nil {
				return fmt.Errorf("ARRHUB_TRUSTED_PROXIES entry %q is not an IP address or CIDR network, use a comma-separated list like 172.18.0.0/16,10.0.0.5", s)
			}
			c.TrustedProxies = append(c.TrustedProxies, p)
		}
	}
	return nil
}

func (c *Config) loadOIDC(env map[string]string) error {
	o := OIDC{Issuer: strings.TrimSuffix(env["ARRHUB_OIDC_ISSUER"], "/"), ClientID: env["ARRHUB_OIDC_CLIENT_ID"], ClientSecret: env["ARRHUB_OIDC_CLIENT_SECRET"]}
	if o == (OIDC{}) {
		return nil
	}
	for _, f := range []struct{ name, v string }{{"ARRHUB_OIDC_ISSUER", o.Issuer}, {"ARRHUB_OIDC_CLIENT_ID", o.ClientID}, {"ARRHUB_OIDC_CLIENT_SECRET", o.ClientSecret}} {
		if f.v == "" {
			return fmt.Errorf("%s is missing; set ARRHUB_OIDC_ISSUER, ARRHUB_OIDC_CLIENT_ID and ARRHUB_OIDC_CLIENT_SECRET together, or none of them to set OIDC in the web interface", f.name)
		}
	}
	if err := CheckIssuer(o.Issuer); err != nil {
		return fmt.Errorf("ARRHUB_OIDC_ISSUER %w", err)
	}
	c.envOIDC = &o
	return nil
}

func parsePrefix(s string) (netip.Prefix, error) {
	if a, err := netip.ParseAddr(s); err == nil && a.Zone() == "" {
		return netip.PrefixFrom(a, a.BitLen()), nil
	}
	return netip.ParsePrefix(s)
}

func envInstances(env map[string]string) ([]Instance, error) {
	var out []Instance
	seen := map[string]string{}
	for _, k := range slices.Sorted(maps.Keys(env)) {
		raw, ok := envID(k)
		if !ok {
			continue
		}
		prefix := "ARRHUB_" + raw + "_"
		if _, ok := env[prefix+"TYPE"]; !ok {
			return nil, fmt.Errorf("%s is set but %sTYPE is missing, allowed types: %s", k, prefix, strings.Join(Types, ", "))
		}
		if !strings.HasSuffix(k, "_TYPE") {
			continue
		}
		hideCalendar, err := envShown(env, prefix+"CALENDAR")
		if err != nil {
			return nil, err
		}
		hideDashboard, err := envShown(env, prefix+"DASHBOARD")
		if err != nil {
			return nil, err
		}
		in := Instance{
			HideCalendar:  hideCalendar,
			HideDashboard: hideDashboard,
			ID:            strings.ToLower(raw),
			Type:          env[prefix+"TYPE"],
			Name:          env[prefix+"NAME"],
			Short:         env[prefix+"SHORT"],
			URL:           env[prefix+"URL"],
			APIKey:        env[prefix+"APIKEY"],
			FromEnv:       true,
		}
		if other, ok := seen[in.ID]; ok {
			return nil, fmt.Errorf("ARRHUB_%s_TYPE and ARRHUB_%s_TYPE both define instance %q, remove one of them", other, raw, in.ID)
		}
		seen[in.ID] = raw
		if in.Name == "" {
			in.Name = in.ID
		}
		if err := in.validate(func(field string) string {
			if field == "ID" {
				field = "TYPE"
			}
			return prefix + field
		}); err != nil {
			return nil, err
		}
		out = append(out, in)
	}
	return out, nil
}

func envShown(env map[string]string, key string) (hidden bool, err error) {
	v := env[key]
	if v == "" {
		return false, nil
	}
	shown, err := strconv.ParseBool(v)
	if err != nil {
		return false, fmt.Errorf("%s=%q is not valid, allowed: true, false", key, v)
	}
	return !shown, nil
}

func envID(key string) (string, bool) {
	rest, ok := strings.CutPrefix(key, "ARRHUB_")
	if !ok || key == "ARRHUB_PUBLIC_URL" {
		return "", false
	}
	for _, suffix := range []string{"_TYPE", "_URL", "_APIKEY", "_NAME", "_SHORT", "_CALENDAR", "_DASHBOARD"} {
		if raw, ok := strings.CutSuffix(rest, suffix); ok {
			return raw, true
		}
	}
	return "", false
}

func (in Instance) validate(name func(field string) string) error {
	for _, check := range []struct {
		field string
		err   error
	}{
		{"ID", checkID(in.ID)},
		{"TYPE", checkType(in.Type)},
		{"URL", checkURL(in.URL)},
		{"APIKEY", checkAPIKey(in.APIKey)},
		{"SHORT", checkShort(in.Short)},
	} {
		if check.err != nil {
			return fmt.Errorf("%s: %w", name(check.field), check.err)
		}
	}
	return nil
}

func checkID(id string) error {
	if !idPattern.MatchString(id) {
		return fmt.Errorf("instance ID %q is invalid, use 1 to 32 characters from a-z, 0-9, _ and -", id)
	}
	return nil
}

func checkShort(s string) error {
	if utf8.RuneCountInString(s) > 3 || strings.ContainsFunc(s, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }) {
		return fmt.Errorf("short label %q is invalid, use up to 3 letters or digits, or leave it empty to derive it from the name", s)
	}
	return nil
}

func checkType(t string) error {
	if t == "seerr" {
		return errors.New("arrhub no longer supports Seerr, remove this instance")
	}
	if !slices.Contains(Types, t) {
		return fmt.Errorf("type %q is unknown, allowed: %s", t, strings.Join(Types, ", "))
	}
	return nil
}

func checkURL(s string) error {
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil {
		return errors.New("must be an http or https URL with a host and without user:password, e.g. http://sonarr:8989")
	}
	return nil
}

func sameHost(a, b string) bool {
	ua, _ := url.Parse(a)
	ub, _ := url.Parse(b)
	return ua.Scheme == ub.Scheme && strings.EqualFold(ua.Host, ub.Host)
}

func checkAPIKey(k string) error {
	if k == "" {
		return errors.New("API key is missing")
	}
	return nil
}

func checkWritable(dir string) error {
	f, err := os.CreateTemp(dir, ".arrhub-check-*")
	if err != nil {
		return fmt.Errorf("config directory %s is not writable (%v); make sure it exists and belongs to the user set with PUID/PGID", dir, err)
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Remove(f.Name())
}

func readFile(dir string) (file, error) {
	var f file
	path := filepath.Join(dir, FileName)
	b, err := fs.ReadFile(os.DirFS(dir), FileName)
	if errors.Is(err, fs.ErrNotExist) {
		return f, nil
	}
	if err != nil {
		return f, fmt.Errorf("cannot read %s: %w", path, err)
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return f, fmt.Errorf("%s is not valid JSON (%v); repair or delete the file", path, err)
	}
	if f.Auth.Mode != "" && !slices.Contains(modes, f.Auth.Mode) {
		return f, fmt.Errorf("%s: login mode %q is unknown, allowed: %s; repair or delete the file", path, f.Auth.Mode, strings.Join(modes, ", "))
	}
	for _, t := range f.Tokens {
		if t.Scope != ScopeRead && t.Scope != ScopeFull {
			return f, fmt.Errorf("%s: API token %q has unknown scope %q, allowed: %s, %s; repair or delete the file", path, t.ID, t.Scope, ScopeRead, ScopeFull)
		}
	}
	seen := map[string]bool{}
	for _, in := range f.Instances {
		if err := in.validate(strings.ToLower); err != nil {
			return f, fmt.Errorf("%s: instance %q: %v; repair or delete the file", path, in.ID, err)
		}
		if seen[in.ID] {
			return f, fmt.Errorf("%s: instance %q is listed twice; repair or delete the file", path, in.ID)
		}
		seen[in.ID] = true
	}
	return f, nil
}

func (c *Config) resetPassword() error {
	sum := sha256.Sum256([]byte(c.ResetPassword))
	h := hex.EncodeToString(sum[:])
	if c.file.ResetHash == h {
		c.Notices = append(c.Notices, "ARRHUB_RESET_PASSWORD is still set, but its value was already used for a reset, so the password was kept; remove the variable, or change its value to reset the password again")
		return nil
	}
	f := c.file
	f.Auth, f.ResetHash = Auth{}, h
	if err := c.save(f); err != nil {
		return err
	}
	c.Notices = append(c.Notices, "login and two-factor settings deleted because ARRHUB_RESET_PASSWORD has a new value; set it up again in the web interface within 30 minutes after this start, then remove the variable (the same value does not reset again)")
	return nil
}

func (c *Config) Auth() Auth {
	c.mu.Lock()
	defer c.mu.Unlock()
	a := c.file.Auth
	if c.AuthMode != "" {
		a.Mode = c.AuthMode
	}
	if a.Mode == "" {
		a.Mode = ModeLocal
	}
	return a
}

func (c *Config) SetAuth(a Auth) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	f := c.file
	f.Auth = a
	if c.AuthMode != "" && c.file.Auth.Mode != ModeNone {
		f.Auth.Mode = c.file.Auth.Mode
	}
	return c.save(f)
}

func (c *Config) OIDC() OIDC {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.envOIDC != nil {
		return *c.envOIDC
	}
	return c.file.OIDC
}

func (c *Config) OIDCLocked() bool {
	return c.envOIDC != nil
}

func (c *Config) SetOIDC(o OIDC) error {
	if c.envOIDC != nil {
		return ErrOIDCLocked
	}
	o.Issuer = strings.TrimSuffix(o.Issuer, "/")
	if err := CheckIssuer(o.Issuer); err != nil {
		return fmt.Errorf("%w: issuer %w", ErrInvalidOIDC, err)
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if o.ClientSecret == "" {
		if c.file.OIDC.ClientSecret != "" && o.Issuer != c.file.OIDC.Issuer {
			return fmt.Errorf("%w: enter the client secret again, it is only kept while the issuer stays the same", ErrInvalidOIDC)
		}
		o.ClientSecret = c.file.OIDC.ClientSecret
	}
	if o == c.file.OIDC {
		return nil
	}
	f := c.file
	f.OIDC = o
	return c.save(f)
}

func (c *Config) Path() string {
	return filepath.Join(c.Dir, FileName)
}

func (c *Config) Instances() []Instance {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := slices.Clone(c.env)
	for _, in := range c.file.Instances {
		if c.envIndex(in.ID) < 0 {
			out = append(out, in)
		}
	}
	slices.SortFunc(out, func(a, b Instance) int { return cmp.Compare(a.ID, b.ID) })
	return out
}

func (c *Config) Instance(id string) (Instance, bool) {
	for _, in := range c.Instances() {
		if in.ID == id {
			return in, true
		}
	}
	return Instance{}, false
}

func (c *Config) Tokens() []Token {
	c.mu.Lock()
	defer c.mu.Unlock()
	return slices.Clone(c.file.Tokens)
}

func (c *Config) AddToken(t Token) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	f := c.file
	f.Tokens = append(slices.Clone(f.Tokens), t)
	return c.save(f)
}

func (c *Config) DeleteToken(id string) (Token, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	i := slices.IndexFunc(c.file.Tokens, func(t Token) bool { return t.ID == id })
	if i < 0 {
		return Token{}, fmt.Errorf("%q: %w", id, ErrTokenNotFound)
	}
	t := c.file.Tokens[i]
	f := c.file
	f.Tokens = slices.Delete(slices.Clone(f.Tokens), i, i+1)
	return t, c.save(f)
}

func (c *Config) TouchToken(id string, at time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if i := slices.IndexFunc(c.file.Tokens, func(t Token) bool { return t.ID == id }); i >= 0 {
		c.file.Tokens[i].LastUsed = at
	}
}

func (c *Config) Add(in Instance) error {
	in.ID = strings.ToLower(in.ID)
	in.FromEnv = false
	if in.Name == "" {
		in.Name = in.ID
	}
	if err := in.validate(strings.ToLower); err != nil {
		return fmt.Errorf("%w: %w", ErrInvalid, err)
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.envIndex(in.ID) >= 0 || c.fileIndex(in.ID) >= 0 {
		return fmt.Errorf("%q: %w", in.ID, ErrExists)
	}
	f := c.file
	f.Instances = append(slices.Clone(f.Instances), in)
	return c.save(f)
}

func (c *Config) Update(in Instance) error {
	in.ID = strings.ToLower(in.ID)
	in.FromEnv = false
	c.mu.Lock()
	defer c.mu.Unlock()
	i, err := c.storedIndex(in.ID)
	if err != nil {
		return err
	}
	if in.APIKey == "" {
		if checkURL(in.URL) == nil && !sameHost(c.file.Instances[i].URL, in.URL) {
			return fmt.Errorf("%w: apikey: enter the API key again, it is only kept while scheme, host and port of the URL stay the same", ErrInvalid)
		}
		in.APIKey = c.file.Instances[i].APIKey
	}
	if in.Name == "" {
		in.Name = in.ID
	}
	if err := in.validate(strings.ToLower); err != nil {
		return fmt.Errorf("%w: %w", ErrInvalid, err)
	}
	if c.file.Instances[i] == in {
		return nil
	}
	f := c.file
	f.Instances = slices.Clone(f.Instances)
	f.Instances[i] = in
	return c.save(f)
}

func (c *Config) Delete(id string) error {
	id = strings.ToLower(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	i, err := c.storedIndex(id)
	if err != nil {
		return err
	}
	f := c.file
	f.Instances = slices.Delete(slices.Clone(f.Instances), i, i+1)
	return c.save(f)
}

func (c *Config) storedIndex(id string) (int, error) {
	if c.envIndex(id) >= 0 {
		return -1, fmt.Errorf("%q: %w", id, ErrLocked)
	}
	i := c.fileIndex(id)
	if i < 0 {
		return -1, fmt.Errorf("%q: %w", id, ErrNotFound)
	}
	return i, nil
}

func (c *Config) envIndex(id string) int {
	return slices.IndexFunc(c.env, func(in Instance) bool { return in.ID == id })
}

func (c *Config) fileIndex(id string) int {
	return slices.IndexFunc(c.file.Instances, func(in Instance) bool { return in.ID == id })
}

func (c *Config) save(f file) error {
	b, err := json.MarshalIndent(f, "", "  ")
	if err == nil {
		err = WriteAtomic(c.Path(), b)
	}
	if err != nil {
		return fmt.Errorf("cannot write %s: %w", c.Path(), err)
	}
	c.file = f
	return nil
}

func WriteAtomic(path string, b []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".tmp-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(tmp.Name()) }()
	_, err = tmp.Write(b)
	if err == nil {
		err = tmp.Sync()
	}
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}
