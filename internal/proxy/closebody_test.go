package proxy

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type answerBody struct {
	io.Reader
	closeErr error
}

func (b answerBody) Close() error { return b.closeErr }

type brokenReader struct{ err error }

func (r brokenReader) Read([]byte) (int, error) { return 0, r.err }

func TestHideSecretsReportsBodyErrors(t *testing.T) {
	readErr, closeErr := errors.New("read failed"), errors.New("close failed")
	for _, c := range []struct {
		name string
		body answerBody
		want error
	}{
		{"close fails", answerBody{strings.NewReader(`{"a":1}`), closeErr}, closeErr},
		{"read and close fail", answerBody{brokenReader{readErr}, closeErr}, readErr},
		{"all fine", answerBody{strings.NewReader(`{"a":1}`), nil}, nil},
	} {
		t.Run(c.name, func(t *testing.T) {
			resp := &http.Response{Header: http.Header{}, Body: c.body, Request: httptest.NewRequest(http.MethodGet, "/", nil)}
			if err := guidProxy(t).hideSecrets(resp, false, false, true, false, "x"); !errors.Is(err, c.want) {
				t.Errorf("hideSecrets = %v, want %v", err, c.want)
			}
		})
	}
}
