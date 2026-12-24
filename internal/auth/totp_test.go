package auth

import (
	"crypto/sha256"
	"fmt"
	"os"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

func TestTOTPCodesMatchRFC6238(t *testing.T) {
	for at, want := range map[int64]string{59: "287082", 1111111109: "081804", 1111111111: "050471", 1234567890: "005924", 2000000000: "279037", 20000000000: "353130"} {
		if got := totpCode([]byte("12345678901234567890"), at/totpStep); got != want {
			t.Errorf("code at %d = %s, want %s", at, got, want)
		}
	}
}

func TestTOTPWindowIsOneStepAndEachCodeCountsOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		key := []byte("12345678901234567890")
		secret := base32Text.EncodeToString(key)
		now := time.Now().Unix() / totpStep
		for diff, want := range map[int64]bool{-2: false, -1: true, 0: true, 1: true, 2: false} {
			if _, ok := matchCode(secret, totpCode(key, now+diff), 0); ok != want {
				t.Errorf("code of step %+d accepted = %v, want %v", diff, ok, want)
			}
		}
		if _, ok := matchCode(secret, totpCode(key, now), now); ok {
			t.Error("a used code was accepted again")
		}
		if _, ok := matchCode(secret, totpCode(key, now-1), now); ok {
			t.Error("a code older than the last used one was accepted")
		}
		if c := totpCode(key, now); func() bool { _, ok := matchCode(secret, c[:3]+" "+c[3:], 0); return !ok }() {
			t.Error("a code with a space was rejected")
		}
		if _, ok := matchCode("", "", 0); ok {
			t.Error("an empty secret accepts a code")
		}
	})
}

const checkedQR = "290203c3e723c52a23e6465df9b8944bc77f2308de6681393fe1363658569798"

func TestQRCodewordsCarryTheTextAndValidParity(t *testing.T) {
	text := "otpauth://totp/arrhub?secret=" + strings.Repeat("A", 32) + "&issuer=arrhub"
	words := qrCodewords(text)
	if len(words) != qrData+qrParity {
		t.Fatalf("%d codewords, want %d", len(words), qrData+qrParity)
	}
	root := byte(1)
	for i := range qrParity {
		var sum byte
		for _, w := range words {
			sum = gfMul(sum, root) ^ w
		}
		if sum != 0 {
			t.Errorf("syndrome %d = %d, want 0", i, sum)
		}
		root = gfMul(root, 2)
	}
	if _, err := qrPath(strings.Repeat("x", qrCapacity+1)); err == nil {
		t.Error("a text over the capacity was accepted")
	}
	path, err := qrPath(text)
	if err != nil || !strings.HasPrefix(path, "M0 0h1v1h-1z") {
		t.Fatalf("path = %.40s, error %v", path, err)
	}
	if sum := fmt.Sprintf("%x", sha256.Sum256([]byte(path))); sum != checkedQR {
		t.Errorf("the QR code changed (%s): write it with ARRHUB_QR_OUT, read it with a phone, then update checkedQR", sum)
	}
	if f := os.Getenv("ARRHUB_QR_OUT"); f != "" {
		svg := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="410" height="410" viewBox="-4 -4 41 41"><path fill="#fff" d="M-4 -4h41v41h-41z"/><path d="%s"/></svg>`, path)
		if err := os.WriteFile(f, []byte(svg), 0o600); err != nil {
			t.Fatal(err)
		}
	}
}
