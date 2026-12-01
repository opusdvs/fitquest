package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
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
			}, slog.New(slog.NewJSONHandler(&out, nil)))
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
			if log["request_id"] == "" || log["request_id"] != w.Header().Get("X-Request-ID") || log["route"] != tc.route || log["status"] != float64(tc.status) || log["duration_ms"] == nil {
				t.Fatalf("unexpected log: %v", log)
			}
			if strings.Contains(out.String(), "secret") || strings.Contains(out.String(), "password") || strings.Contains(out.String(), "workout") {
				t.Fatal("sensitive data logged")
			}
		})
	}
}
