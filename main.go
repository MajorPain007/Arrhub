package main

import (
	"cmp"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"strconv"
	"time"
	_ "time/tzdata"

	"github.com/MajorPain007/arrhub/internal/api"
	"github.com/MajorPain007/arrhub/internal/auth"
	"github.com/MajorPain007/arrhub/internal/config"
	"github.com/MajorPain007/arrhub/internal/proxy"
	"github.com/MajorPain007/arrhub/internal/respond"
	"github.com/MajorPain007/arrhub/web"
)

var version = "dev"

func main() {
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		os.Exit(healthcheck(healthzURL()))
	}
	cfg, err := config.Load(os.Environ())
	if err != nil {
		fmt.Fprintln(os.Stderr, "arrhub: configuration error:", err)
		os.Exit(1)
	}
	log := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: cfg.LogLevel}))
	for _, n := range cfg.Notices {
		log.Warn(n)
	}
	log.Info("configuration loaded", "version", version, "file", cfg.Path(), "port", cfg.Port, "instances", len(cfg.Instances()), "trustedProxies", cfg.TrustedProxies, "hosts", cfg.Hosts, "publicUrl", cfg.PublicURL, "oidcFromEnv", cfg.OIDCLocked())
	srv := &http.Server{
		Addr:              ":" + strconv.Itoa(cfg.Port),
		Handler:           routes(cfg, log, version),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}
	err = srv.ListenAndServe()
	log.Error("server stopped", "error", err)
	os.Exit(1)
}

func routes(cfg *config.Config, log *slog.Logger, version string) http.Handler {
	a := auth.New(cfg, log)
	p := proxy.New(cfg, log)
	mux := http.NewServeMux()
	ah := a.Handler()
	mux.Handle("/api/auth/", ah)
	mux.Handle("/api/tokens", ah)
	mux.Handle("/api/tokens/", ah)
	mux.Handle("/api/i/", p)
	mux.HandleFunc(auth.OriginalPrefix, p.Original)
	mux.HandleFunc(proxy.CoverRoute, p.Cover)
	mux.Handle("/api/", api.New(cfg, p, a.Locks, a.Sender, a.RejectedHosts, log, version))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		respond.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.Handle("/", web.Handler(log))
	return securityHeaders(a.Middleware(mux))
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: https://image.tmdb.org")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("X-Frame-Options", "DENY")
		next.ServeHTTP(w, r)
	})
}

func healthzURL() string {
	port := cmp.Or(os.Getenv("ARRHUB_PORT"), strconv.Itoa(config.DefaultPort))
	return "http://" + net.JoinHostPort("127.0.0.1", port) + "/healthz"
}

func healthcheck(url string) int {
	c := http.Client{Timeout: 3 * time.Second}
	resp, err := c.Get(url)
	if err != nil {
		fmt.Fprintln(os.Stderr, "arrhub healthcheck:", err)
		return 1
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		fmt.Fprintln(os.Stderr, "arrhub healthcheck:", url, "answered", resp.Status)
		return 1
	}
	return 0
}
