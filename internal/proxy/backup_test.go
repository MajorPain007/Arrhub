package proxy_test

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
)

const hexKey = "apikey=0123456789abcdef0123456789abcdef"

var backupApps = []struct{ typ, key string }{
	{"sonarr", sonarrKey},
	{"radarr", radarrKey},
	{"prowlarr", prowlarrKey},
}

func (e *env) raw(method, target string) *httptest.ResponseRecorder {
	e.t.Helper()
	rec := httptest.NewRecorder()
	e.p.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
	return rec
}

func zipLike(key string, size int) []byte {
	b := make([]byte, size)
	for i := range b {
		b[i] = byte(i * 7)
	}
	for i, s := range []string{key, hexKey, "api_key: 0123456789abcdef0123456789abcdef", "://user:pass@host/?token=abc"} {
		copy(b[i*64:], s)
		copy(b[size/3+i*64:], s)
		copy(b[size-(i+1)*64:], s)
	}
	return b
}

func TestBackupDownloadIsAnAttachmentNamedLikeTheFile(t *testing.T) {
	paths := []struct{ sent, name, upstream string }{
		{"backup/manual/x.zip", "x.zip", "/backup/manual/x.zip"},
		{"backup/scheduled/sonarr_backup_v4.0.9.2244_2026.11.22_03.00.00.zip", "sonarr_backup_v4.0.9.2244_2026.11.22_03.00.00.zip", "/backup/scheduled/sonarr_backup_v4.0.9.2244_2026.11.22_03.00.00.zip"},
		{"backup/update/a-b_C.1.zip", "a-b_C.1.zip", "/backup/update/a-b_C.1.zip"},
		{"Backup/Manual/Mixed.ZIP", "Mixed.ZIP", "/backup/manual/mixed.zip"},
		{"BACKUP/UPDATE/x.zip", "x.zip", "/backup/update/x.zip"},
		{"backup//manual/./x.zip", "x.zip", "/backup/manual/x.zip"},
		{"backup/scheduled/../scheduled/x.zip", "x.zip", "/backup/scheduled/x.zip"},
	}
	for _, app := range backupApps {
		for _, method := range []string{http.MethodGet, http.MethodHead} {
			for _, p := range paths {
				for _, appHeader := range []string{"", `attachment; filename="other.zip"`, "inline"} {
					t.Run(fmt.Sprintf("%s %s %s %q", app.typ, method, p.sent, appHeader), func(t *testing.T) {
						body := zipLike(app.key, 4096)
						u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
							w.Header().Set("Content-Type", "application/zip")
							if appHeader != "" {
								w.Header().Set("Content-Disposition", appHeader)
							}
							_, _ = w.Write(body)
						})
						e := newEnv(t, instance(app.typ, app.typ, u.URL, app.key))
						rec := e.raw(method, "/api/i/"+app.typ+"/"+p.sent)
						if rec.Code != http.StatusOK {
							t.Fatalf("status = %d, want 200", rec.Code)
						}
						want := `attachment; filename="` + p.name + `"`
						if got := rec.Header().Values("Content-Disposition"); len(got) != 1 || got[0] != want {
							t.Errorf("Content-Disposition = %q, want [%s]", got, want)
						}
						got := u.last(t)
						if !strings.EqualFold(got.path, p.upstream) {
							t.Errorf("upstream path = %q, want %q", got.path, p.upstream)
						}
						if got.method != method {
							t.Errorf("upstream method = %q, want %q", got.method, method)
						}
						if v := got.header.Get("X-Api-Key"); v != app.key {
							t.Errorf("upstream X-Api-Key = %q, want the configured key", v)
						}
						if strings.Contains(strings.ToLower(got.rawQuery), "apikey") || got.rawQuery != "" {
							t.Errorf("upstream query = %q, want empty", got.rawQuery)
						}
						if method == http.MethodGet && !bytes.Equal(rec.Body.Bytes(), body) {
							t.Errorf("body differs from the original (%d bytes, want %d)", rec.Body.Len(), len(body))
						}
					})
				}
			}
		}
	}
}

func TestBackupDownloadBodyIsNeverChanged(t *testing.T) {
	for _, app := range backupApps {
		for _, typ := range []string{"manual", "scheduled", "update"} {
			t.Run(app.typ+" "+typ, func(t *testing.T) {
				all := make([]byte, 0, 1024)
				for i := range 1024 {
					all = append(all, byte(i))
				}
				body := append(zipLike(app.key, 8192), all...)
				u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
					w.Header().Set("Content-Type", "application/zip")
					_, _ = w.Write(body)
				})
				e := newEnv(t, instance(app.typ, app.typ, u.URL, app.key))
				rec := e.raw(http.MethodGet, "/api/i/"+app.typ+"/backup/"+typ+"/x.zip?download=1")
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d, want 200", rec.Code)
				}
				if !bytes.Equal(rec.Body.Bytes(), body) {
					t.Errorf("body differs from the original (%d bytes, want %d), key text replaced: %v", rec.Body.Len(), len(body), bytes.Contains(rec.Body.Bytes(), []byte("(hidden)")))
				}
				if ct := rec.Header().Get("Content-Type"); ct != "application/zip" {
					t.Errorf("Content-Type = %q, want application/zip", ct)
				}
				if cl := rec.Header().Get("Content-Length"); cl != "" && cl != strconv.Itoa(len(body)) {
					t.Errorf("Content-Length = %q, want %d", cl, len(body))
				}
			})
		}
	}
}

