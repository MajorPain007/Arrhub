package proxy

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"path"
	"slices"
	"strings"
	"syscall"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	connectTimeout = 5 * time.Second
	answerTimeout  = 15 * time.Minute
	maxBody        = 64 << 20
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

func (p *Proxy) Send(ctx context.Context, in config.Instance, method, rest, query string, body io.Reader) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, method, "?"+query, body)
	if err != nil {
		return nil, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	aim(req, in, rest)
	if in.Type == "sabnzbd" {
		req.URL.RawQuery += "&apikey=" + url.QueryEscape(in.APIKey)
	}
	return p.transport.RoundTrip(req)
}

func Explain(err error) respond.Problem {
	var timeout interface{ Timeout() bool }
	if dns, ok := errors.AsType[*net.DNSError](err); ok && !dns.IsTimeout {
		return respond.Problem{Text: fmt.Sprintf("host name %s cannot be resolved, check the host in the URL and that arrhub and the app share a network", dns.Name), Code: "app_dns", Args: map[string]string{"host": dns.Name}}
	}
	_, header := errors.AsType[tls.RecordHeaderError](err)
	_, cert := errors.AsType[*tls.CertificateVerificationError](err)
	_, alert := errors.AsType[tls.AlertError](err)
	switch {
	case header || cert || alert:
		return respond.Problem{Text: "TLS connection failed, check http or https in the URL and the certificate of the app", Code: "app_tls"}
	case errors.Is(err, syscall.ECONNREFUSED):
		return respond.Problem{Text: "connection refused, check the port in the URL and that the app is running", Code: "app_refused"}
	case errors.Is(err, syscall.EHOSTUNREACH) || errors.Is(err, syscall.ENETUNREACH):
		return respond.Problem{Text: "host is not reachable, check the host in the URL and the network", Code: "app_host"}
	case errors.As(err, &timeout) && timeout.Timeout():
		return respond.Problem{Text: "no answer in time, check host and port in the URL and any firewall in between", Code: "app_timeout"}
	}
	return respond.Problem{Text: "connection failed, check the URL", Code: "app_failed"}
}

func aim(out *http.Request, in config.Instance, rest string) {
	base, _ := url.Parse(in.URL)
	out.URL.Scheme, out.URL.Host, out.Host = base.Scheme, base.Host, ""
	out.URL.Path, out.URL.RawPath = strings.TrimSuffix(base.Path, "/")+cleanPath(rest), ""
	out.Header.Del("Cookie")
	out.Header.Del("Authorization")
	out.Header.Del("X-Api-Key")
	if in.Type != "sabnzbd" {
		out.Header.Set("X-Api-Key", in.APIKey)
	}
}

func cleanPath(rest string) string {
	p := path.Clean("/" + rest)
	if strings.HasSuffix(rest, "/") && p != "/" {
		p += "/"
	}
	return p
}

func without(raw string, names ...string) string {
	var keep []string
	for part := range strings.SplitSeq(raw, "&") {
		key, _, _ := strings.Cut(part, "=")
		k, _ := url.QueryUnescape(key)
		if part != "" && !slices.ContainsFunc(names, func(n string) bool { return strings.EqualFold(n, k) }) {
			keep = append(keep, part)
		}
	}
	return strings.Join(keep, "&")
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

func compress(b []byte) []byte {
	var buf bytes.Buffer
	zw, _ := gzip.NewWriterLevel(&buf, gzip.BestSpeed)
	_, _ = zw.Write(b)
	_ = zw.Close()
	return buf.Bytes()
}
