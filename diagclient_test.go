package main

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"
)

type diagClient struct {
	Address string `json:"address"`
	Peer    string `json:"peer"`
}

type diagClientAnswer struct {
	Raw      string
	Client   *diagClient
	Trusted  *[]string
	Notices  []string
	TrustRaw json.RawMessage
}

func (e *rlEnv) diagFrom(remote string, headers ...string) diagClientAnswer {
	e.t.Helper()
	rec := e.at(remote, http.MethodGet, "/api/diag", "", append(slices.Clone(e.admin), headers...)...)
	if rec.Code != http.StatusOK {
		e.t.Fatalf("GET /api/diag from %s = %d, want 200 (body %q)", remote, rec.Code, rec.Body.String())
	}
	var body struct {
		Client         *diagClient     `json:"client"`
		TrustedProxies json.RawMessage `json:"trustedProxies"`
		Notices        []string        `json:"notices"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		e.t.Fatalf("diag is not JSON: %v (body %q)", err, rec.Body.String())
	}
	a := diagClientAnswer{Raw: rec.Body.String(), Client: body.Client, Notices: body.Notices, TrustRaw: body.TrustedProxies}
	if body.TrustedProxies != nil {
		var list []string
		if err := json.Unmarshal(body.TrustedProxies, &list); err == nil {
			a.Trusted = &list
		}
	}
	return a
}

func (a diagClientAnswer) proxyHint() bool {
	for _, n := range a.Notices {
		if strings.Contains(n, "ARRHUB_TRUSTED_PROXIES") {
			return true
		}
	}
	return false
}

func TestDiagClientAddressAndPeer(t *testing.T) {
	cases := []struct {
		name        string
		proxies     string
		remote      string
		headers     []string
		wantAddress string
		wantPeer    string
	}{
		{"no proxies, plain IPv4", "", "198.51.100.9:5555", nil, "198.51.100.9", "198.51.100.9"},
		{"no proxies, forged X-Forwarded-For ignored", "", "198.51.100.9:5555", []string{"X-Forwarded-For", "203.0.113.7"}, "198.51.100.9", "198.51.100.9"},
		{"no proxies, forged X-Real-IP ignored", "", "198.51.100.9:5555", []string{"X-Real-IP", "203.0.113.7"}, "198.51.100.9", "198.51.100.9"},
		{"trusted proxy, X-Forwarded-For used", "172.18.0.0/16", "172.18.0.2:4000", []string{"X-Forwarded-For", "203.0.113.7"}, "203.0.113.7", "172.18.0.2"},
		{"trusted proxy, X-Real-IP used", "172.18.0.0/16", "172.18.0.2:4000", []string{"X-Real-IP", "203.0.113.8"}, "203.0.113.8", "172.18.0.2"},
		{"trusted proxy, chain skips trusted hops", "172.18.0.0/16", "172.18.0.2:4000", []string{"X-Forwarded-For", "203.0.113.7, 172.18.0.5"}, "203.0.113.7", "172.18.0.2"},
		{"trusted proxy without header, peer is the address", "172.18.0.0/16", "172.18.0.2:4000", nil, "172.18.0.2", "172.18.0.2"},
		{"untrusted peer, forged X-Forwarded-For ignored", "172.18.0.0/16", "198.51.100.9:4000", []string{"X-Forwarded-For", "203.0.113.7"}, "198.51.100.9", "198.51.100.9"},
		{"untrusted peer, forged X-Real-IP ignored", "172.18.0.0/16", "198.51.100.9:4000", []string{"X-Real-IP", "203.0.113.7"}, "198.51.100.9", "198.51.100.9"},
		{"single trusted IP", "172.18.0.2", "172.18.0.2:4000", []string{"X-Forwarded-For", "203.0.113.7"}, "203.0.113.7", "172.18.0.2"},
		{"IPv6 peer is counted per /64", "", "[2001:db8:1:2::5]:1234", nil, "2001:db8:1:2::/64", "2001:db8:1:2::5"},
		{"IPv6 client behind trusted proxy per /64", "172.18.0.0/16", "172.18.0.2:4000", []string{"X-Forwarded-For", "2001:db8:1:2::9"}, "2001:db8:1:2::/64", "172.18.0.2"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newRLEnv(t, c.proxies, true)
			a := e.diagFrom(c.remote, c.headers...)
			if a.Client == nil {
				t.Fatalf(`diag lacks "client": %s`, a.Raw)
			}
			if a.Client.Address != c.wantAddress {
				t.Errorf("client.address = %q, want %q (remote %s, headers %v)", a.Client.Address, c.wantAddress, c.remote, c.headers)
			}
			if a.Client.Peer != c.wantPeer {
				t.Errorf("client.peer = %q, want %q (remote %s)", a.Client.Peer, c.wantPeer, c.remote)
			}
		})
	}
}

func TestDiagClientAddressMatchesFailureCounterAddress(t *testing.T) {
	cases := []struct {
		name    string
		proxies string
		remote  string
		headers []string
	}{
		{"IPv4 via trusted proxy", "172.18.0.0/16", "172.18.0.2:4000", []string{"X-Forwarded-For", "203.0.113.77"}},
		{"IPv6 direct", "", "[2001:db8:7:8::5]:1234", nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newRLEnv(t, c.proxies, true)
			a := e.diagFrom(c.remote, c.headers...)
			if a.Client == nil {
				t.Fatalf(`diag lacks "client": %s`, a.Raw)
			}
			e.strictTrip("login", c.remote, c.headers...)
			_, locks := e.diag()
			if len(locks) != 1 {
				t.Fatalf("locks = %+v, want exactly one entry", locks)
			}
			if locks[0].IP != a.Client.Address {
				t.Errorf("lock ip = %q but client.address = %q, want the same value", locks[0].IP, a.Client.Address)
			}
		})
	}
}

func TestDiagClientTrustedProxies(t *testing.T) {
	cases := []struct {
		name    string
		proxies string
		want    []string
	}{
		{"not set gives empty array", "", []string{}},
		{"one network", "172.18.0.0/16", []string{"172.18.0.0/16"}},
		{"single IPv4 becomes /32", "172.18.0.2", []string{"172.18.0.2/32"}},
		{"single IPv6 becomes /128", "2001:db8::1", []string{"2001:db8::1/128"}},
		{"list in given order", "172.18.0.0/16,10.1.2.3,fd00::/8", []string{"172.18.0.0/16", "10.1.2.3/32", "fd00::/8"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newRLEnv(t, c.proxies, true)
			a := e.diagFrom("198.51.100.9:4000")
			if a.TrustRaw == nil {
				t.Fatalf(`diag lacks "trustedProxies": %s`, a.Raw)
			}
			if a.Trusted == nil || string(a.TrustRaw) == "null" {
				t.Fatalf(`"trustedProxies" = %s, want a JSON array of strings (never null)`, a.TrustRaw)
			}
			if !slices.Equal(*a.Trusted, c.want) {
				t.Errorf("trustedProxies = %q, want %q", *a.Trusted, c.want)
			}
		})
	}
}

func TestDiagClientDockerHint(t *testing.T) {
	cases := []struct {
		name     string
		proxies  string
		remote   string
		wantHint bool
	}{
		{"docker 172.18 without proxies", "", "172.18.0.2:4000", true},
		{"docker 172.17 without proxies", "", "172.17.0.1:4000", true},
		{"lower edge 172.16.0.1", "", "172.16.0.1:4000", true},
		{"upper edge 172.31.255.254", "", "172.31.255.254:4000", true},
		{"just below range 172.15.0.1", "", "172.15.0.1:4000", false},
		{"just above range 172.32.0.1", "", "172.32.0.1:4000", false},
		{"loopback", "", "127.0.0.1:4000", false},
		{"LAN 192.168.1.20", "", "192.168.1.20:4000", false},
		{"LAN 10.0.0.5", "", "10.0.0.5:4000", false},
		{"public address", "", "198.51.100.9:4000", false},
		{"IPv6 peer", "", "[2001:db8:1:2::5]:1234", false},
		{"docker peer with proxies set", "172.18.0.0/16", "172.18.0.2:4000", false},
		{"docker peer with unrelated proxies set", "10.0.0.0/8", "172.18.0.2:4000", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newRLEnv(t, c.proxies, true)
			a := e.diagFrom(c.remote)
			if got := a.proxyHint(); got != c.wantHint {
				t.Errorf("hint about ARRHUB_TRUSTED_PROXIES = %v, want %v (notices %q)", got, c.wantHint, a.Notices)
			}
			if c.wantHint {
				var n int
				for _, s := range a.Notices {
					if strings.Contains(s, "ARRHUB_TRUSTED_PROXIES") {
						n++
						if !strings.Contains(s, "README") {
							t.Errorf("hint %q does not mention README", s)
						}
					}
				}
				if n != 1 {
					t.Errorf("%d hints mention ARRHUB_TRUSTED_PROXIES, want exactly 1 (notices %q)", n, a.Notices)
				}
			}
		})
	}
}

func TestDiagClientDockerHintIsPerRequest(t *testing.T) {
	e := newRLEnv(t, "", true)
	first := e.diagFrom("172.18.0.2:4000")
	if !first.proxyHint() {
		t.Fatalf("request from a Docker address: no hint about ARRHUB_TRUSTED_PROXIES (notices %q)", first.Notices)
	}
	second := e.diagFrom("127.0.0.1:4000")
	if second.proxyHint() {
		t.Errorf("request from 127.0.0.1 after a Docker request still has the hint (notices %q), it must not be stored", second.Notices)
	}
	third := e.diagFrom("172.18.0.2:4000")
	if !third.proxyHint() {
		t.Errorf("second request from a Docker address lost the hint (notices %q)", third.Notices)
	}
}

func TestDiagClientNoticesStayAnArray(t *testing.T) {
	e := newRLEnv(t, "", true)
	a := e.diagFrom("127.0.0.1:4000")
	if !strings.Contains(a.Raw, `"notices":[`) {
		t.Errorf(`diag lacks "notices":[...] as array: %s`, a.Raw)
	}
}
