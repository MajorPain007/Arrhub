package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/respond"
)

const (
	clientLogName  = "clientlog.json"
	clientLogMax   = 200
	clientLogBody  = 16 << 10
	clientLogShown = 300
)

var (
	clientLogRate  = 30
	clientKinds    = []string{"guard", "error", "rejection", "request", "crash"}
	clientLimits   = map[string]int{"page": 300, "message": 2000, "stack": 8000}
	browserNames   = regexp.MustCompile(`(Edg|OPR|Firefox|Chrome|CriOS|FxiOS)/(\d+)`)
	safariVersion  = regexp.MustCompile(`Version/(\d+).*Safari/`)
	browserLabels  = map[string]string{"Edg": "Edge", "OPR": "Opera", "CriOS": "Chrome", "FxiOS": "Firefox"}
	browserSystems = []struct{ mark, name string }{{"iPhone", "iOS"}, {"iPad", "iPadOS"}, {"Android", "Android"}, {"Windows", "Windows"}, {"Mac OS X", "macOS"}, {"CrOS", "ChromeOS"}, {"Linux", "Linux"}}
)

type clientEntry struct {
	Kind    string    `json:"kind"`
	Page    string    `json:"page"`
	Message string    `json:"message"`
	Stack   string    `json:"stack"`
	Version string    `json:"version"`
	Browser string    `json:"browser"`
	Count   int       `json:"count"`
	First   time.Time `json:"first"`
	Last    time.Time `json:"last"`
}

type clientLog struct {
	mu      sync.Mutex
	path    string
	entries []clientEntry
	minute  int64
	sent    map[string]int
}

func (a *api) openClientLog() {
	l := &a.clientLog
	l.path = filepath.Join(a.cfg.Dir, clientLogName)
	b, err := os.ReadFile(l.path)
	if errors.Is(err, fs.ErrNotExist) {
		return
	}
	if err == nil {
		err = json.Unmarshal(b, &l.entries)
	}
	if err != nil {
		l.entries = nil
		a.log.Warn("browser error log unreadable, starting empty; it is rewritten with the next browser error", "file", l.path, "error", err)
	}
	l.entries = l.entries[max(0, len(l.entries)-clientLogMax):]
}

func (a *api) listClientLog(w http.ResponseWriter, r *http.Request) {
	if auth.ReadOnly(r) {
		respond.Error(w, http.StatusForbidden, "read token: the browser error log needs a login or a token with full access")
		return
	}
	l := &a.clientLog
	l.mu.Lock()
	out := slices.Clone(l.entries)
	l.mu.Unlock()
	slices.Reverse(out)
	respond.JSON(w, http.StatusOK, struct {
		Entries []clientEntry `json:"entries"`
	}{append([]clientEntry{}, out...)})
}

func (a *api) clearClientLog(w http.ResponseWriter, r *http.Request) {
	l := &a.clientLog
	l.mu.Lock()
	defer l.mu.Unlock()
	if err := os.Remove(l.path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		a.log.Error("cannot delete the browser error log", "file", l.path, "error", err)
		respond.Error(w, http.StatusInternalServerError, fmt.Sprintf("cannot delete %s: %v", l.path, err))
		return
	}
	l.entries = nil
	a.log.Info("browser error log cleared", "user", auth.User(r))
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) addClientLog(w http.ResponseWriter, r *http.Request) {
	var in map[string]string
	r.Body = http.MaxBytesReader(w, r.Body, clientLogBody)
	if !respond.Decode(w, r, &in) {
		return
	}
	if msg := checkClientEntry(in); msg != "" {
		respond.Error(w, http.StatusBadRequest, msg)
		return
	}
	l := &a.clientLog
	now := time.Now().UTC().Truncate(time.Second)
	sender := a.sender(r)
	l.mu.Lock()
	defer l.mu.Unlock()
	if m := now.Unix() / 60; m != l.minute {
		l.minute, l.sent = m, map[string]int{}
	}
	if l.sent[sender] >= clientLogRate {
		a.log.Warn("browser error dropped, too many from this address in one minute", "client", sender, "limit", clientLogRate)
		respond.Error(w, http.StatusTooManyRequests, fmt.Sprintf("more than %d browser errors in one minute from this address, try again later", clientLogRate))
		return
	}
	l.sent[sender]++
	e := clientEntry{Kind: in["kind"], Page: a.proxy.Redact(in["page"]), Message: a.proxy.Redact(in["message"]), Stack: a.proxy.Redact(in["stack"]), Version: a.version, Browser: browserOf(r.UserAgent()), Count: 1, First: now, Last: now}
	if i := slices.IndexFunc(l.entries, e.same); i >= 0 {
		e.Count, e.First = l.entries[i].Count+1, l.entries[i].First
		l.entries = slices.Delete(l.entries, i, i+1)
	}
	l.entries = append(l.entries, e)
	l.entries = l.entries[max(0, len(l.entries)-clientLogMax):]
	a.log.Warn("browser error", "kind", e.Kind, "page", e.Page, "message", shorten(e.Message), "browser", e.Browser, "count", e.Count, "user", auth.User(r))
	b, err := json.Marshal(l.entries)
	if err == nil {
		err = config.WriteAtomic(l.path, b)
	}
	if err != nil {
		a.log.Error("cannot write the browser error log, the entry stays in memory until restart; check that the config directory is writable", "file", l.path, "error", err)
	}
	w.WriteHeader(http.StatusNoContent)
}

func checkClientEntry(in map[string]string) string {
	if !slices.Contains(clientKinds, in["kind"]) {
		return "kind must be one of " + strings.Join(clientKinds, ", ")
	}
	if in["message"] == "" {
		return "message is missing"
	}
	for field, limit := range clientLimits {
		if utf8.RuneCountInString(in[field]) > limit {
			return fmt.Sprintf("%s is longer than %d characters", field, limit)
		}
	}
	return ""
}

func (e clientEntry) same(o clientEntry) bool {
	return e.Kind == o.Kind && e.Page == o.Page && e.Message == o.Message && e.Stack == o.Stack && e.Version == o.Version && e.Browser == o.Browser
}

func shorten(s string) string {
	if utf8.RuneCountInString(s) <= clientLogShown {
		return s
	}
	return string([]rune(s)[:clientLogShown]) + "…"
}

func browserOf(ua string) string {
	name := ""
	if m := browserNames.FindAllStringSubmatch(ua, -1); m != nil {
		pick := m[0]
		for _, c := range m {
			if c[1] != "Chrome" {
				pick = c
				break
			}
		}
		name = pick[1] + " " + pick[2]
		if label, ok := browserLabels[pick[1]]; ok {
			name = label + " " + pick[2]
		}
	} else if m := safariVersion.FindStringSubmatch(ua); m != nil {
		name = "Safari " + m[1]
	}
	for _, s := range browserSystems {
		if strings.Contains(ua, s.mark) {
			return strings.TrimPrefix(name+" / "+s.name, " / ")
		}
	}
	return name
}
