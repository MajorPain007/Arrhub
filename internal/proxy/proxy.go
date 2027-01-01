package proxy

import (
	"bytes"
	"cmp"
	"compress/gzip"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"log/slog"
	"mime"
	"mime/multipart"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	prefix         = "/api/i/"
	maxBody        = 10 << 20
	connectTimeout = 5 * time.Second
	answerTimeout  = 120 * time.Second
	searchTimeout  = 15 * time.Minute
	guidLife       = 30 * time.Minute
	maxGuids       = 10000
	maxList        = 64 << 20
)

type Proxy struct {
	cfg       *config.Config
	log       *slog.Logger
	dialer    *net.Dialer
	transport *http.Transport
	patient   *http.Transport
	mu        sync.Mutex
	guids     map[string]guid
	lists     map[string]list
	listGen   uint64
	writes    uint64
}

type list struct {
	url, path, ctype string
	body             []byte
	gen              uint64
	refreshing       bool
}

type guid struct {
	original string
	at       time.Time
}

func New(cfg *config.Config, log *slog.Logger) *Proxy {
	d := &net.Dialer{Timeout: connectTimeout, KeepAlive: 30 * time.Second}
	t := http.DefaultTransport.(*http.Transport).Clone()
	t.Proxy = nil
	t.DialContext = d.DialContext
	t.TLSHandshakeTimeout = connectTimeout
	t.ResponseHeaderTimeout = answerTimeout
	slow := t.Clone()
	slow.ResponseHeaderTimeout = searchTimeout
	return &Proxy{cfg: cfg, log: log, dialer: d, transport: t, patient: slow, guids: map[string]guid{}, lists: map[string]list{}}
}

func (p *Proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	id, rest, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, prefix), "/")
	rec := &recorder{ResponseWriter: w, status: http.StatusOK}
	p.serve(rec, r, id, rest)
	if r.Method != http.MethodGet && r.Method != http.MethodHead && rec.status < 400 {
		p.mu.Lock()
		delete(p.lists, id)
		p.writes++
		p.mu.Unlock()
	}
	write := r.Method != http.MethodGet && r.Method != http.MethodHead
	if in, ok := p.cfg.Instance(id); ok && in.Type == "sabnzbd" && !write {
		write = !sabReads(rest, r.URL.RawQuery)
	}
	level := slog.LevelDebug
	switch {
	case r.Context().Err() != nil && !write:
	case rec.status >= 400:
		level = slog.LevelWarn
	case write:
		level = slog.LevelInfo
	}
	attrs := []any{"method", r.Method, "instance", id, "path", "/" + rest, "status", rec.status, "duration", time.Since(start).Round(time.Millisecond)}
	if write {
		attrs = append(attrs, "user", auth.User(r))
	}
	p.log.Log(r.Context(), level, "proxy", attrs...)
}

