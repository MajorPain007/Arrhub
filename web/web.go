package web

import (
	"embed"
	"io/fs"
	"log/slog"
	"net/http"
	"strings"
)

const notBuilt = "arrhub: the web interface is not built; run \"npm ci && npm run build\" in web/ and build arrhub again"

//go:embed all:dist
var files embed.FS

func Handler(log *slog.Logger) http.Handler {
	return handler(files, log)
}

func handler(fsys fs.FS, log *slog.Logger) http.Handler {
	ui, err := fs.Sub(fsys, "dist/ui")
	if err == nil {
		_, err = fs.Stat(ui, "index.html")
	}
	if err != nil {
		log.Warn(notBuilt)
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			http.Error(w, notBuilt, http.StatusServiceUnavailable)
		})
	}
	files := http.FileServerFS(ui)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
			return
		}
		if name := strings.Trim(r.URL.Path, "/"); name != "" {
			if fi, err := fs.Stat(ui, name); err == nil && fi.IsDir() {
				http.NotFound(w, r)
				return
			}
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
}
