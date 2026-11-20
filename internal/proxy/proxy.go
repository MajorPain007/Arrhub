package proxy

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path"
	"strings"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	prefix         = "/api/i/"
	maxBody        = 10 << 20
	connectTimeout = 5 * time.Second
	answerTimeout  = 120 * time.Second
)

type Proxy struct {
	cfg       *config.Config
	log       *slog.Logger
	transport *http.Transport
}

func New(cfg *config.Config, log *slog.Logger) *Proxy {
	t := http.DefaultTransport.(*http.Transport).Clone()
	t.Proxy = nil
	t.DialContext = (&net.Dialer{Timeout: connectTimeout, KeepAlive: 30 * time.Second}).DialContext
	t.TLSHandshakeTimeout = connectTimeout
	t.ResponseHeaderTimeout = answerTimeout
	return &Proxy{cfg: cfg, log: log, transport: t}
}

func (p *Proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	id, rest, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, prefix), "/")
	rec := &recorder{ResponseWriter: w, status: http.StatusOK}
	p.serve(rec, r, id, rest)
	level := slog.LevelDebug
	if rec.status >= 400 {
		level = slog.LevelWarn
	}
	p.log.Log(r.Context(), level, "proxy", "method", r.Method, "instance", id, "path", "/"+rest, "status", rec.status, "duration", time.Since(start).Round(time.Millisecond))
}

func (p *Proxy) serve(w http.ResponseWriter, r *http.Request, id, rest string) {
	in, ok := p.instance(id)
	if !ok {
		respond.Error(w, http.StatusNotFound, "instance "+id+" not found")
		return
	}
	if escapes(rest) {
		respond.Error(w, http.StatusBadRequest, "path leaves the instance base URL")
		return
	}
	if r.ContentLength > maxBody {
		respond.Error(w, http.StatusRequestEntityTooLarge, "request body is larger than 10 MB")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	rp := &httputil.ReverseProxy{
		Transport: p.transport,
		ErrorLog:  slog.NewLogLogger(p.log.Handler(), slog.LevelWarn),
		Rewrite:   func(pr *httputil.ProxyRequest) { aim(pr.Out, in, rest) },
		ModifyResponse: func(resp *http.Response) error {
			resp.Header.Del("Set-Cookie")
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
				respond.Error(w, http.StatusRequestEntityTooLarge, "request body is larger than 10 MB")
				return
			}
			respond.Error(w, http.StatusBadGateway, id+" unreachable: "+err.Error())
		},
	}
	rp.ServeHTTP(w, r)
}

func (p *Proxy) Get(ctx context.Context, in config.Instance, rest, query string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "?"+query, nil)
	if err != nil {
		return nil, err
	}
	aim(req, in, rest)
	return p.transport.RoundTrip(req)
}

func aim(out *http.Request, in config.Instance, rest string) {
	base, _ := url.Parse(in.URL)
	out.URL.Scheme, out.URL.Host, out.Host = base.Scheme, base.Host, ""
	out.URL.Path, out.URL.RawPath = strings.TrimSuffix(base.Path, "/")+cleanPath(rest), ""
	out.URL.RawQuery = withoutAPIKey(out.URL.RawQuery)
	out.Header.Del("Cookie")
	out.Header.Del("Authorization")
	out.Header.Del("X-Api-Key")
	if in.Type == "sabnzbd" {
		out.URL.RawQuery = strings.TrimPrefix(out.URL.RawQuery+"&apikey="+url.QueryEscape(in.APIKey), "&")
	} else {
		out.Header.Set("X-Api-Key", in.APIKey)
	}
}

func (p *Proxy) instance(id string) (config.Instance, bool) {
	for _, in := range p.cfg.Instances() {
		if in.ID == id {
			return in, true
		}
	}
	return config.Instance{}, false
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

func withoutAPIKey(raw string) string {
	var keep []string
	for part := range strings.SplitSeq(raw, "&") {
		key, _, _ := strings.Cut(part, "=")
		if k, _ := url.QueryUnescape(key); part != "" && !strings.EqualFold(k, "apikey") {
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
