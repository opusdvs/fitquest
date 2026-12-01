package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
	authdb "github.com/opusdvs/fitquest/apps/api/internal/auth/postgres"
	"github.com/opusdvs/fitquest/apps/api/internal/auth/tokens"
	calendar "github.com/opusdvs/fitquest/apps/api/internal/calendar/app"
	"github.com/opusdvs/fitquest/apps/api/internal/db"
	exercises "github.com/opusdvs/fitquest/apps/api/internal/exercises/app"
	exercisedb "github.com/opusdvs/fitquest/apps/api/internal/exercises/postgres"
	"github.com/opusdvs/fitquest/apps/api/internal/httpapi"
	"github.com/opusdvs/fitquest/apps/api/internal/server"
	userdb "github.com/opusdvs/fitquest/apps/api/internal/users/postgres"
	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
	workoutdb "github.com/opusdvs/fitquest/apps/api/internal/workouts/postgres"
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
	queries := db.New(pool)
	profiles := userdb.New(queries)
	store := authdb.New(pool, profiles)
	if len(os.Args) > 1 {
		return accountCommand(auth.NewOperator(store, time.Now), logger, os.Args[1:])
	}
	environment := os.Getenv("FITQUEST_ENV")
	config, err := httpapi.NewConfig(os.Getenv("PUBLIC_ORIGIN"), os.Getenv("TRUSTED_PROXY_CIDRS"), environment)
	if err != nil {
		logger.Error(err.Error())
		return 1
	}
	access, err := tokens.NewJWT(os.Getenv("PUBLIC_ORIGIN"), os.Getenv("AUTH_JWT_KEY"))
	if err != nil {
		logger.Error(err.Error())
		return 1
	}
	authService := auth.New(store, access, tokens.Argon2id{}, time.Now)
	accounts := httpapi.NewAccounts(config, authService, profiles, time.Now)
	catalog := httpapi.NewExercises(config, authService, exercises.New(exercisedb.New(pool, time.Now)))
	workoutService := workouts.New(workoutdb.New(pool, time.Now))
	workoutAPI := httpapi.NewWorkouts(config, authService, workoutService)
	calendarAPI := httpapi.NewCalendar(authService, calendar.New(profiles, workoutService))
	addr := os.Getenv("HTTP_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	srv := &http.Server{
		Addr: addr,
		Handler: server.New(pool.Ping, logger, environment, func(mux *http.ServeMux) {
			accounts.RegisterRoutes(mux)
			catalog.RegisterRoutes(mux)
			workoutAPI.RegisterRoutes(mux)
			calendarAPI.RegisterRoutes(mux)
		}),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil {
		logger.Error("server stopped")
		return 1
	}
	return 0
}
func main() { os.Exit(run()) }
