package server

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/opusdvs/fitquest/apps/api/internal/docs"
	"github.com/opusdvs/fitquest/apps/api/internal/httpapi"
)

type Ping func(context.Context) error

func New(ping Ping, logger *slog.Logger, environment string, register func(*http.ServeMux)) http.Handler {
	mux := http.NewServeMux()
	docs.Register(mux, environment)
	if register != nil {
		register(mux)
		mux.HandleFunc(httpapi.BasePath, httpapi.WriteNotFound)
		mux.HandleFunc(httpapi.BasePath+"/", httpapi.WriteNotFound)
	}
	mux.HandleFunc("GET /livez", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), time.Second)
		defer cancel()
		if ping(ctx) != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var id [16]byte
		if _, err := rand.Read(id[:]); err != nil {
			http.Error(w, "internal server error", http.StatusInternalServerError)
			return
		}
		requestID := hex.EncodeToString(id[:])
		w.Header().Set("X-Request-ID", requestID)
		isAPI := r.URL.Path == httpapi.BasePath || strings.HasPrefix(r.URL.Path, httpapi.BasePath+"/")
		if isAPI {
			w.Header().Set("Cache-Control", "no-store")
			ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			defer cancel()
			r = r.WithContext(ctx)
		}
		rw := &responseWriter{ResponseWriter: w}
		start := time.Now()
		defer func() {
			if recover() != nil && rw.status == 0 {
				if isAPI {
					httpapi.WriteInternalError(rw)
				} else {
					http.Error(rw, "internal server error", http.StatusInternalServerError)
				}
			}
			if rw.status == 0 {
				rw.status = http.StatusOK
			}
			pattern := r.Pattern
			if pattern == "" {
				pattern = "unmatched"
			}
			method := r.Method
			switch method {
			case "GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS":
			default:
				method = "OTHER"
			}
			logger.Info("http request", "request_id", requestID, "method", method, "route", pattern, "status", rw.status, "duration_ms", float64(time.Since(start).Microseconds())/1000)
		}()
		mux.ServeHTTP(rw, r)
	})
}

type responseWriter struct {
	http.ResponseWriter
	status int
}

func (w *responseWriter) WriteHeader(status int) {
	if w.status != 0 {
		return
	}
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}
func (w *responseWriter) Write(p []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(p)
}