func (p *Proxy) serve(w http.ResponseWriter, r *http.Request, id, rest string) {
	in, ok := p.cfg.Instance(id)
	if !ok {
		respond.Error(w, http.StatusNotFound, "instance "+id+" not found")
		return
	}
	if escapes(rest) {
		respond.Error(w, http.StatusBadRequest, "path leaves the instance base URL")
		return
	}
	if r.ContentLength > maxBody {
		respond.Coded(w, http.StatusRequestEntityTooLarge, "body_too_large", bodyTooLarge, nil)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	writes := in.Type != "sabnzbd" && (strings.EqualFold(r.Method, http.MethodPost) || strings.EqualFold(r.Method, http.MethodPut))
	edits := in.Type != "sabnzbd" && !strings.EqualFold(r.Method, http.MethodGet) && !strings.EqualFold(r.Method, http.MethodHead)
	backup := backupName(in.Type, r.Method, rest)
	image := strings.TrimPrefix(cleanPath(rest), "/")
	cover := (r.Method == http.MethodGet || r.Method == http.MethodHead) && auth.ImagePath(in.Type, image)
	own := backup == "" && carriesKey(in.Type, rest)
	host := in.Type != "sabnzbd" && hostConfig.MatchString(lower(rest))
	rss := in.Type == "sabnzbd" && sabRSSPath.MatchString(lower(rest))
	grab := (in.Type == "sonarr" || in.Type == "radarr") && grabPath.MatchString(lower(rest)) || in.Type == "prowlarr" && searchPath.MatchString(lower(rest)) || rss
	var form url.Values
	status, msg := 0, ""
	switch {
	case in.Type == "sabnzbd" && !sabRoutes[lower(rest)]:
		status, msg = http.StatusForbidden, sabRoute
	case in.Type == "sabnzbd":
		form, status, msg = sabForm(r)
		if status == 0 {
			status, msg = p.sabCheck(r, in, form, lower(rest) == "/config/special/save")
		}
		if status == 0 && rss && path.Base(lower(rest)) == "download" {
			status, msg = p.restoreLink(r, in.ID, form)
		}
	case writes && host:
		status, msg = p.guardHost(r, in, rest)
	case writes && command.MatchString(lower(rest)):
		status, msg = checkCommand(r)
	case writes && grab:
		status, msg = p.restoreGUID(r, in.ID)
	}
	if status != 0 {
		respond.Coded(w, status, codes[msg], msg, nil)
		return
	}
	transport := p.transport
	if isSearch(in.Type, r.Method, rest) {
		transport = p.transport.Clone()
		transport.ResponseHeaderTimeout = searchTimeout
		defer transport.CloseIdleConnections()
	}
	urls := auth.ReadOnly(r) || carriesURLs(in.Type, rest) || sabListing(form) || rss
	buffered := own || urls
	cached := !urls && r.Method == http.MethodGet && r.URL.RawQuery == "" && r.Header.Get("Range") == "" && rest != "" && rest == listPath(in.Type)
	if cached && p.serveList(w, r, in) {
		return
	}
	seen := p.Writes()
	rp := &httputil.ReverseProxy{
		Transport: transport,
		ErrorLog:  slog.NewLogLogger(p.log.Handler(), slog.LevelWarn),
		Rewrite: func(pr *httputil.ProxyRequest) {
			aim(pr.Out, in, rest)
			if edits || buffered || cached {
				pr.Out.Header.Del("Accept-Encoding")
			}
			if cached && acceptsGzip(r) {
				pr.Out.Header.Set("Accept-Encoding", "gzip")
			}
			if buffered {
				pr.Out.Header.Del("Range")
				pr.Out.Header.Del("If-Range")
			}
		},
		ModifyResponse: func(resp *http.Response) error {
			resp.Header.Del("Set-Cookie")
			for k := range resp.Header {
				if strings.HasPrefix(k, "Access-Control-") {
					delete(resp.Header, k)
				}
			}
			if backup != "" && resp.StatusCode == http.StatusOK {
				resp.Header.Set("Content-Disposition", `attachment; filename="`+backup+`"`)
			}
			if cached {
				p.keepAnswer(in, resp, seen)
			}
			if cover {
				keepCover(r, image, resp)
			}
			params := edits && resp.StatusCode >= 400 || writes && testsProvider(rest)
			if (params || buffered) && !media(resp.Header.Get("Content-Type")) {
				return p.hideSecrets(resp, params, host, urls, grab, in.ID)
			}
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
				respond.Coded(w, http.StatusRequestEntityTooLarge, "body_too_large", bodyTooLarge, nil)
				return
			}
			if errors.Is(err, errTooLarge) {
				p.log.Warn("answer too large to hide secrets", "instance", id, "path", "/"+rest)
				respond.Error(w, http.StatusBadGateway, err.Error())
				return
			}
			level := slog.LevelWarn
			if errors.Is(err, context.Canceled) {
				level = slog.LevelDebug
			}
			p.log.Log(r.Context(), level, "instance unreachable", "instance", id, "error", err)
			reason := Explain(err)
			respond.JSON(w, http.StatusBadGateway, map[string]any{"error": id + " unreachable: " + reason, "detail": err.Error(), "code": "unreachable", "args": map[string]string{"instance": id, "reason": reason}})
		},
	}
	rp.ServeHTTP(w, r)
}

var (
	secretParam = regexp.MustCompile(`(?i)((?:api_?key|apitoken|auth_?key|rss_?key|passkey|key|token|password|pass|secret|cookie|sid|auth)=)[^&\s"'\\\]]+`)
	userinfo    = regexp.MustCompile(`://[^/\s"]*@`)
	keyValue    = regexp.MustCompile(`(?i)((?:api|nzb)_?key\W{1,5})[0-9a-f]{16,}`)
	keyTag      = regexp.MustCompile(`(?i)<[^<>]*(?:(?:api|nzb)_?key|qrcode)[^<>]*>`)
	hexRun      = regexp.MustCompile(`[0-9A-Fa-f]{16,}`)
	hostConfig  = regexp.MustCompile(`(^|/)config/host(/|$)`)
	hostSecret  = regexp.MustCompile(`(?i)("(?:password|proxypassword|sslcertpassword|oidcclientsecret)"\s*:\s*)"(?:[^"\\]|\\.)+"`)
	command     = regexp.MustCompile(`(^|/)command$`)
	urlSecret   = regexp.MustCompile(`(?i)([?&;]|\\u0026)([a-z0-9_]*(?:key|pass|token|secret|auth)[a-z0-9_]*|r)=[^&;\s"'\\<>]+`)
	keyInPath   = regexp.MustCompile(`(/api/)[0-9A-Za-z]{16,}([/?#&;"'\s<>\\]|$)`)
	webPath     = regexp.MustCompile(`(?i)\b(?:https?|udp)://[^/\s"'<>\\]+/[^?#\s"'<>\\]*`)
	pathSecret  = regexp.MustCompile(`^(?:[0-9A-Fa-f]{16,}|[0-9A-Za-z]{32,})$`)
	magnetLink  = regexp.MustCompile(`(?i)magnet:\?[^\s"'<>]+`)
	tracker     = regexp.MustCompile(`(?i)([?&;]|\\u0026)(tr(?:\.[0-9]+)?)=[^&;\s"'\\<>]+`)
	urlPath     = regexp.MustCompile(`^/api/v[0-9]+/(history|release)(/|$)`)
	searchPath  = regexp.MustCompile(`^/api/v[0-9]+/search$`)
	grabPath    = regexp.MustCompile(`^/api/v[0-9]+/release$`)
	guidField   = regexp.MustCompile(`(?i)"guid"\s*:\s*("(?:[^"\\]|\\.)*")`)
	sabItemLink = regexp.MustCompile(`(?i)\bname\s*=\s*["']url["'][^<>]*?\bvalue\s*=\s*"([^"]*)"`)
	sabRSSPath  = regexp.MustCompile(`^/config/rss(/|$)`)
	backupFile  = regexp.MustCompile(`^/(?i:backup)/(?i:manual|scheduled|update)/([A-Za-z0-9._-]+)$`)
	bearerToken = regexp.MustCompile(`(?i)(\bbearer\s+|\bah_)[A-Za-z0-9._~+/=-]{8,}`)
)

