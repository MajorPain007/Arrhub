package proxy

import (
	"bytes"
	"encoding/json"
	"io"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"unicode"

	"github.com/MajorPain007/arrhub/internal/config"
)

const sabHiddenNames = `prowl_apikey|pushover_token|pushover_userkey|pushbullet_apikey|apprise_urls|apprise_target_[a-z_]+|email_pwd|socks5_proxy_url`

const sabPlaceholder = "(hidden)"

const (
	sabMailRetype   = "the SMTP server or account differs from the saved one: enter the email password again, arrhub sends the saved password only to the saved server and account"
	sabServerRetype = "the host, port, SSL or username differs from the saved server: enter the password again, arrhub sends the saved password only to the saved host, port, SSL and username"
)

var sabTargetFields = []string{"section", "keyword", "name", "value", "server", "host", "port", "ssl", "username", "password", "email_server", "email_account", "email_pwd"}

var (
	sabSecretJSON = regexp.MustCompile(`(?i)("(?:` + sabHiddenNames + `)"\s*:\s*)"(?:[^"\\]|\\.)+"`)
	sabSecretXML  = regexp.MustCompile(`(?i)<((?:` + sabHiddenNames + `))>[^<]+</`)
	sabURIItems   = regexp.MustCompile(`(?is)(<uri>)((?:\s*<item>[^<]*</item>)+\s*)(</uri>)`)
	sabFeedCell   = regexp.MustCompile(`(?is)(<td\b[^>]*>\s*<div>)(https?://[^<]+)(</div>)`)
	sabSecretTag  = regexp.MustCompile(`(?i)<[^<>]*\b(?:id|name)\s*=\s*["']?((?:` + sabHiddenNames + `))["'\s/>][^<>]*>`)
	sabURITag     = regexp.MustCompile(`(?i)<[^<>]*\b(?:id|name)\s*=\s*["']?uri["'\s/>][^<>]*>`)
	sabTagValue   = regexp.MustCompile(`(?i)(\bvalue\s*=\s*)(?:"[^"]+"|'[^']+'|[^\s"'>/][^\s>]*)`)
	sabFeedURI    = regexp.MustCompile(`(?i)("uri"\s*:\s*)(\[(?:\s*"(?:[^"\\]|\\.)*"\s*,?)*\s*\]|"(?:[^"\\]|\\.)*")`)
	sabURIElement = regexp.MustCompile(`(?i)(<uri>)([^<]+)(</uri>)`)
	sabSecretName = regexp.MustCompile(`^(?:` + sabHiddenNames + `)$`)
	sabLocked     = map[string]bool{
		"host": true, "port": true, "https_port": true, "enable_https": true, "https_cert": true, "https_key": true,
		"https_chain": true, "api_key": true, "nzb_key": true, "username": true, "password": true, "url_base": true,
		"host_whitelist": true, "local_ranges": true, "inet_exposure": true, "disable_api_key": true,
	}
	sabFixed = map[string]bool{"api_key": true, "nzb_key": true, "local_ranges": true, "inet_exposure": true, "disable_api_key": true}
)

