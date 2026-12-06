package proxy

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
)

func guidProxy(t *testing.T) *Proxy {
	t.Helper()
	cfg, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir()})
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	return New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)))
}

func grabBody(t *testing.T, p *Proxy, guid string) string {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"guid":"`+guid+`","indexerId":1}`))
	if status, msg := p.restoreGUID(r, "tv"); status != 0 {
		t.Fatalf("restoreGUID = %d %s", status, msg)
	}
	b, _ := io.ReadAll(r.Body)
	return string(b)
}

func TestRememberedGuidIsRestoredUntilItExpires(t *testing.T) {
	p := guidProxy(t)
	p.remember("tv", []byte(`[{"guid":"http://idx/get?id=5&apikey=SECRET1","indexerId":1},{"Guid" : "plain"}]`))
	if len(p.guids) != 1 {
		t.Fatalf("remembered %v, want only the guid with a secret", p.guids)
	}
	if got := grabBody(t, p, "http://idx/get?id=5&apikey=(hidden)"); !strings.Contains(got, "apikey=SECRET1") {
		t.Errorf("fresh guid: body %s, want the original guid", got)
	}
	for k, g := range p.guids {
		g.at = time.Now().Add(-guidLife + time.Second)
		p.guids[k] = g
	}
	if got := grabBody(t, p, "http://idx/get?id=5&apikey=(hidden)"); !strings.Contains(got, "apikey=SECRET1") {
		t.Errorf("guid just before its end: body %s, want the original guid", got)
	}
	for k, g := range p.guids {
		g.at = time.Now().Add(-guidLife)
		p.guids[k] = g
	}
	if got := grabBody(t, p, "http://idx/get?id=5&apikey=(hidden)"); strings.Contains(got, "SECRET1") {
		t.Errorf("expired guid: body %s, want the hidden guid unchanged", got)
	}
	p.remember("tv", []byte(`[]`))
	if len(p.guids) != 0 {
		t.Errorf("expired guids are kept: %v", p.guids)
	}
}

func TestRememberedGuidsStopAtTheLimit(t *testing.T) {
	p := guidProxy(t)
	for i := range maxGuids + 5 {
		p.remember("tv", []byte(`{"guid":"http://idx/get?id=`+strconv.Itoa(i)+`&apikey=SECRET1"}`))
	}
	if len(p.guids) != maxGuids {
		t.Errorf("remembered %d guids, want at most %d", len(p.guids), maxGuids)
	}
}

func TestEveryGuidOfAReleaseListIsRemembered(t *testing.T) {
	p := guidProxy(t)
	p.remember("tv", []byte(`[{"guid":"http://idx/get?id=1&apikey=S1"},{"guid":"plain"},{"guid":"http://idx/get?id=2&apikey=S2"},{"guid":"http://idx/get?id=3&r=S3"}]`))
	for _, c := range []struct{ shown, want string }{
		{"http://idx/get?id=1&apikey=(hidden)", "apikey=S1"},
		{"http://idx/get?id=2&apikey=(hidden)", "apikey=S2"},
		{"http://idx/get?id=3&r=(hidden)", "r=S3"},
	} {
		if got := grabBody(t, p, c.shown); !strings.Contains(got, c.want) {
			t.Errorf("grab of %s: body %s, want the original with %s", c.shown, got, c.want)
		}
	}
}

func TestGuidFieldNameCaseDoesNotMatter(t *testing.T) {
	for _, name := range []string{"guid", "GUID", "Guid", "gUiD"} {
		t.Run(name, func(t *testing.T) {
			p := guidProxy(t)
			p.remember("tv", []byte(`{"guid":"http://idx/get?id=5&apikey=SECRET1"}`))
			r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"`+name+`":"http://idx/get?id=5&apikey=(hidden)","indexerId":1}`))
			if status, msg := p.restoreGUID(r, "tv"); status != 0 {
				t.Fatalf("restoreGUID = %d %s", status, msg)
			}
			b, _ := io.ReadAll(r.Body)
			if !strings.Contains(string(b), "apikey=SECRET1") {
				t.Errorf("body %s, want the original guid", b)
			}
		})
	}
}