var (
	lockedHost = map[string]bool{
		"bindaddress": true, "port": true, "sslport": true, "enablessl": true, "sslcertpath": true, "sslkeypath": true,
		"sslcertpassword": true, "authenticationmethod": true, "authenticationrequired": true, "username": true,
		"password": true, "passwordconfirmation": true, "apikey": true, "urlbase": true, "trustednetworks": true,
		"allowedhosts": true, "updatescriptpath": true, "trustcgnatipaddresses": true,
	}
	secretHost = map[string]bool{"apikey": true, "password": true, "sslcertpassword": true, "oidcclientsecret": true}
	sabRoutes  = map[string]bool{
		"/api": true, "/config": true, "/config/server/clear_server": true, "/config/rss": true, "/config/rss/test_rss_feed": true,
		"/config/rss/download_rss_feed": true, "/config/rss/clean_rss_jobs": true, "/config/rss/download": true,
		"/config/rss/add_rss_feed": true, "/config/rss/del_rss_feed": true, "/config/special": true, "/config/special/save": true,
	}
)

var errTooLarge = errors.New("cannot be checked for secrets, ask for less (paging, filters)")

const commandChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -_"

const sabRoute = "arrhub passes on only the SABnzbd API and the few SABnzbd pages it uses itself: open this page in SABnzbd itself"

const (
	confirmHeader = "X-Arrhub-Confirm"
	riskyRefused  = " can lock arrhub out of the app: change it in the app itself, or send the header " + confirmHeader + ": risky"
)

const keyChange = "the API key cannot be changed through arrhub: change it in the app itself, then enter the new key in the arrhub settings"

const (
	rssLinkGone  = "arrhub no longer knows the link of this RSS result (it keeps links for 30 minutes): read the feed again"
	bodyTooLarge = "request body is larger than 10 MB"
)

var codes = map[string]string{keyChange: "key_change", sabRoute: "sab_route", sabMailRetype: "sab_mail_retype", sabServerRetype: "sab_server_retype", rssLinkGone: "rss_link_gone", bodyTooLarge: "body_too_large"}

func keepCover(r *http.Request, image string, resp *http.Response) {
	if resp.StatusCode != http.StatusOK {
		resp.Header.Del("Cache-Control")
		return
	}
	q := r.URL.Query()
	if q.Get("lastWrite") != "" || q.Get("h") != "" || strings.HasPrefix(image, "MediaCoverProxy/") {
		resp.Header.Set("Cache-Control", "private, max-age=31536000, immutable")
	} else {
		resp.Header.Set("Cache-Control", "private, max-age=3600")
	}
	since, err := http.ParseTime(r.Header.Get("If-Modified-Since"))
	modified, merr := http.ParseTime(resp.Header.Get("Last-Modified"))
	if err == nil && merr == nil && !modified.After(since) && r.Header.Get("If-None-Match") == "" {
		_ = resp.Body.Close()
		resp.Body = http.NoBody
		resp.StatusCode, resp.Status, resp.ContentLength = http.StatusNotModified, "", 0
		resp.Header.Del("Content-Length")
	}
}

func carriesKey(typ, rest string) bool {
	if typ == "sabnzbd" || typ == "prowlarr" {
		return true
	}
	p := lower(rest)
	return hostConfig.MatchString(p) || path.Base(p) == "initialize.json"
}

