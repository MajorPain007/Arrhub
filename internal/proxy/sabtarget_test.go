package proxy_test

import (
	"net/http"
	"strings"
	"testing"
)

const sabTargetStore = `{"config":{"misc":{"email_server":"smtp.home.example:587","email_account":"me@home.example","email_pwd":"**********"},"servers":[{"name":"news","host":"news.provider.example","port":563,"ssl":1,"username":"reader","password":"**********"},{"name":"open","host":"free.example","username":"","password":""}]}}`

func sabTargetCall(t *testing.T, store, method, target, body string) (int, string, []seen) {
	t.Helper()
	u := sabStoreUpstream(t, sabStore{config: store})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	r := e.do(method, target, strings.NewReader(body), withHeader("Content-Type", "application/x-www-form-urlencoded"))
	return r.Code, r.Body.String(), sabSetUpstream(u)
}

func TestSabnzbdMailTestWithSavedPasswordGoesOnlyToTheSavedServer(t *testing.T) {
	cases := []struct {
		name, query string
		want        int
	}{
		{"same server and account", "mode=test_email&email_server=smtp.home.example:587&email_account=me@home.example&email_pwd=**********&email_to=x@y.example", http.StatusOK},
		{"same in other case and spaces", "mode=test_email&email_server=%20SMTP.home.example:587&email_account=ME@home.example&email_pwd=**********", http.StatusOK},
		{"other server", "mode=test_email&email_server=smtp.evil.example:587&email_account=me@home.example&email_pwd=**********", http.StatusBadRequest},
		{"other port", "mode=test_email&email_server=smtp.home.example:25&email_account=me@home.example&email_pwd=**********", http.StatusBadRequest},
		{"other account", "mode=test_email&email_server=smtp.home.example:587&email_account=you@evil.example&email_pwd=**********", http.StatusBadRequest},
		{"placeholder", "mode=test_email&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=(hidden)", http.StatusBadRequest},
		{"fewer stars", "mode=test_email&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=***", http.StatusBadRequest},
		{"stars with spaces", "mode=test_email&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=%20***%20", http.StatusBadRequest},
		{"server missing", "mode=test_email&email_account=me@home.example&email_pwd=**********", http.StatusBadRequest},
		{"mode in capitals", "mode=TEST_EMAIL&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=**********", http.StatusBadRequest},
		{"control character in the password", "mode=test_email&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=%1C**********", http.StatusBadRequest},
		{"server twice", "mode=test_email&email_server=smtp.home.example:587&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=**********", http.StatusBadRequest},
		{"typed password to another server", "mode=test_email&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=typed-new", http.StatusOK},
		{"no password to another server", "mode=test_email&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=", http.StatusOK},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			code, body, sent := sabTargetCall(t, sabTargetStore, http.MethodGet, "/api/i/sab/api?output=json&"+c.query, "")
			if code != c.want {
				t.Fatalf("status = %d, want %d: %s", code, c.want, body)
			}
			if c.want == http.StatusBadRequest {
				if len(sent) != 0 {
					t.Errorf("test reached SABnzbd %d times, want 0", len(sent))
				}
				if !strings.Contains(body, "password again") && !strings.Contains(body, "once") && !strings.Contains(body, "control characters") {
					t.Errorf("answer does not say what to do: %s", body)
				}
			}
		})
	}
	t.Run("post body", func(t *testing.T) {
		code, _, sent := sabTargetCall(t, sabTargetStore, http.MethodPost, "/api/i/sab/api?output=json", "mode=test_email&email_server=smtp.evil.example&email_account=me@home.example&email_pwd=**********")
		if code != http.StatusBadRequest || len(sent) != 0 {
			t.Errorf("status = %d, sent = %d, want 400 and nothing sent", code, len(sent))
		}
	})
}