func hideSab(b []byte) []byte {
	b = sabSecretJSON.ReplaceAll(b, []byte(`${1}"`+sabPlaceholder+`"`))
	b = sabSecretXML.ReplaceAllFunc(b, func(m []byte) []byte {
		name := string(m[1:bytes.IndexByte(m, '>')])
		if strings.HasSuffix(strings.ToLower(name), "_enable") {
			return m
		}
		return []byte("<" + name + ">" + sabPlaceholder + "</")
	})
	b = sabSecretTag.ReplaceAllFunc(b, func(tag []byte) []byte {
		if strings.HasSuffix(strings.ToLower(string(sabSecretTag.FindSubmatch(tag)[1])), "_enable") {
			return tag
		}
		return sabTagValue.ReplaceAll(tag, []byte(`${1}"`+sabPlaceholder+`"`))
	})
	b = sabURITag.ReplaceAllFunc(b, func(tag []byte) []byte {
		return sabTagValue.ReplaceAllFunc(tag, func(v []byte) []byte {
			if bytes.Equal(hideURLs(v), v) {
				return v
			}
			return sabTagValue.ReplaceAll(v, []byte(`${1}"`+sabPlaceholder+`"`))
		})
	})
	b = sabURIElement.ReplaceAllFunc(b, func(m []byte) []byte {
		if bytes.Equal(hideURLs(m), m) {
			return m
		}
		return []byte("<uri>" + sabPlaceholder + "</uri>")
	})
	b = sabURIItems.ReplaceAllFunc(b, func(m []byte) []byte {
		if bytes.Equal(hideURLs(m), m) {
			return m
		}
		return []byte("<uri><item>" + sabPlaceholder + "</item></uri>")
	})
	b = sabFeedCell.ReplaceAllFunc(b, func(m []byte) []byte {
		parts := sabFeedCell.FindSubmatch(m)
		if bytes.Equal(hideURLs(parts[2]), parts[2]) {
			return m
		}
		return slices.Concat(parts[1], []byte(sabPlaceholder), parts[3])
	})
	return sabFeedURI.ReplaceAllFunc(b, func(m []byte) []byte {
		parts := sabFeedURI.FindSubmatch(m)
		if bytes.Equal(hideURLs(parts[2]), parts[2]) {
			return m
		}
		hidden := `"` + sabPlaceholder + `"`
		if parts[2][0] == '[' {
			hidden = "[" + hidden + "]"
		}
		return append(slices.Clone(parts[1]), hidden...)
	})
}

var sabReadModes = []string{"queue", "history", "get_config", "get_cats", "get_scripts", "get_files", "version", "auth", "warnings", "status", "fullstatus", "server_stats", "showlog", "eval_sort"}

func sabReads(rest, query string) bool {
	switch lower(rest) {
	case "/config", "/config/rss", "/config/special":
		return true
	case "/api":
		form, _ := url.ParseQuery(strings.ReplaceAll(query, ";", "&"))
		modes := formValues(form, "mode")
		return len(modes) > 0 && len(formValues(form, "name")) == 0 && !slices.ContainsFunc(modes, func(m string) bool {
			return !slices.Contains(sabReadModes, strings.ToLower(strings.TrimSpace(m)))
		})
	}
	return false
}

func formValues(form url.Values, name string) []string {
	var out []string
	for k, v := range form {
		if strings.EqualFold(k, name) {
			out = append(out, v...)
		}
	}
	return out
}

func hasValue(form url.Values, name, want string) bool {
	return slices.ContainsFunc(formValues(form, name), func(v string) bool { return strings.EqualFold(strings.TrimSpace(v), want) })
}

func sabLockedField(form url.Values, page bool, locked map[string]bool) string {
	for k := range form {
		if page && sabLocked[strings.ToLower(strings.TrimSpace(k))] {
			return strings.TrimSpace(k)
		}
	}
	for _, k := range formValues(form, "keyword") {
		if k = strings.ToLower(strings.TrimSpace(k)); k == "api_key" || k == "nzb_key" {
			return k
		}
	}
	set := hasValue(form, "mode", "set_config")
	reset := hasValue(form, "mode", "set_config_default")
	if !reset && (!set || !hasValue(form, "section", "misc")) {
		return ""
	}
	for _, k := range formValues(form, "keyword") {
		if locked[strings.ToLower(strings.TrimSpace(k))] {
			return strings.TrimSpace(k)
		}
	}
	return ""
}

