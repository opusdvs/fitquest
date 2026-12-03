package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHealthAndLogging(t *testing.T) {
	for _, tc := range []struct {
		path   string
		fail   bool
		status int
		route  string
	}{
		{"/livez", true, 200, "GET /livez"}, {"/readyz", false, 200, "GET /readyz"}, {"/readyz", true, 503, "GET /readyz"}, {"/secret@example.com?token=secret", false, 404, "unmatched"},
	} {
		t.Run(tc.path, func(t *testing.T) {
			var out bytes.Buffer
			h := New(func(ctx context.Context) error {
				if _, ok := ctx.Deadline(); !ok {
					t.Error("missing deadline")
				}
				if tc.fail {
					return errors.New("secret")
				}
				return nil
			}, slog.New(slog.NewJSONHandler(&out, nil)), "", nil)
			req := httptest.NewRequest(http.MethodGet, tc.path, strings.NewReader("password secret workout"))
			req.Header.Set("Cookie", "secret")
			req.Header.Set("Authorization", "secret")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, req)
			if w.Code != tc.status {
				t.Fatalf("status %d", w.Code)
			}
			var log map[string]any
			if err := json.Unmarshal(out.Bytes(), &log); err != nil {
				t.Fatal(err)
			}
			requestID, ok := log["request_id"].(string)
			if !ok || requestID == "" || requestID != w.Header().Get("X-Request-ID") {
				t.Fatalf("unexpected request ID: %v", log["request_id"])
			}
			if log["method"] != http.MethodGet || log["route"] != tc.route ||
				log["status"] != float64(tc.status) || log["duration_ms"] == nil {
				t.Fatalf("unexpected log: %v", log)
			}
			if strings.Contains(out.String(), "secret") || strings.Contains(out.String(), "password") || strings.Contains(out.String(), "workout") {
				t.Fatal("sensitive data logged")
			}
		})
	}
}

func TestSwaggerRoutes(t *testing.T) {
	for _, environment := range []string{"local", "test", "", "production"} {
		t.Run(environment, func(t *testing.T) {
			h := New(func(context.Context) error { return nil }, slog.New(slog.NewJSONHandler(io.Discard, nil)), environment, nil)
			for _, route := range []struct {
				path        string
				contentType string
				body        string
				status      int
			}{
				{"/docs", "", "", http.StatusPermanentRedirect},
				{"/docs/", "text/html", "<title>FitQuest API</title>", http.StatusOK},
				{"/docs/swagger-initializer.js", "text/javascript", "./fitquest.yaml", http.StatusOK},
				{"/docs/swagger-ui.css", "text/css", ".swagger-ui", http.StatusOK},
				{"/docs/swagger-ui-bundle.js", "text/javascript", "SwaggerUIBundle", http.StatusOK},
				{"/docs/favicon-32x32.png", "image/png", "", http.StatusOK},
				{"/docs/fitquest.yaml", "application/yaml", "openapi: 3.1.1", http.StatusOK},
				{"/docs/missing", "", "", http.StatusNotFound},
				{"/api/v1/profile", "", "", http.StatusNotFound},
			} {
				w := httptest.NewRecorder()
				h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, route.path, nil))
				want := route.status
				if environment != "local" && environment != "test" {
					want = http.StatusNotFound
				}
				if w.Code != want {
					t.Errorf("%s: status = %d, want %d", route.path, w.Code, want)
					continue
				}
				switch want {
				case http.StatusPermanentRedirect:
					if w.Header().Get("Location") != "/docs/" {
						t.Errorf("%s: unexpected redirect %q", route.path, w.Header().Get("Location"))
					}
				case http.StatusOK:
					if !strings.HasPrefix(w.Header().Get("Content-Type"), route.contentType) ||
						!strings.Contains(w.Body.String(), route.body) {
						t.Errorf("%s: unexpected response body or type %q", route.path, w.Header().Get("Content-Type"))
					}
				}
			}
		})
	}
}
