package proxy_test

import (
	"net/http"
	"strings"
	"testing"
)

const nzbKey = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const downloadDirValue = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

func sabGeneralPage(apiKey, nzb string) string {
	return `        <input type="hidden" id="apikey" name="apikey" value="` + apiKey + `" />
                    <div class="field-pair">
                        <label class="config" for="apikey">API Key</label>
                        <button class="btn btn-default show_qrcode" title="API Key QR Code" rel="` + apiKey + `" ><span class="glyphicon glyphicon-qrcode"></span></button>
                    </div>
                    <div class="field-pair">
                        <label class="config" for="nzbkey">NZB Key</label>
                        <input type="text" id="nzbkey" value="` + nzb + `" readonly />
                        <button class="btn btn-default show_qrcode" title="API Key QR Code" rel="` + nzb + `" ><span class="glyphicon glyphicon-qrcode"></span></button>
                        <button class="btn btn-default generate_key" id="generate_new_nzbkey" title="Generate New Key"><span class="glyphicon glyphicon-repeat"></span></button>
                        <span class="desc">This key will allow 3rd party programs to add NZBs to SABnzbd.</span>
                    </div>
                    <input type="text" id="port" value="8080" />
                    <input type="text" id="download_dir" value="` + downloadDirValue + `" />
                    <a rel="tooltip" title="x">x</a>
`
}

func sabPage(t *testing.T, page string, secrets ...string) string {
	t.Helper()
	u := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(page))
	})
	e := newEnv(t, instance("sab", "sabnzbd", u.URL, sabKey))
	e.secrets = append(e.secrets, secrets...)
	rec := e.do(http.MethodGet, "/api/i/sab/config/general/", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	return rec.Body.String()
}

func TestSabnzbdGeneralPageHidesNzbKeyInFieldAndQrButton(t *testing.T) {
	got := sabPage(t, sabGeneralPage(sabKey, nzbKey), nzbKey)
	if strings.Contains(got, nzbKey) {
		t.Fatalf("page still contains the NZB key: %s", got)
	}
	for _, want := range []string{`id="nzbkey" value="(hidden)"`, `title="API Key QR Code" rel="(hidden)" ><span`} {
		if !strings.Contains(got, want) {
			t.Errorf("page lacks %q:\n%s", want, got)
		}
	}
	if n := strings.Count(got, `rel="(hidden)"`); n != 2 {
		t.Errorf("QR buttons with (hidden) = %d, want 2 (API key and NZB key)", n)
	}
}

func TestSabnzbdGeneralPageHidesNzbKeyWithOtherAttributeShapes(t *testing.T) {
	upper := strings.ToUpper(nzbKey)
	mixed := "AaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAa"
	cases := []struct{ name, tag, key string }{
		{"class between id and value", `<input type="text" id="nzbkey" class="x" value="` + nzbKey + `" readonly />`, nzbKey},
		{"value before id", `<input type="text" value="` + nzbKey + `" id="nzbkey" readonly />`, nzbKey},
		{"uppercase hex", `<input type="text" id="nzbkey" value="` + upper + `" readonly />`, upper},
		{"mixed case hex", `<input type="text" id="nzbkey" value="` + mixed + `" readonly />`, mixed},
		{"single quotes", `<input type='text' id='nzbkey' value='` + nzbKey + `' readonly />`, nzbKey},
		{"name instead of id", `<input type="text" name="nzbkey" value="` + nzbKey + `" />`, nzbKey},
		{"unquoted attribute values", `<input type=text id=nzbkey value=` + nzbKey + ` readonly>`, nzbKey},
		{"spaces around equals", `<input type="text" id = "nzbkey" value = "` + nzbKey + `" />`, nzbKey},
		{"uppercase tag and attributes", `<INPUT TYPE="text" ID="nzbkey" VALUE="` + nzbKey + `" />`, nzbKey},
		{"line break between attributes", "<input type=\"text\" id=\"nzbkey\"\n    value=\"" + nzbKey + "\" readonly />", nzbKey},
		{"qr button rel with single quotes", `<button class="btn show_qrcode" title="API Key QR Code" rel='` + nzbKey + `'></button>`, nzbKey},
		{"qr button rel before title", `<button rel="` + nzbKey + `" class="btn show_qrcode" title="API Key QR Code"></button>`, nzbKey},
		{"qr button rel uppercase", `<button class="btn show_qrcode" title="API Key QR Code" rel="` + upper + `"></button>`, upper},
		{"qr button without title", `<button class="show_qrcode" rel="` + nzbKey + `"></button>`, nzbKey},
		{"uppercase keyword", `<input type="text" ID="NZBKEY" value="` + nzbKey + `" />`, nzbKey},
		{"keyword with underscore", `<input type="text" name="nzb_key" value="` + nzbKey + `" />`, nzbKey},
		{"key of 16 hex", `<input type="text" id="nzbkey" value="0123456789abcdef" />`, "0123456789abcdef"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := sabPage(t, "<div>\n"+c.tag+"\n</div>\n", c.key)
			if strings.Contains(strings.ToLower(got), strings.ToLower(c.key)) {
				t.Errorf("answer still contains the key: %s", got)
			}
			if !strings.Contains(got, "(hidden)") {
				t.Errorf("answer has no placeholder: %s", got)
			}
		})
	}
}

func TestSabnzbdGeneralPageHidesUnknownApiKeyInQrButton(t *testing.T) {
	page := `<input type="hidden" id="apikey" name="apikey" value="` + sabKey + `" />
<button class="btn btn-default show_qrcode" title="API Key QR Code" rel="` + otherKey + `" ><span></span></button>
`
	got := sabPage(t, page, otherKey)
	if strings.Contains(got, otherKey) {
		t.Errorf("QR button still shows a key arrhub does not know: %s", got)
	}
	if !strings.Contains(got, `rel="(hidden)"`) {
		t.Errorf("QR button rel is not (hidden): %s", got)
	}
}

func TestSabnzbdGeneralPageHidesUnknownApiKeyInOwnField(t *testing.T) {
	page := `<input type="hidden" id="apikey" name="apikey" value="` + otherKey + `" />` + "\n"
	got := sabPage(t, page, otherKey)
	if strings.Contains(got, otherKey) {
		t.Errorf("apikey field still shows a key arrhub does not know: %s", got)
	}
}

func TestSabnzbdGeneralPageKeepsEverythingElse(t *testing.T) {
	got := sabPage(t, sabGeneralPage(sabKey, nzbKey))
	for _, want := range []string{
		`rel="tooltip"`,
		`value="8080"`,
		`id="generate_new_nzbkey"`,
		`<label class="config" for="nzbkey">NZB Key</label>`,
		`title="Generate New Key"`,
		`This key will allow 3rd party programs to add NZBs to SABnzbd.`,
		`id="download_dir" value="` + downloadDirValue + `"`,
		`type="hidden"`,
		`readonly`,
	} {
		if !strings.Contains(got, want) {
			t.Errorf("page lost %q:\n%s", want, got)
		}
	}
}

func TestSabnzbdGeneralPageKeepsValuesWithoutKey(t *testing.T) {
	page := `<input type="text" id="host" value="0.0.0.0" />
<input type="text" id="https_port" value="" />
<input type="text" id="nzbkey_label" value="NZB Key" />
<input type="text" id="download_dir" value="` + downloadDirValue + `" />
<button class="btn show_qrcode" rel="tooltip"></button>
`
	got := sabPage(t, page)
	if got != page {
		t.Errorf("page changed:\n got: %s\nwant: %s", got, page)
	}
}
