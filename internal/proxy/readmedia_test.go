package proxy_test

import (
	"bytes"
	"net/http"
	"testing"
)

func TestReadTokenGetsMediaUnchanged(t *testing.T) {
	media := "\xff\xd8\xff\xe0JFIF\x00&r=\x01\x02\x03\x04;key=\x05\x06?apikey=\x07\x08 http://u:p@h/x\xff\xd9"
	for _, ctype := range []string{"image/jpeg", "image/png", "IMAGE/JPEG", "image/webp; q=1", "audio/mpeg", "video/mp4"} {
		t.Run(ctype, func(t *testing.T) {
			u := serving(t, ctype, media)
			s := newStack(t, instance("x", "sonarr", u.URL, sonarrKey))
			rec := s.call(viaRead, http.MethodGet, "/api/i/x/MediaCover/1/fanart.jpg", "")
			if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), []byte(media)) {
				t.Errorf("status %d, body %q, want 200 with the media unchanged", rec.Code, rec.Body.Bytes())
			}
		})
	}
}

func TestReadTokenAnswersWithTextTypesStayHidden(t *testing.T) {
	body := `see http://idx.example/x?apikey=QSECRET1234567890&i=1`
	for _, ctype := range []string{"application/json", "text/plain", "text/html; charset=utf-8", "application/xml", "application/vnd.image+json", ""} {
		t.Run(ctype, func(t *testing.T) {
			u := serving(t, ctype, body)
			s := newStack(t, instance("x", "sonarr", u.URL, sonarrKey))
			rec := s.call(viaRead, http.MethodGet, "/api/i/x/api/v3/series", "")
			if rec.Code != http.StatusOK || bytes.Contains(rec.Body.Bytes(), []byte("QSECRET1234567890")) || !bytes.Contains(rec.Body.Bytes(), []byte("apikey=(hidden)&i=1")) {
				t.Errorf("status %d, body %q, want the key hidden", rec.Code, rec.Body.Bytes())
			}
		})
	}
}