func (p *Proxy) sabCheck(r *http.Request, in config.Instance, form url.Values, page bool) (int, string) {
	if ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); page && ct != "application/x-www-form-urlencoded" {
		return http.StatusBadRequest, "the Special page of SABnzbd takes only a plain form (application/x-www-form-urlencoded)"
	}
	if field := sabLockedField(form, page, sabFixed); field != "" {
		return http.StatusForbidden, "the SABnzbd setting " + field + " cannot be changed through arrhub: change it in the app itself (SABnzbd)"
	}
	if field := sabLockedField(form, page, sabLocked); field != "" && !confirmed(r) {
		return http.StatusForbidden, "the SABnzbd setting " + field + riskyRefused
	}
	if status, msg := p.sabTarget(r, in, form); status != 0 {
		return status, msg
	}
	test := slices.ContainsFunc(formValues(form, "mode"), func(m string) bool { return strings.HasPrefix(strings.ToLower(strings.TrimSpace(m)), "test_") })
	if !test && !hasValue(form, "mode", "set_config") {
		return 0, ""
	}
	var held []string
	for k, v := range form {
		if (!test || sabSecretName.MatchString(k)) && slices.ContainsFunc(v, func(s string) bool { return strings.TrimSpace(s) == sabPlaceholder }) {
			held = append(held, k)
		}
	}
	if len(held) == 0 {
		return 0, ""
	}
	return p.restoreSaved(r, in, form, held, test)
}

func (p *Proxy) restoreSaved(r *http.Request, in config.Instance, form url.Values, held []string, test bool) (int, string) {
	if len(form["section"]) > 1 || len(form["keyword"]) > 1 || len(form["name"]) > 1 {
		return http.StatusBadRequest, "section, keyword and name may be given once each"
	}
	section := first(form["section"])
	keyword := first(form["keyword"])
	if keyword == "" {
		keyword = first(form["name"])
	}
	if test {
		section = ""
	}
	stored, status, msg := p.savedConfig(r, in, section)
	if status != 0 {
		return status, msg
	}
	for _, k := range held {
		value, ok := savedValue(stored[section], keyword, k)
		if test {
			value, ok = savedAnywhere(stored, k)
		}
		if !ok {
			return http.StatusBadRequest, "the saved value of " + k + " is not known any more: enter it again"
		}
		form[k] = []string{value}
	}
	sendForm(r, form)
	return 0, ""
}

func sendForm(r *http.Request, form url.Values) {
	for k := range form {
		if strings.EqualFold(k, "apikey") {
			delete(form, k)
		}
	}
	encoded := form.Encode()
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		r.URL.RawQuery = encoded
		return
	}
	r.URL.RawQuery = ""
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	r.Body = io.NopCloser(strings.NewReader(encoded))
	r.ContentLength = int64(len(encoded))
}

func (p *Proxy) savedConfig(r *http.Request, in config.Instance, section string) (map[string]json.RawMessage, int, string) {
	query := "mode=get_config&output=json"
	if section != "" {
		query += "&section=" + url.QueryEscape(section)
	}
	resp, err := p.Get(r.Context(), in, "api", query)
	if err != nil {
		p.log.Warn("saved value lookup failed", "instance", in.ID, "error", err)
		return nil, http.StatusBadGateway, in.ID + " unreachable: " + Explain(err)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody+1))
	_ = resp.Body.Close()
	var stored struct {
		Config map[string]json.RawMessage `json:"config"`
	}
	if err != nil || resp.StatusCode != http.StatusOK || len(body) > maxBody || json.Unmarshal(body, &stored) != nil {
		return nil, http.StatusBadGateway, "the saved values of " + in.ID + " could not be read, nothing was changed"
	}
	return stored.Config, 0, ""
}

func masked(v string) bool {
	v = strings.TrimSpace(v)
	return v == sabPlaceholder || v != "" && strings.Trim(v, "*") == ""
}

func same(a string, b json.RawMessage) bool {
	s, _ := text(b)
	return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(s))
}

func saved(raw json.RawMessage) bool {
	s, _ := text(raw)
	return s != ""
}

