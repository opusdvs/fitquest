package httpapi

import (
	"net/http/httptest"
	"testing"
	"time"
)

func TestLimiterExpiryAndCapacity(t *testing.T) {
	now := time.Now()
	limit := newLimiter(func() time.Time { return now }, 2)
	limit.capacity = 2
	for range 2 {
		if got := limit.attempt("first"); got != 0 {
			t.Fatalf("available attempt delayed by %v", got)
		}
	}
	if got := limit.attempt("first"); got != attemptWindow {
		t.Errorf("expected full window, got %v", got)
	}
	now = now.Add(time.Second)
	if limit.attempt("second") != 0 {
		t.Fatal("second key rejected")
	}
	if got := limit.attempt("third"); got != attemptWindow-time.Second {
		t.Errorf("capacity delay %v", got)
	}
	now = now.Add(attemptWindow - time.Second)
	if limit.attempt("third") != 0 || len(limit.entries) != 2 {
		t.Fatal("expired key did not release capacity")
	}
}

func TestClientIP(t *testing.T) {
	cfg, err := NewConfig("https://fitquest.example.test", "10.0.0.0/8,2001:db8::/32", "")
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		peer      string
		forwarded []string
		want      string
	}{
		{"192.0.2.1:123", []string{"198.51.100.10"}, "192.0.2.1"},
		{"10.0.0.1:123", []string{"198.51.100.10"}, "198.51.100.10"},
		{"10.0.0.1:123", []string{"198.51.100.10", "198.51.100.11"}, "10.0.0.1"},
		{"10.0.0.1:123", []string{"198.51.100.10, 198.51.100.11"}, "10.0.0.1"},
		{"[2001:db8::1]:123", []string{"::ffff:198.51.100.10"}, "198.51.100.10"},
	}
	for _, tc := range cases {
		request := httptest.NewRequest("GET", "/", nil)
		request.RemoteAddr = tc.peer
		request.Header["X-Forwarded-For"] = tc.forwarded
		if got := clientIP(request, cfg.trustedProxies); got != tc.want {
			t.Errorf("client address %q, want %q", got, tc.want)
		}
	}
}

func TestPublicOrigin(t *testing.T) {
	cases := []struct {
		origin, env string
		valid       bool
	}{
		{"https://fitquest.example.test", "", true},
		{"http://127.0.0.1:8080", "local", true},
		{"http://[::1]:8080", "test", true},
		{"http://localhost:8080", "production", false},
		{"http://example.test", "local", false},
		{"https://fitquest.example.test/", "", false},
		{"https://fitquest.example.test:443", "", false},
		{"https://fitquest.example.test:99999", "", false},
		{"https://user@fitquest.example.test", "", false},
		{"https://[fitquest.example.test]", "", false},
	}
	for _, tc := range cases {
		if _, err := NewConfig(tc.origin, "", tc.env); (err == nil) != tc.valid {
			t.Errorf("%s in %s: %v", tc.origin, tc.env, err)
		}
	}
}