func carriesURLs(typ, rest string) bool {
	p := lower(rest)
	return (typ == "sonarr" || typ == "radarr" || typ == "prowlarr") && urlPath.MatchString(p) || typ == "prowlarr" && searchPath.MatchString(p)
}

func media(ctype string) bool {
	t, _, _ := mime.ParseMediaType(ctype)
	return strings.HasPrefix(t, "image/") || strings.HasPrefix(t, "audio/") || strings.HasPrefix(t, "video/")
}

func sabListing(form url.Values) bool {
	return slices.ContainsFunc(form["mode"], func(m string) bool {
		return strings.EqualFold(m, "history") || strings.EqualFold(m, "queue")
	})
}

func backupName(typ, method, rest string) string {
	if typ == "sabnzbd" || !strings.EqualFold(method, http.MethodGet) && !strings.EqualFold(method, http.MethodHead) {
		return ""
	}
	m := backupFile.FindStringSubmatch(path.Clean("/" + rest))
	if m == nil {
		return ""
	}
	return m[1]
}

func lower(rest string) string {
	return strings.ToLower(path.Clean("/" + rest))
}

func readBody(r *http.Request) ([]byte, int, string) {
	body, err := io.ReadAll(r.Body)
	if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
		return nil, http.StatusRequestEntityTooLarge, bodyTooLarge
	}
	if err != nil {
		return nil, http.StatusBadRequest, "request body cannot be read: " + err.Error()
	}
	r.Body = io.NopCloser(bytes.NewReader(body))
	return body, 0, ""
}

func object(r *http.Request, what string) (map[string]json.RawMessage, int, string) {
	body, status, msg := readBody(r)
	if status != 0 {
		return nil, status, msg
	}
	fields, ok := oneObject(body)
	if !ok {
		return nil, http.StatusBadRequest, what + " needs one JSON object"
	}
	return fields, 0, ""
}

func oneObject(body []byte) (map[string]json.RawMessage, bool) {
	var fields map[string]json.RawMessage
	dec := json.NewDecoder(bytes.NewReader(body))
	if dec.Decode(&fields) != nil || fields == nil || dec.More() {
		return nil, false
	}
	return fields, true
}

func confirmed(r *http.Request) bool {
	return r.Header.Get(confirmHeader) == "risky"
}

func hostLocked(key string) bool {
	k := strings.ToLower(key)
	return lockedHost[k] || strings.HasPrefix(k, "oidc")
}

func (p *Proxy) guardHost(r *http.Request, in config.Instance, rest string) (int, string) {
	sent, status, msg := object(r, "config/host")
	if status != 0 {
		return status, msg
	}
	current, problem := p.currentHost(r.Context(), in, rest)
	if problem != "" {
		p.log.Warn("host config not saved", "instance", in.ID, "reason", problem)
		return http.StatusBadGateway, "the current host config of " + in.ID + " cannot be read, so nothing was saved: " + problem
	}
	names := map[string]string{}
	for k := range current {
		names[strings.ToLower(k)] = k
	}
	out := map[string]json.RawMessage{}
	changed := map[string]bool{}
	var refused []string
	for k, v := range sent {
		lk := strings.ToLower(k)
		ck, known := names[lk]
		switch {
		case hostLocked(k):
			switch {
			case keepsHostValue(lk, v, current[ck], known):
			case known && lk != "apikey" && confirmed(r):
				out[ck], changed[lk] = v, true
			default:
				refused = append(refused, cmp.Or(ck, k))
			}
		case lk == "proxypassword" && known && placeholder(v):
			out[k] = current[ck]
		default:
			out[k] = v
		}
	}
	if len(refused) > 0 {
		slices.Sort(refused)
		return http.StatusForbidden, strings.Join(slices.Compact(refused), ", ") + riskyRefused
	}
	for k, v := range current {
		if hostLocked(k) && !changed[strings.ToLower(k)] {
			out[k] = v
		}
	}
	setBody(r, out)
	return 0, ""
}

func setBody(r *http.Request, fields map[string]json.RawMessage) {
	body, _ := json.Marshal(fields)
	r.Body = io.NopCloser(bytes.NewReader(body))
	r.ContentLength = int64(len(body))
	r.Header.Set("Content-Length", strconv.Itoa(len(body)))
}

func (p *Proxy) restoreGUID(r *http.Request, id string) (int, string) {
	fields, status, msg := object(r, "release")
	if status != 0 {
		return status, msg
	}
	for k, v := range fields {
		var shown string
		if !strings.EqualFold(k, "guid") || json.Unmarshal(v, &shown) != nil {
			continue
		}
		if original, ok := p.original(id, shown); ok {
			fields[k], _ = json.Marshal(original)
			setBody(r, fields)
		}
	}
	return 0, ""
}