func TestSabnzbdMailTargetChangeNeedsTheSavedPasswordGone(t *testing.T) {
	cases := []struct {
		name, store, query string
		want               int
	}{
		{"other server", sabTargetStore, "mode=set_config&section=misc&keyword=email_server&value=smtp.evil.example", http.StatusBadRequest},
		{"other account", sabTargetStore, "mode=set_config&section=misc&keyword=email_account&value=you@evil.example", http.StatusBadRequest},
		{"keyword in capitals", sabTargetStore, "mode=set_config&section=MISC&keyword=Email_Server&value=smtp.evil.example", http.StatusBadRequest},
		{"same server", sabTargetStore, "mode=set_config&section=misc&keyword=email_server&value=smtp.home.example:587", http.StatusOK},
		{"other server without saved password", strings.Replace(sabTargetStore, `"email_pwd":"**********"`, `"email_pwd":""`, 1), "mode=set_config&section=misc&keyword=email_server&value=smtp.new.example", http.StatusOK},
		{"other field", sabTargetStore, "mode=set_config&section=misc&keyword=email_to&value=else@where.example", http.StatusOK},
		{"clear the password", sabTargetStore, "mode=set_config&section=misc&keyword=email_pwd&value=", http.StatusOK},
		{"value twice", sabTargetStore, "mode=set_config&section=misc&keyword=email_server&value=smtp.home.example:587&value=smtp.evil.example", http.StatusBadRequest},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			code, body, sent := sabTargetCall(t, c.store, http.MethodGet, "/api/i/sab/api?output=json&"+c.query, "")
			if code != c.want {
				t.Fatalf("status = %d, want %d: %s", code, c.want, body)
			}
			if c.want == http.StatusBadRequest && len(sent) != 0 {
				t.Errorf("change reached SABnzbd %d times, want 0", len(sent))
			}
		})
	}
}

func TestSabnzbdNewsServerPasswordGoesOnlyToTheSavedHost(t *testing.T) {
	cases := []struct {
		name, query string
		want        int
	}{
		{"test same host", "mode=config&name=test_server&server=news&host=news.provider.example&port=563&ssl=1&username=reader&password=**********", http.StatusOK},
		{"test host in capitals", "mode=config&name=test_server&server=news&host=NEWS.provider.example&port=563&ssl=1&username=reader&password=**********", http.StatusOK},
		{"test other port", "mode=config&name=test_server&server=news&host=news.provider.example&port=119&ssl=1&username=reader&password=**********", http.StatusBadRequest},
		{"test without ssl", "mode=config&name=test_server&server=news&host=news.provider.example&port=563&ssl=0&username=reader&password=**********", http.StatusBadRequest},
		{"test without port", "mode=config&name=test_server&server=news&host=news.provider.example&ssl=1&username=reader&password=**********", http.StatusBadRequest},
		{"save other port without password", "mode=set_config&section=servers&name=news&host=news.provider.example&port=8119&username=reader", http.StatusBadRequest},
		{"test other host", "mode=config&name=test_server&server=news&host=news.evil.example&port=563&username=reader&password=**********", http.StatusBadRequest},
		{"test other user", "mode=config&name=test_server&server=news&host=news.provider.example&username=other&password=**********", http.StatusBadRequest},
		{"test server name in capitals", "mode=config&name=test_server&server=NEWS&host=news.evil.example&username=reader&password=**********", http.StatusBadRequest},
		{"test typed password", "mode=config&name=test_server&server=news&host=news.evil.example&username=reader&password=typed", http.StatusOK},
		{"test unknown server", "mode=config&name=test_server&server=fresh&host=news.evil.example&username=reader&password=**********", http.StatusBadRequest},
		{"test new server without password", "mode=config&name=test_server&server=&host=news.evil.example&username=reader&password=", http.StatusOK},
		{"test control character before the stars", "mode=config&name=test_server&server=news&host=news.evil.example&username=reader&password=%1C**********", http.StatusBadRequest},
		{"test control character after the stars", "mode=config&name=test_server&server=news&host=news.evil.example&username=reader&password=**********%1F", http.StatusBadRequest},
		{"test control character in the server name", "mode=config&name=test_server&server=%1Cnews&host=news.evil.example&username=reader&password=**********", http.StatusBadRequest},
		{"test control character in the host", "mode=config&name=test_server&server=news&host=news.provider.example%1D&username=reader&password=**********", http.StatusBadRequest},
		{"save control character in the password", "mode=set_config&section=servers&name=news&host=news.evil.example&username=reader&password=%1E**********", http.StatusBadRequest},
		{"test server without saved password to another host", "mode=config&name=test_server&server=open&host=elsewhere.example&username=&password=**********", http.StatusOK},
		{"test host twice", "mode=config&name=test_server&server=news&host=news.provider.example&host=news.evil.example&username=reader&password=**********", http.StatusBadRequest},
		{"save other host without password", "mode=set_config&section=servers&name=news&host=news.evil.example&username=reader", http.StatusBadRequest},
		{"save other host with stars", "mode=set_config&section=servers&name=news&host=news.evil.example&username=reader&password=**********", http.StatusBadRequest},
		{"save other host with placeholder", "mode=set_config&section=servers&name=news&host=news.evil.example&username=reader&password=(hidden)", http.StatusBadRequest},
		{"save other user by keyword", "mode=set_config&section=servers&keyword=news&username=other", http.StatusBadRequest},
		{"save other host with typed password", "mode=set_config&section=servers&name=news&host=news.evil.example&username=reader&password=typed", http.StatusOK},
		{"save other host clearing the password", "mode=set_config&section=servers&name=news&host=news.evil.example&username=reader&password=", http.StatusOK},
		{"save same host", "mode=set_config&section=servers&name=news&host=news.provider.example&port=563&ssl=1&username=reader&connections=20", http.StatusOK},
		{"save without host", "mode=set_config&section=servers&name=news&connections=20", http.StatusOK},
		{"save server without password", "mode=set_config&section=servers&name=open&host=elsewhere.example", http.StatusOK},
		{"save new server", "mode=set_config&section=servers&name=fresh&host=news.evil.example&password=**********", http.StatusOK},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			code, body, sent := sabTargetCall(t, sabTargetStore, http.MethodGet, "/api/i/sab/api?output=json&"+c.query, "")
			if code != c.want {
				t.Fatalf("status = %d, want %d: %s", code, c.want, body)
			}
			if c.want == http.StatusBadRequest {
				if len(sent) != 0 {
					t.Errorf("request reached SABnzbd %d times, want 0", len(sent))
				}
				if !strings.Contains(body, "password again") && !strings.Contains(body, "once") && !strings.Contains(body, "control characters") {
					t.Errorf("answer does not say what to do: %s", body)
				}
			}
		})
	}
}

