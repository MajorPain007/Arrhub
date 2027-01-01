package proxy

import (
	"testing"
	"time"
)

func TestTimeouts(t *testing.T) {
	p := New(nil, nil)
	if p.transport.ResponseHeaderTimeout != 15*time.Minute {
		t.Errorf("ResponseHeaderTimeout = %v, want 15m", p.transport.ResponseHeaderTimeout)
	}
	if p.transport.TLSHandshakeTimeout != 5*time.Second {
		t.Errorf("TLSHandshakeTimeout = %v, want 5s", p.transport.TLSHandshakeTimeout)
	}
}