func (p *Proxy) restoreLink(r *http.Request, id string, form url.Values) (int, string) {
	restored := false
	for k, values := range form {
		if !strings.EqualFold(k, "url") {
			continue
		}
		for i, v := range values {
			if !strings.Contains(v, sabPlaceholder) {
				continue
			}
			original, ok := p.original(id, v)
			if !ok {
				return http.StatusBadRequest, rssLinkGone
			}
			values[i] = original
			restored = true
		}
	}
	if restored {
		sendForm(r, form)
	}
	return 0, ""
}

func (p *Proxy) original(id, shown string) (string, bool) {
	p.mu.Lock()
	g, ok := p.guids[id+"\n"+shown]
	p.mu.Unlock()
	return g.original, ok && time.Since(g.at) < guidLife
}

func (p *Proxy) remember(id string, body []byte) {
	now := time.Now()
	p.mu.Lock()
	defer p.mu.Unlock()
	for k, g := range p.guids {
		if now.Sub(g.at) >= guidLife {
			delete(p.guids, k)
		}
	}
	keep := func(original, shown string) {
		if len(p.guids) < maxGuids && shown != original {
			p.guids[id+"\n"+shown] = guid{original, now}
		}
	}
	for _, m := range guidField.FindAllSubmatch(body, -1) {
		var original, shown string
		if json.Unmarshal(m[1], &original) == nil && json.Unmarshal(p.Scrub(m[1]), &shown) == nil {
			keep(original, shown)
		}
	}
	for _, m := range sabItemLink.FindAllSubmatch(body, -1) {
		keep(html.UnescapeString(string(m[1])), html.UnescapeString(string(p.Scrub(m[1]))))
	}
}

func (p *Proxy) currentHost(ctx context.Context, in config.Instance, rest string) (map[string]json.RawMessage, string) {
	l := lower(rest)
	at := hostConfig.FindStringIndex(l)
	resp, err := p.Get(ctx, in, strings.TrimSuffix(l[:at[1]], "/"), "")
	if err != nil {
		return nil, Explain(err)
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody))
	if err != nil {
		return nil, Explain(err)
	}
	if resp.StatusCode/100 != 2 {
		return nil, "the app answered " + resp.Status
	}
	current, ok := oneObject(body)
	if !ok {
		return nil, "the app did not answer with one JSON object"
	}
	return current, ""
}

func keepsHostValue(key string, sent, current json.RawMessage, known bool) bool {
	if secretHost[key] {
		var s, c string
		return json.Unmarshal(sent, &s) == nil && (s == "(hidden)" || s == "********" || s == "" && known && json.Unmarshal(current, &c) == nil && c == "")
	}
	var a, b any
	return known && json.Unmarshal(sent, &a) == nil && json.Unmarshal(current, &b) == nil && reflect.DeepEqual(a, b)
}

func placeholder(v json.RawMessage) bool {
	var s string
	return json.Unmarshal(v, &s) == nil && (s == "(hidden)" || s == "********")
}

func checkCommand(r *http.Request) (int, string) {
	if _, status, msg := object(r, "command"); status != 0 {
		return status, msg
	}
	body, _, _ := readBody(r)
	dec := json.NewDecoder(bytes.NewReader(body))
	_, _ = dec.Token()
	for dec.More() {
		key, _ := dec.Token()
		var v json.RawMessage
		_ = dec.Decode(&v)
		k, _ := key.(string)
		if strings.EqualFold(k, "body") {
			return http.StatusBadRequest, "commands with a field body are not passed on: Sonarr and Prowlarr crash on them"
		}
		if !strings.EqualFold(k, "name") {
			continue
		}
		var name string
		if v[0] != '"' || json.Unmarshal(v, &name) != nil || strings.Trim(name, commandChars) != "" {
			return http.StatusBadRequest, "command names may only contain the letters A-Z, digits, spaces, - and _"
		}
		if strings.Contains(letters(name), "resetapikey") {
			return http.StatusForbidden, keyChange
		}
	}
	return 0, ""
}

func letters(s string) string {
	return strings.Map(func(c rune) rune {
		if c >= 'a' && c <= 'z' {
			return c
		}
		return -1
	}, strings.ToLower(s))
}