func TestSabnzbdTargetCheckFailsClosedWhenSavedValuesAreUnknown(t *testing.T) {
	for _, query := range []string{
		"mode=test_email&email_server=smtp.evil.example&email_pwd=**********",
		"mode=set_config&section=misc&keyword=email_server&value=smtp.evil.example",
		"mode=config&name=test_server&server=news&host=news.evil.example&password=**********",
		"mode=set_config&section=servers&name=news&host=news.evil.example",
	} {
		t.Run(query, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: "not json", status: http.StatusInternalServerError})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			rec := e.do(http.MethodGet, "/api/i/sab/api?output=json&"+query, nil)
			if rec.Code != http.StatusBadGateway {
				t.Errorf("status = %d, want 502", rec.Code)
			}
			if n := len(sabSetUpstream(u)); n != 0 {
				t.Errorf("request reached SABnzbd %d times, want 0", n)
			}
		})
	}
}

func TestSabnzbdFormsThatKeepAPasswordForANewServerAreRejected(t *testing.T) {
	for _, target := range []string{
		"/api/i/sab/config/server/saveServer?server=news&host=news.evil.example&password=**********",
		"/api/i/sab/config/server/addServer?host=news.evil.example",
		"/api/i/sab/config/notify/saveNotify?email_server=smtp.evil.example&email_pwd=**********",
		"/api/i/sab/Config/Notify/SAVENOTIFY",
		"/api/i/sab/wizard/two?server=news&host=news.evil.example&password=**********",
		"/api/i/sab/WIZARD/",
	} {
		t.Run(target, func(t *testing.T) {
			u := sabStoreUpstream(t, sabStore{config: sabTargetStore})
			e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
			if rec := e.do(http.MethodPost, target, nil); rec.Code != http.StatusForbidden {
				t.Errorf("status = %d, want 403", rec.Code)
			}
			if u.count() != 0 {
				t.Errorf("upstream requests = %d, want 0", u.count())
			}
		})
	}
}
