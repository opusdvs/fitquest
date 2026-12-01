package httpapi

import (
	"container/list"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

const (
	attemptWindow   = 15 * time.Minute
	attemptCapacity = 10_000
)

type counter struct {
	key     string
	expires time.Time
	calls   int
}

type limiter struct {
	mu       sync.Mutex
	entries  map[string]*counter
	expiry   list.List
	capacity int
	maxCalls int
	now      func() time.Time
}

func newLimiter(now func() time.Time, maxCalls int) *limiter {
	return &limiter{entries: make(map[string]*counter), capacity: attemptCapacity, maxCalls: maxCalls, now: now}
}

func (l *limiter) attempt(key string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	for head := l.expiry.Front(); head != nil; head = l.expiry.Front() {
		entry := head.Value.(*counter)
		if now.Before(entry.expires) {
			break
		}
		delete(l.entries, entry.key)
		l.expiry.Remove(head)
	}
	entry := l.entries[key]
	if entry == nil {
		if len(l.entries) >= l.capacity {
			return l.expiry.Front().Value.(*counter).expires.Sub(now)
		}
		entry = &counter{key: key, expires: now.Add(attemptWindow)}
		l.entries[key] = entry
		l.expiry.PushBack(entry)
	}
	if entry.calls >= l.maxCalls {
		return entry.expires.Sub(now)
	}
	entry.calls++
	return 0
}

func clientIP(r *http.Request, trusted []netip.Prefix) string {
	address, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil {
		return "unknown"
	}
	peer := address.Addr().WithZone("").Unmap()
	for _, prefix := range trusted {
		if prefix.Contains(peer) {
			values := r.Header.Values("X-Forwarded-For")
			if len(values) == 1 {
				if forwarded, err := netip.ParseAddr(strings.TrimSpace(values[0])); err == nil && forwarded.Zone() == "" {
					return forwarded.Unmap().String()
				}
			}
			break
		}
	}
	return peer.String()
}