func (p *Proxy) sabTarget(r *http.Request, in config.Instance, form url.Values) (int, string) {
	mailTest := hasValue(form, "mode", "test_email")
	mailSet := hasValue(form, "mode", "set_config") && hasValue(form, "section", "misc") && (hasValue(form, "keyword", "email_server") || hasValue(form, "keyword", "email_account"))
	serverTest := hasValue(form, "mode", "config") && hasValue(form, "name", "test_server")
	serverSet := hasValue(form, "mode", "set_config") && hasValue(form, "section", "servers") && (form.Has("host") || form.Has("username"))
	if !mailTest && !mailSet && !serverTest && !serverSet {
		return 0, ""
	}
	for _, k := range sabTargetFields {
		values := formValues(form, k)
		if len(values) > 1 {
			return http.StatusBadRequest, k + " may be given once"
		}
		if strings.ContainsFunc(first(values), unicode.IsControl) {
			return http.StatusBadRequest, k + " must not contain control characters"
		}
	}
	if mailTest && !masked(first(form["email_pwd"])) || serverTest && !masked(first(form["password"])) {
		return 0, ""
	}
	section := "misc"
	if serverTest || serverSet {
		section = "servers"
	}
	stored, status, msg := p.savedConfig(r, in, section)
	if status != 0 {
		return status, msg
	}
	var misc map[string]json.RawMessage
	var servers []map[string]json.RawMessage
	_ = json.Unmarshal(stored["misc"], &misc)
	_ = json.Unmarshal(stored["servers"], &servers)
	switch {
	case mailTest && (!same(first(form["email_server"]), misc["email_server"]) || !same(first(form["email_account"]), misc["email_account"])):
		return http.StatusBadRequest, sabMailRetype
	case mailSet && saved(misc["email_pwd"]) && !same(first(form["value"]), misc[strings.ToLower(first(formValues(form, "keyword")))]):
		return http.StatusBadRequest, sabMailRetype
	}
	name := first(form["server"])
	if serverSet {
		name = first(form["keyword"])
		if name == "" {
			name = first(form["name"])
		}
	}
	known := false
	for _, s := range servers {
		if !same(name, s["name"]) {
			continue
		}
		known = true
		moved := false
		for _, k := range []string{"host", "port", "ssl", "username"} {
			if v, ok := form[k]; (serverTest || ok) && !same(first(v), s[k]) {
				moved = true
			}
		}
		pw, typed := form["password"]
		if moved && saved(s["password"]) && (!typed || masked(first(pw))) {
			return http.StatusBadRequest, sabServerRetype
		}
	}
	if serverTest && !known {
		return http.StatusBadRequest, sabServerRetype
	}
	return 0, ""
}

func savedAnywhere(sections map[string]json.RawMessage, key string) (string, bool) {
	for _, section := range sections {
		var dict map[string]json.RawMessage
		if json.Unmarshal(section, &dict) == nil {
			if raw, ok := dict[key]; ok {
				return text(raw)
			}
		}
	}
	return "", false
}

func first(v []string) string {
	if len(v) == 0 {
		return ""
	}
	return strings.TrimSpace(v[0])
}

func savedValue(section json.RawMessage, keyword, param string) (string, bool) {
	var dict map[string]json.RawMessage
	if json.Unmarshal(section, &dict) == nil {
		key := param
		if param == "value" {
			key = keyword
		}
		return text(dict[key])
	}
	var list []map[string]json.RawMessage
	if json.Unmarshal(section, &list) != nil {
		return "", false
	}
	for _, item := range list {
		if name, _ := text(item["name"]); strings.EqualFold(name, keyword) {
			return text(item[param])
		}
	}
	return "", false
}

func text(raw json.RawMessage) (string, bool) {
	if len(raw) == 0 {
		return "", false
	}
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return s, true
	}
	var list []string
	if json.Unmarshal(raw, &list) == nil && len(list) > 0 {
		if len(list) == 1 {
			return list[0], true
		}
		return strings.Join(list, ","), true
	}
	if raw[0] == '{' || raw[0] == '[' || bytes.Equal(raw, []byte("null")) {
		return "", false
	}
	return string(raw), true
}
