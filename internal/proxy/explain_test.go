package proxy

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"os"
	"strings"
	"syscall"
	"testing"
)

func TestExplainClassifiesConnectionErrors(t *testing.T) {
	dial := func(err error) error {
		return &net.OpError{Op: "dial", Net: "tcp", Err: &os.SyscallError{Syscall: "connect", Err: err}}
	}
	for name, c := range map[string]struct {
		err  error
		want string
	}{
		"dns":             {&net.DNSError{Err: "no such host", Name: "sonarr", IsNotFound: true}, "host name sonarr cannot be resolved"},
		"dns timeout":     {&net.DNSError{Err: "i/o timeout", Name: "sonarr", IsTimeout: true}, "no answer in time"},
		"refused":         {dial(syscall.ECONNREFUSED), "connection refused"},
		"host unreach":    {dial(syscall.EHOSTUNREACH), "host is not reachable"},
		"net unreach":     {dial(syscall.ENETUNREACH), "host is not reachable"},
		"deadline":        {fmt.Errorf("probe: %w", context.DeadlineExceeded), "no answer in time"},
		"tls record":      {tls.RecordHeaderError{Msg: "first record does not look like a TLS handshake"}, "TLS connection failed"},
		"tls certificate": {&tls.CertificateVerificationError{Err: x509.UnknownAuthorityError{}}, "TLS connection failed"},
		"tls alert":       {&net.OpError{Op: "remote error", Err: tls.AlertError(70)}, "TLS connection failed"},
		"other":           {errors.New("EOF"), "connection failed, check the URL"},
	} {
		if got := Explain(c.err).Text; !strings.Contains(got, c.want) || !strings.Contains(got, "check") {
			t.Errorf("%s: Explain = %q, want it to contain %q and a hint", name, got, c.want)
		}
	}
}