func TestBackupDownloadOverTenMegabytesArrivesWhole(t *testing.T) {
	size := bodyLimit + 2<<20
	for _, app := range backupApps {
		t.Run(app.typ, func(t *testing.T) {
			body := zipLike(app.key, size)
			u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/zip")
				w.Header().Set("Content-Length", strconv.Itoa(len(body)))
				_, _ = w.Write(body)
			})
			e := newEnv(t, instance(app.typ, app.typ, u.URL, app.key))
			rec := e.raw(http.MethodGet, "/api/i/"+app.typ+"/backup/manual/big.zip")
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200", rec.Code)
			}
			if cl := rec.Header().Get("Content-Length"); cl != strconv.Itoa(size) {
				t.Errorf("Content-Length = %q, want %d", cl, size)
			}
			if rec.Body.Len() != size {
				t.Fatalf("body has %d bytes, want %d", rec.Body.Len(), size)
			}
			if !bytes.Equal(rec.Body.Bytes(), body) {
				t.Error("body differs from the original")
			}
			if got := rec.Header().Get("Content-Disposition"); got != `attachment; filename="big.zip"` {
				t.Errorf("Content-Disposition = %q", got)
			}
		})
	}
}

func TestOtherPathsGetNoAttachmentHeader(t *testing.T) {
	paths := []string{
		"api/v3/system/backup",
		"api/v1/system/backup",
		"api/v3/system/backup/7",
		"backup/manual/..%2fconfig.xml",
		"backup/manual/..%2Fconfig.xml",
		"backup/x.zip",
		"backup/manual/a/b.zip",
		"backup/manual/a%2fb.zip",
		"backup/manual/..",
		"backup/manual/",
		"backup/manual",
		"backup/other/x.zip",
		"backup/manual/x%22y.zip",
		"backup/manual/x%0d%0aSet-Cookie:a=b.zip",
		"backup/manual/x%0ay.zip",
		"backup/manual/x%20y.zip",
		"backup/manual/x;y.zip",
		"backup/manual/%C3%A4.zip",
		"backup/manual/x.zip/more",
		"backup/manual/x%C5%BF.zip",
		"backup/manual/x%E2%84%AA.zip",
		"foo/backup/manual/x.zip",
		"api/v3/backup/manual/x.zip",
		"api/v3/queue",
	}
	for _, app := range backupApps {
		for _, p := range paths {
			t.Run(app.typ+" "+p, func(t *testing.T) {
				u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
					w.Header().Set("Content-Type", "application/json")
					_, _ = w.Write([]byte(`[{"id":1,"name":"x.zip"}]`))
				})
				e := newEnv(t, instance(app.typ, app.typ, u.URL, app.key))
				rec := e.raw(http.MethodGet, "/api/i/"+app.typ+"/"+p)
				if got := rec.Header().Values("Content-Disposition"); len(got) != 0 {
					t.Errorf("status %d, Content-Disposition = %q, want none", rec.Code, got)
				}
			})
		}
	}
}

func TestBackupListStaysRedactedAndPlain(t *testing.T) {
	for _, app := range backupApps {
		t.Run(app.typ, func(t *testing.T) {
			u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`[{"id":1,"name":"x.zip","path":"/backup/manual/x.zip?` + hexKey + `","k":"` + app.key + `"}]`))
			})
			e := newEnv(t, instance(app.typ, app.typ, u.URL, app.key))
			version := "v3"
			if app.typ == "prowlarr" {
				version = "v1"
			}
			rec := e.raw(http.MethodGet, "/api/i/"+app.typ+"/api/"+version+"/system/backup")
			if rec.Header().Get("Content-Disposition") != "" {
				t.Errorf("Content-Disposition = %q, want none", rec.Header().Get("Content-Disposition"))
			}
			if app.typ == "prowlarr" && (strings.Contains(rec.Body.String(), app.key) || strings.Contains(rec.Body.String(), "0123456789abcdef0123456789abcdef")) {
				t.Errorf("Prowlarr list still carries key text: %s", rec.Body.String())
			}
		})
	}
}

func TestSABnzbdGetsNoAttachmentHeader(t *testing.T) {
	u := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("PK"))
	})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	for _, p := range []string{"backup/manual/x.zip", "api?mode=queue", "Backup/Update/x.zip"} {
		rec := e.raw(http.MethodGet, "/api/i/sab/"+p)
		if got := rec.Header().Values("Content-Disposition"); len(got) != 0 {
			t.Errorf("%s: Content-Disposition = %q, want none", p, got)
		}
	}
}
