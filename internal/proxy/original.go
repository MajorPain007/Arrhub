package proxy

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	originalPolicy = "default-src 'self'; script-src 'self' 'unsafe-inline'%s; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http: https:; font-src 'self' data:; object-src 'none'; frame-ancestors 'self'"
	CoverRoute     = "GET " + coverPath + "/"
	coverPath      = "/MediaCover"
	hiddenKey      = "(hidden)"
)

var (
	arrRoot    = regexp.MustCompile(`((?:src|href|content)=")(/(?:[^/"][^"]*)?")`)
	arrBase    = regexp.MustCompile(`(urlBase:\s*)'[^']*'`)
	sabRoot    = regexp.MustCompile(`((?:\b(?:src|href|action)=|\b(?:url|rootURL|folderBrowseUrl)\s*[:=]\s*)["'])(/(?:[^/"'][^"']*)?["'])`)
	staticFile = regexp.MustCompile(`\.(css|woff2?|ttf|png|jpg|svg|ico|map)$`)
)

func (p *Proxy) Original(w http.ResponseWriter, r *http.Request) {
	id, rest, slash := strings.Cut(strings.TrimPrefix(r.URL.Path, auth.OriginalPrefix), "/")
	in, ok := p.cfg.Instance(id)
	if !ok {
		respond.Error(w, http.StatusNotFound, "instance "+id+" not found")
		return
	}
	own := auth.OriginalPrefix + id
	if !slash {
		http.Redirect(w, r, own+"/", http.StatusFound)
		return
	}
	base, _ := url.Parse(in.URL)
	root := strings.TrimSuffix(base.Path, "/")
	if err := swapBody(r, own+coverPath, root+coverPath); err != nil {
		respond.Coded(w, http.StatusRequestEntityTooLarge, "body_too_large", bodyTooLarge, nil)
		return
	}
	eval := ""
	if in.Type == "sabnzbd" {
		eval = " 'unsafe-eval'"
	}
	w.Header().Set("Content-Security-Policy", fmt.Sprintf(originalPolicy, eval))
	w.Header().Set("X-Frame-Options", "SAMEORIGIN")
	rp := &httputil.ReverseProxy{
		Transport: p.patient,
		ErrorLog:  slog.NewLogLogger(p.log.Handler(), slog.LevelWarn),
		Rewrite: func(pr *httputil.ProxyRequest) {
			cookies := ownCookies(r, id)
			query := withoutParam(pr.Out.URL.RawQuery, "access_token")
			aim(pr.Out, in, rest)
			if in.Type == "sabnzbd" {
				pr.Out.URL.RawQuery = query
			} else {
				pr.Out.URL.RawQuery = withoutAPIKey(query)
			}
			if cookies != "" {
				pr.Out.Header.Set("Cookie", cookies)
			}
			pr.Out.Header.Del("Origin")
			pr.Out.Header.Del("Referer")
			if !staticFile.MatchString(rest) {
				pr.Out.Header.Del("Accept-Encoding")
			}
		},
		ModifyResponse: func(resp *http.Response) error {
			resp.Header.Del("X-Frame-Options")
			resp.Header.Del("Content-Security-Policy")
			moveCookies(resp, id, own)
			if to, err := resp.Location(); err == nil && to.Host == base.Host {
				to.Scheme, to.Host, to.User = "", "", nil
				to.Path, to.RawPath = own+strings.TrimPrefix(to.Path, root), ""
				resp.Header.Set("Location", to.String())
			}
			return rewrite(r, resp, in, rest, root, own)
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			if r.Context().Err() == nil {
				p.log.Warn("instance unreachable", "instance", id, "error", err)
			}
			respond.Error(w, http.StatusBadGateway, in.Name+" unreachable: "+Explain(err))
		},
	}
	rp.ServeHTTP(w, r)
}

