package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitquest/apps/api/internal/server"
)

func run() int {
	var level slog.Level
	value := os.Getenv("LOG_LEVEL")
	if value == "" {
		value = "INFO"
	}
	if err := level.UnmarshalText([]byte(strings.ToUpper(value))); err != nil {
		slog.New(slog.NewJSONHandler(os.Stdout, nil)).Error("invalid LOG_LEVEL")
		return 1
	}
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: level}))
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		logger.Error("DATABASE_URL is required")
		return 1
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		logger.Error("invalid database configuration")
		return 1
	}
	defer pool.Close()
	srv := &http.Server{
		Addr:              "127.0.0.1:8080",
		Handler:           server.New(pool.Ping, logger, os.Getenv("FITQUEST_ENV")),
		ReadHeaderTimeout: 5 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil {
		logger.Error("server stopped")
		return 1
	}
	return 0
}
func main() { os.Exit(run()) }