func sabForm(r *http.Request) (url.Values, int, string) {
	body, status, msg := readBody(r)
	if status != 0 {
		return nil, status, msg
	}
	form := r.Clone(r.Context())
	form.Method = http.MethodPost
	form.URL.RawQuery = strings.ReplaceAll(r.URL.RawQuery, ";", "&")
	types := r.Header.Values("Content-Type")
	if len(types) > 1 {
		return nil, http.StatusBadRequest, "request has more than one Content-Type"
	}
	raw := strings.TrimSpace(strings.Join(types, ""))
	if ct, params, err := mime.ParseMediaType(raw); err == nil && !plainCharset(params["charset"]) {
		return nil, http.StatusBadRequest, "request charset " + ct + " cannot be read safely, use UTF-8"
	}
	if strings.HasPrefix(strings.ToLower(raw), "multipart") {
		ct, params, err := mime.ParseMediaType(raw)
		if err != nil || !strings.HasPrefix(ct, "multipart/") || params["boundary"] == "" {
			return nil, http.StatusBadRequest, "multipart request needs a content type like multipart/form-data; boundary=…"
		}
		if !plainParts(body, params["boundary"]) {
			return nil, http.StatusBadRequest, "every part of a multipart request must be a plain form-data field or file"
		}
		form.Header.Set("Content-Type", mime.FormatMediaType("multipart/form-data", params))
	} else {
		body = bytes.ReplaceAll(body, []byte(";"), []byte("&"))
	}
	form.Body = io.NopCloser(bytes.NewReader(body))
	if err := form.ParseMultipartForm(maxBody); err != nil && !errors.Is(err, http.ErrNotMultipart) {
		return nil, http.StatusBadRequest, "request body cannot be read as a form"
	}
	if form.MultipartForm != nil {
		modes := formValues(form.Form, "mode")
		addfile := len(modes) > 0 && !slices.ContainsFunc(modes, func(m string) bool { return !strings.EqualFold(strings.TrimSpace(m), "addfile") })
		for k := range form.MultipartForm.File {
			if !addfile || k != "name" && k != "nzbfile" {
				return nil, http.StatusBadRequest, "SABnzbd takes a file only as the NZB of mode=addfile, in the field name or nzbfile"
			}
		}
	}
	for k, values := range form.Form {
		for _, v := range values {
			v = strings.ToLower(strings.TrimSpace(v))
			if strings.EqualFold(k, "name") && (v == "set_apikey" || v == "set_nzbkey") {
				return nil, http.StatusForbidden, keyChange
			}
		}
	}
	return form.Form, 0, ""
}

func plainCharset(c string) bool {
	switch strings.ToLower(c) {
	case "", "utf-8", "utf8", "us-ascii", "ascii":
		return true
	}
	return false
}

func plainParts(body []byte, boundary string) bool {
	mr := multipart.NewReader(bytes.NewReader(body), boundary)
	for {
		part, err := mr.NextRawPart()
		if err != nil {
			return errors.Is(err, io.EOF)
		}
		for _, values := range part.Header {
			if len(values) > 1 {
				return false
			}
		}
		if disp, _, err := mime.ParseMediaType(part.Header.Get("Content-Disposition")); err != nil || disp != "form-data" {
			return false
		}
		if ct := part.Header.Get("Content-Type"); ct != "" {
			if _, params, err := mime.ParseMediaType(ct); err != nil || !plainCharset(params["charset"]) {
				return false
			}
		}
		if _, err := io.Copy(io.Discard, part); err != nil {
			return false
		}
	}
}

func testsProvider(rest string) bool {
	parts := strings.Split(strings.ToLower(strings.Trim(path.Clean("/"+rest), "/")), "/")
	n := len(parts)
	last := parts[n-1]
	return n >= 4 && parts[0] == "api" && (last == "test" || last == "testall" || parts[n-2] == "action")
}

func (p *Proxy) hideSecrets(resp *http.Response, params, host, urls, grab bool, id string) error {
	in, _ := p.cfg.Instance(id)
	hide := func(b []byte) []byte {
		if params {
			b = secretParam.ReplaceAll(b, []byte("${1}(hidden)"))
			b = userinfo.ReplaceAll(b, []byte("://(hidden)@"))
		}
		if host {
			b = hostSecret.ReplaceAll(b, []byte(`${1}"(hidden)"`))
		}
		if urls {
			b = hideURLs(b)
		}
		if in.Type == "sabnzbd" {
			b = hideSab(b)
		}
		return p.hideKeys(b)
	}
	if loc := resp.Header.Get("Location"); loc != "" {
		resp.Header.Set("Location", string(hide([]byte(loc))))
	}
	if resp.Request.Method == http.MethodHead {
		return nil
	}
	limit := maxBody
	if grab {
		limit = maxList
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, int64(limit)+1))
	if cerr := resp.Body.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	if len(body) > limit {
		return fmt.Errorf("the answer of the app is larger than %d MB and %w", limit>>20, errTooLarge)
	}
	if grab {
		p.remember(id, body)
	}
	body = hide(body)
	resp.Body = io.NopCloser(bytes.NewReader(body))
	resp.ContentLength = int64(len(body))
	resp.Header.Set("Content-Length", strconv.Itoa(len(body)))
	return nil
}

func hideURLs(b []byte) []byte {
	b = urlSecret.ReplaceAll(b, []byte("${1}${2}=(hidden)"))
	b = keyInPath.ReplaceAll(b, []byte("${1}(hidden)${2}"))
	b = webPath.ReplaceAllFunc(b, hidePathSecrets)
	b = magnetLink.ReplaceAllFunc(b, func(m []byte) []byte { return tracker.ReplaceAll(m, []byte("${1}${2}=(hidden)")) })
	return userinfo.ReplaceAll(b, []byte("://(hidden)@"))
}

