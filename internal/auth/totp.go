package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	totpStep   = 30
	secretSize = 20
)

var base32Text = base32.StdEncoding.WithPadding(base32.NoPadding)

func totpCode(key []byte, step int64) string {
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, step)
	sum := mac.Sum(nil)
	at := sum[len(sum)-1] & 0xf
	return fmt.Sprintf("%06d", binary.BigEndian.Uint32(sum[at:])&0x7fffffff%1000000)
}

func matchCode(secret, code string, after int64) (int64, bool) {
	key, err := base32Text.DecodeString(secret)
	if err != nil || secret == "" {
		return 0, false
	}
	code = strings.ReplaceAll(code, " ", "")
	now := time.Now().Unix() / totpStep
	for step := max(now-1, after+1); step <= now+1; step++ {
		if subtle.ConstantTimeCompare([]byte(totpCode(key, step)), []byte(code)) == 1 {
			return step, true
		}
	}
	return 0, false
}

func (a *Auth) useCode(code string) bool {
	secret := a.cfg.Auth().TOTPSecret
	a.mu.Lock()
	defer a.mu.Unlock()
	step, ok := matchCode(secret, code, a.lastStep)
	if ok {
		a.lastStep = step
	}
	return ok
}

func (a *Auth) startTOTP(w http.ResponseWriter, r *http.Request) {
	token, _, ok := a.confirmed(w, r)
	if !ok {
		return
	}
	key := make([]byte, secretSize)
	_, _ = rand.Read(key)
	secret := base32Text.EncodeToString(key)
	path, err := qrPath("otpauth://totp/arrhub?secret=" + secret + "&issuer=arrhub")
	if err != nil {
		a.fail(w, err)
		return
	}
	a.editSession(token, func(s *session) { s.secret = secret })
	respond.JSON(w, http.StatusOK, struct {
		Secret string `json:"secret"`
		QRPath string `json:"qrPath"`
		QRSize int    `json:"qrSize"`
	}{secret, path, qrSize})
}

func (a *Auth) confirmTOTP(w http.ResponseWriter, r *http.Request) {
	token, s, ok := a.confirmed(w, r)
	if !ok {
		return
	}
	var req struct {
		Code string `json:"code"`
	}
	if !respond.Decode(w, r, &req) {
		return
	}
	if s.secret == "" {
		respond.Error(w, http.StatusConflict, "no authenticator app is being set up, start with POST /api/auth/mfa/totp")
		return
	}
	var step int64
	if !a.check(w, r, func() (ok bool) { step, ok = matchCode(s.secret, req.Code, 0); return ok }, http.StatusForbidden, "wrong_code", wrongCode) {
		return
	}
	a.changeFactors(w, r, token, "authenticator app set up", func(cur *config.Auth) bool {
		cur.TOTPSecret = s.secret
		a.lastStep = step
		return true
	})
}

func (a *Auth) deleteTOTP(w http.ResponseWriter, r *http.Request) {
	token, _, ok := a.confirmed(w, r)
	if !ok {
		return
	}
	a.changeFactors(w, r, token, "authenticator app removed", func(cur *config.Auth) bool {
		cur.TOTPSecret = ""
		return true
	})
}
