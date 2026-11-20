package main

import (
	"fmt"
	"log/slog"
	"os"

	"github.com/MajorPain007/arrhub/internal/config"
)

func main() {
	cfg, err := config.Load(os.Environ())
	if err != nil {
		fmt.Fprintln(os.Stderr, "arrhub: configuration error:", err)
		os.Exit(1)
	}
	log := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: cfg.LogLevel}))
	for _, n := range cfg.Notices {
		log.Warn(n)
	}
	log.Info("configuration loaded", "file", cfg.Path(), "port", cfg.Port, "instances", len(cfg.Instances()))
}