func hidePathSecrets(u []byte) []byte {
	parts := bytes.Split(u, []byte("/"))
	for i, part := range parts {
		if pathSecret.Match(part) {
			parts[i] = []byte("(hidden)")
		}
	}
	return bytes.Join(parts, []byte("/"))
}

func (p *Proxy) hideKeys(b []byte) []byte {
	for _, in := range p.cfg.Instances() {
		if in.APIKey != "" {
			b = bytes.ReplaceAll(b, []byte(in.APIKey), []byte("(hidden)"))
		}
	}
	b = keyValue.ReplaceAll(b, []byte("${1}(hidden)"))
	return keyTag.ReplaceAllFunc(b, func(tag []byte) []byte { return hexRun.ReplaceAll(tag, []byte("(hidden)")) })
}

func (p *Proxy) Scrub(b []byte) []byte {
	return p.hideKeys(hideURLs(b))
}

func (p *Proxy) Redact(s string) string {
	b := secretParam.ReplaceAll([]byte(s), []byte("${1}(hidden)"))
	b = hostSecret.ReplaceAll(b, []byte(`${1}"(hidden)"`))
	b = bearerToken.ReplaceAll(b, []byte("${1}(hidden)"))
	return string(p.Scrub(b))
}

func listPath(typ string) string {
	switch typ {
	case "sonarr":
		return "api/v3/series"
	case "radarr":
		return "api/v3/movie"
	}
	return ""
}

func (p *Proxy) serveList(w http.ResponseWriter, r *http.Request, in config.Instance) bool {
	p.mu.Lock()
	l, ok := p.lists[in.ID]
	ok = ok && l.url == in.URL && l.path == listPath(in.Type)
	if ok && !l.refreshing {
		l.refreshing = true
		p.lists[in.ID] = l
		go p.refreshList(context.WithoutCancel(r.Context()), in, l.gen)
	}
	p.mu.Unlock()
	if !ok {
		return false
	}
	p.log.Debug("library list from memory", "instance", in.ID, "gzipBytes", len(l.body))
	w.Header().Set("Content-Type", l.ctype)
	w.Header().Set("Vary", "Accept-Encoding")
	if acceptsGzip(r) {
		w.Header().Set("Content-Encoding", "gzip")
		w.Header().Set("Content-Length", strconv.Itoa(len(l.body)))
		_, _ = w.Write(l.body)
		return true
	}
	if zr, err := gzip.NewReader(bytes.NewReader(l.body)); err == nil {
		_, _ = io.Copy(w, io.LimitReader(zr, 16*maxList))
	}
	return true
}

func acceptsGzip(r *http.Request) bool {
	for part := range strings.SplitSeq(r.Header.Get("Accept-Encoding"), ",") {
		name, q, _ := strings.Cut(strings.TrimSpace(part), ";")
		if strings.EqualFold(strings.TrimSpace(name), "gzip") && strings.ReplaceAll(q, " ", "") != "q=0" {
			return true
		}
	}
	return false
}

func (p *Proxy) refreshList(ctx context.Context, in config.Instance, gen uint64) {
	ctx, cancel := context.WithTimeout(ctx, answerTimeout)
	defer cancel()
	var body []byte
	var ctype string
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "", nil)
	if err == nil {
		aim(req, in, listPath(in.Type))
		req.Header.Set("Accept-Encoding", "gzip")
		var resp *http.Response
		if resp, err = p.transport.RoundTrip(req); err == nil {
			body, ctype = storable(resp)
			_ = resp.Body.Close()
		}
	}
	if err != nil {
		p.log.Debug("library list refresh failed", "instance", in.ID, "error", Explain(err))
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	l, ok := p.lists[in.ID]
	if !ok || l.gen != gen {
		return
	}
	l.refreshing = false
	if body != nil {
		p.listGen++
		l.body, l.ctype, l.gen = body, ctype, p.listGen
	}
	p.lists[in.ID] = l
}

func (p *Proxy) keepAnswer(in config.Instance, resp *http.Response, seen uint64) {
	body, ctype := storable(resp)
	if body == nil {
		return
	}
	p.keep(in, body, ctype, seen)
}

func storable(resp *http.Response) ([]byte, string) {
	ctype := resp.Header.Get("Content-Type")
	t, _, _ := mime.ParseMediaType(ctype)
	enc := strings.ToLower(resp.Header.Get("Content-Encoding"))
	if resp.StatusCode != http.StatusOK || t != "application/json" || enc != "" && enc != "gzip" || resp.ContentLength > maxList {
		return nil, ""
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxList+1))
	resp.Body = struct {
		io.Reader
		io.Closer
	}{io.MultiReader(bytes.NewReader(body), resp.Body), resp.Body}
	if err != nil || len(body) == 0 || len(body) > maxList {
		return nil, ""
	}
	if enc == "" {
		body = compress(body)
	}
	return body, ctype
}