func (p *Proxy) Cover(w http.ResponseWriter, r *http.Request) {
	from, err := url.Parse(r.Header.Get("Referer"))
	rest, ok := "", false
	if err == nil && from.Host == r.Host {
		rest, ok = strings.CutPrefix(from.Path, auth.OriginalPrefix)
	}
	id, _, _ := strings.Cut(rest, "/")
	if _, known := p.cfg.Instance(id); !ok || !known {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	to := url.URL{Path: auth.OriginalPrefix + id + path.Clean(r.URL.Path), RawQuery: r.URL.RawQuery}
	http.Redirect(w, r, to.String(), http.StatusTemporaryRedirect)
}

func rewrite(r *http.Request, resp *http.Response, in config.Instance, rest, root, own string) error {
	ctype, _, _ := strings.Cut(resp.Header.Get("Content-Type"), ";")
	arr := in.Type != "sabnzbd"
	html, data, script := ctype == "text/html", arr && ctype == "application/json", arr && ctype == "text/javascript"
	if !html && !data && !script || resp.Header.Get("Content-Encoding") != "" || r.Method == http.MethodHead {
		return nil
	}
	b, err := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if err != nil {
		return err
	}
	switch {
	case script:
		b = bytes.ReplaceAll(b, []byte(`.p="/"`), []byte(`.p="`+own+`/"`))
	case data && rest == "initialize.json":
		b = ownStart(b, root, own)
	case data:
		b = bytes.ReplaceAll(b, []byte(`"`+root+coverPath), []byte(`"`+own+coverPath))
	case !arr:
		b = moveLinks(b, sabRoot, root, own)
	default:
		b = moveLinks(b, arrRoot, root, own)
		b = arrBase.ReplaceAll(b, []byte("${1}'"+own+"'"))
	}
	if acceptsGzip(r) {
		b = compress(b)
		resp.Header.Set("Content-Encoding", "gzip")
		resp.Header.Add("Vary", "Accept-Encoding")
	}
	resp.Header.Del("Etag")
	resp.Header.Set("Content-Length", strconv.Itoa(len(b)))
	resp.ContentLength = int64(len(b))
	resp.Body = io.NopCloser(bytes.NewReader(b))
	return nil
}

func moveLinks(b []byte, links *regexp.Regexp, root, own string) []byte {
	return links.ReplaceAllFunc(b, func(m []byte) []byte {
		at := links.FindSubmatchIndex(m)[4]
		return append(append(append([]byte{}, m[:at]...), own...), bytes.TrimPrefix(m[at:], []byte(root))...)
	})
}

func ownStart(b []byte, root, own string) []byte {
	var start map[string]any
	if json.Unmarshal(b, &start) != nil {
		return b
	}
	api, _ := start["apiRoot"].(string)
	start["apiRoot"] = own + strings.TrimPrefix(api, root)
	start["urlBase"], start["apiKey"] = own, hiddenKey
	b, _ = json.Marshal(start)
	return b
}

func swapBody(r *http.Request, from, to string) error {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		return nil
	}
	b, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, maxList))
	if err != nil {
		return err
	}
	b = bytes.ReplaceAll(b, []byte(`"`+from), []byte(`"`+to))
	r.Body, r.ContentLength = io.NopCloser(bytes.NewReader(b)), int64(len(b))
	r.Header.Set("Content-Length", strconv.Itoa(len(b)))
	return nil
}

func cookiePrefix(id string) string { return "app." + id + "." }

func ownCookies(r *http.Request, id string) string {
	var keep []string
	for _, c := range r.Cookies() {
		if name, ok := strings.CutPrefix(c.Name, cookiePrefix(id)); ok {
			keep = append(keep, name+"="+c.Value)
		}
	}
	return strings.Join(keep, "; ")
}

func moveCookies(resp *http.Response, id, own string) {
	cookies := resp.Cookies()
	resp.Header.Del("Set-Cookie")
	for _, c := range cookies {
		c.Name, c.Path, c.Domain = cookiePrefix(id)+c.Name, own+"/", ""
		resp.Header.Add("Set-Cookie", c.String())
	}
}