func compress(b []byte) []byte {
	var buf bytes.Buffer
	zw, _ := gzip.NewWriterLevel(&buf, gzip.BestSpeed)
	_, _ = zw.Write(b)
	_ = zw.Close()
	return buf.Bytes()
}

func (p *Proxy) Writes() uint64 {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.writes
}

func (p *Proxy) KeepList(in config.Instance, body []byte, seen uint64) {
	p.keep(in, compress(body), "application/json; charset=utf-8", seen)
}

func (p *Proxy) keep(in config.Instance, body []byte, ctype string, seen uint64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.writes != seen {
		return
	}
	p.listGen++
	p.lists[in.ID] = list{url: in.URL, path: listPath(in.Type), ctype: ctype, body: body, gen: p.listGen}
}

func (p *Proxy) Get(ctx context.Context, in config.Instance, rest, query string) (*http.Response, error) {
	return p.send(ctx, in, http.MethodGet, rest, query, nil)
}

func (p *Proxy) Post(ctx context.Context, in config.Instance, rest, body string) (*http.Response, error) {
	return p.send(ctx, in, http.MethodPost, rest, "", strings.NewReader(body))
}

func (p *Proxy) send(ctx context.Context, in config.Instance, method, rest, query string, body io.Reader) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, method, "?"+query, body)
	if err != nil {
		return nil, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	aim(req, in, rest)
	return p.transport.RoundTrip(req)
}

func Explain(err error) string {
	var timeout interface{ Timeout() bool }
	if dns, ok := errors.AsType[*net.DNSError](err); ok && !dns.IsTimeout {
		return fmt.Sprintf("host name %s cannot be resolved, check the host in the URL and that arrhub and the app share a network", dns.Name)
	}
	_, header := errors.AsType[tls.RecordHeaderError](err)
	_, cert := errors.AsType[*tls.CertificateVerificationError](err)
	_, alert := errors.AsType[tls.AlertError](err)
	switch {
	case header || cert || alert:
		return "TLS connection failed, check http or https in the URL and the certificate of the app"
	case errors.Is(err, syscall.ECONNREFUSED):
		return "connection refused, check the port in the URL and that the app is running"
	case errors.Is(err, syscall.EHOSTUNREACH) || errors.Is(err, syscall.ENETUNREACH):
		return "host is not reachable, check the host in the URL and the network"
	case errors.As(err, &timeout) && timeout.Timeout():
		return "no answer in time, check host and port in the URL and any firewall in between"
	}
	return "connection failed, check the URL"
}

func isSearch(typ, method, rest string) bool {
	if method != http.MethodGet {
		return false
	}
	switch typ {
	case "sonarr", "radarr":
		return grabPath.MatchString(lower(rest))
	case "prowlarr":
		return searchPath.MatchString(lower(rest))
	}
	return false
}

func aim(out *http.Request, in config.Instance, rest string) {
	base, _ := url.Parse(in.URL)
	out.URL.Scheme, out.URL.Host, out.Host = base.Scheme, base.Host, ""
	out.URL.Path, out.URL.RawPath = strings.TrimSuffix(base.Path, "/")+cleanPath(rest), ""
	out.URL.RawQuery = withoutAPIKey(out.URL.RawQuery)
	out.Header.Del("Cookie")
	out.Header.Del("Authorization")
	out.Header.Del("X-Api-Key")
	out.Header.Del(confirmHeader)
	if in.Type == "sabnzbd" {
		out.URL.RawQuery = strings.TrimPrefix(out.URL.RawQuery+"&apikey="+url.QueryEscape(in.APIKey), "&")
	} else {
		out.Header.Set("X-Api-Key", in.APIKey)
	}
}

func escapes(rest string) bool {
	depth := 0
	for seg := range strings.SplitSeq(rest, "/") {
		switch seg {
		case "", ".":
		case "..":
			depth--
			if depth < 0 {
				return true
			}
		default:
			depth++
		}
	}
	return false
}

func cleanPath(rest string) string {
	p := path.Clean("/" + rest)
	if strings.HasSuffix(rest, "/") && p != "/" {
		p += "/"
	}
	return p
}

func withoutAPIKey(raw string) string { return withoutParam(raw, "apikey") }

func withoutParam(raw, name string) string {
	var keep []string
	for part := range strings.SplitSeq(raw, "&") {
		key, _, _ := strings.Cut(part, "=")
		if k, _ := url.QueryUnescape(key); part != "" && !strings.EqualFold(k, name) {
			keep = append(keep, part)
		}
	}
	return strings.Join(keep, "&")
}

type recorder struct {
	http.ResponseWriter
	status int
}

func (r *recorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

func (r *recorder) Unwrap() http.ResponseWriter {
	return r.ResponseWriter
}
