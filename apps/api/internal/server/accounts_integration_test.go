//go:build integration

package server_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers"
	"github.com/getkin/kin-openapi/routers/legacy"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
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

const (
	origin   = "https://fitquest.example.test"
	password = "correct synthetic password"
)

type environment struct {
	pool     *pgxpool.Pool
	operator auth.Operator
	signer   tokens.JWT
	handler  http.Handler
	routes   routers.Router
	clock    atomic.Int64
	log      bytes.Buffer
}

func setup(t *testing.T) *environment {
	t.Helper()
	dsn := os.Getenv("FITQUEST_TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("FITQUEST_TEST_DATABASE_URL must point to a dedicated migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), dsn)
	if err != nil {
		t.Fatal("cannot configure test database")
	}
	t.Cleanup(pool.Close)
	if err := pool.Ping(t.Context()); err != nil {
		t.Fatal("test database is unavailable")
	}
	spec, err := openapi3.NewLoader().LoadFromFile("../../../../contracts/openapi/fitquest.yaml")
	if err != nil {
		t.Fatal(err)
	}
	routes, err := legacy.NewRouter(spec)
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := httpapi.NewConfig(origin, "192.0.2.0/24", "test")
	if err != nil {
		t.Fatal(err)
	}
	signer, err := tokens.NewJWT(origin, base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{77}, 32)))
	if err != nil {
		t.Fatal(err)
	}
	store := userdb.New(db.New(pool))
	authStore := authdb.New(pool, store)
	env := &environment{pool: pool, signer: signer, routes: routes}
	env.setTime(time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC))
	authService := auth.New(authStore, signer, tokens.Argon2id{}, env.now)
	accounts := httpapi.NewAccounts(cfg, authService, store, env.now)
	catalog := httpapi.NewExercises(cfg, authService, exercises.New(exercisedb.New(pool, env.now)))
	workoutService := workouts.New(workoutdb.New(pool, env.now))
	workoutAPI := httpapi.NewWorkouts(cfg, authService, workoutService)
	calendarAPI := httpapi.NewCalendar(authService, calendar.New(store, workoutService))
	env.handler = server.New(pool.Ping, slog.New(slog.NewJSONHandler(&env.log, nil)), "test", func(mux *http.ServeMux) {
		accounts.RegisterRoutes(mux)
		catalog.RegisterRoutes(mux)
		workoutAPI.RegisterRoutes(mux)
		calendarAPI.RegisterRoutes(mux)
	})
	env.operator = auth.NewOperator(authStore, env.now)
	return env
}

func (e *environment) setTime(value time.Time) { e.clock.Store(value.UnixNano()) }
func (e *environment) now() time.Time          { return time.Unix(0, e.clock.Load()).UTC() }

func makeRequest(method, path, body string) *http.Request {
	r := httptest.NewRequest(method, httpapi.BasePath+path, strings.NewReader(body))
	r.Header.Set("Origin", origin)
	r.Header.Set("Content-Type", "application/json")
	return r
}

func (e *environment) send(r *http.Request) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	e.handler.ServeHTTP(w, r)
	return w
}

func (e *environment) check(t *testing.T, r *http.Request, w *httptest.ResponseRecorder, status int, code api.ErrorCode) {
	t.Helper()
	if w.Code != status {
		t.Fatalf("%s %s: got status %d, want %d", r.Method, r.URL.Path, w.Code, status)
	}
	route, params, err := e.routes.FindRoute(r)
	if err != nil {
		t.Fatalf("no matching OpenAPI operation for %s %s: %v", r.Method, r.URL.Path, err)
	}
	input := &openapi3filter.ResponseValidationInput{
		RequestValidationInput: &openapi3filter.RequestValidationInput{Request: r, Route: route, PathParams: params},
		Status:                 w.Code, Header: w.Header(),
		Options: &openapi3filter.Options{IncludeResponseStatus: true},
	}
	if err := openapi3filter.ValidateResponse(t.Context(), input.SetBodyBytes(w.Body.Bytes())); err != nil {
		t.Fatalf("%s %s %d: %v", r.Method, r.URL.Path, status, err)
	}
	if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Request-ID") == "" {
		t.Fatal("missing common API headers")
	}
	if status == http.StatusNoContent && w.Body.Len() != 0 {
		t.Fatal("204 response has a body")
	}
	if code != "" {
		result := readBody[api.Error](t, w)
		if result.Code != code || result.RequestId != w.Header().Get("X-Request-ID") {
			t.Fatalf("API error code %q, want %q; or missing request ID", result.Code, code)
		}
	}
}

func (e *environment) expect(t *testing.T, r *http.Request, status int, code api.ErrorCode) *httptest.ResponseRecorder {
	t.Helper()
	w := e.send(r)
	e.check(t, r, w, status, code)
	return w
}

func readBody[T any](t *testing.T, w *httptest.ResponseRecorder) T {
	t.Helper()
	var result T
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func assertCookie(t *testing.T, w *httptest.ResponseRecorder, maxAge int) *http.Cookie {
	t.Helper()
	cookies := w.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatal("expected exactly one refresh cookie")
	}
	cookie := cookies[0]
	if cookie.Name != "fitquest_refresh" || cookie.Path != "/api/v1/auth" || cookie.Domain != "" ||
		!cookie.Secure || !cookie.HttpOnly || cookie.SameSite != http.SameSiteLaxMode || cookie.MaxAge != maxAge {
		t.Fatal("refresh cookie does not meet the contract")
	}
	if maxAge == -1 && cookie.Value != "" {
		t.Fatal("cleared refresh cookie contains a value")
	}
	if maxAge > 0 {
		raw, err := base64.RawURLEncoding.Strict().DecodeString(cookie.Value)
		if err != nil || len(raw) != 32 {
			t.Fatal("invalid opaque refresh token")
		}
	}
	return cookie
}

func form(email, pass string) string {
	body, err := json.Marshal(map[string]string{"email": email, "password": pass})
	if err != nil {
		panic(err)
	}
	return string(body)
}

func (e *environment) register(t *testing.T, email string) api.Profile {
	t.Helper()
	w := e.expect(t, makeRequest("POST", "/auth/register", form(email, password)), 201, "")
	if w.Header().Get("Set-Cookie") != "" {
		t.Fatal("registration created a session")
	}
	return readBody[api.Profile](t, w)
}

func (e *environment) login(t *testing.T, email string, previous *http.Cookie) (api.AccessTokenResponse, *http.Cookie) {
	t.Helper()
	r := makeRequest("POST", "/auth/login", form(email, password))
	if previous != nil {
		r.AddCookie(previous)
	}
	w := e.expect(t, r, 200, "")
	return readBody[api.AccessTokenResponse](t, w), assertCookie(t, w, 86400)
}

func profileRequest(method, token, body string) *http.Request {
	r := makeRequest(method, "/profile", body)
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	return r
}

func cookieRequest(path string, cookie *http.Cookie) *http.Request {
	r := makeRequest("POST", path, "")
	if cookie != nil {
		r.AddCookie(cookie)
	}
	return r
}

func TestAccountProfileAndSessionReplacement(t *testing.T) {
	e := setup(t)
	first := e.register(t, " First@example.test ")
	second := e.register(t, "second@example.test")
	if first.TimeZone != "UTC" || string(first.Email) != "First@example.test" || first.Id == second.Id {
		t.Fatal("unexpected profile defaults")
	}
	e.expect(t, makeRequest("POST", "/auth/register", form("first@EXAMPLE.TEST", password)), 409, api.ErrorCodeEmailConflict)
	e.expect(t, makeRequest("POST", "/auth/login", form("first@example.test", "wrong")), 401, api.ErrorCodeInvalidCredentials)
	e.expect(t, makeRequest("POST", "/auth/login", form("absent@example.test", password)), 401, api.ErrorCodeInvalidCredentials)
	e.expect(t, makeRequest("POST", "/auth/register", `{"email":"bad","password":"short","timeZone":"Local"}`), 422, api.ErrorCodeValidationFailed)
	e.expect(t, makeRequest("POST", "/auth/register", `{"email":7}`), 400, api.ErrorCodeBadRequest)

	a, cookieA := e.login(t, "FIRST@example.test", nil)
	aOther, _ := e.login(t, "first@example.test", nil)
	b, cookieB := e.login(t, "second@example.test", nil)
	changed := e.expect(t, profileRequest("PATCH", a.AccessToken, `{"timeZone":"Europe/Vilnius"}`), 200, "")
	if profile := readBody[api.Profile](t, changed); profile.Id != first.Id || profile.TimeZone != "Europe/Vilnius" {
		t.Fatal("profile update did not persist for the current account")
	}
	e.expect(t, profileRequest("PATCH", b.AccessToken, `{"timeZone":"UTC","accountId":"`+first.Id.String()+`"}`), 400, api.ErrorCodeBadRequest)
	e.expect(t, profileRequest("PATCH", b.AccessToken, `{"timeZone":"no/such/zone"}`), 422, api.ErrorCodeValidationFailed)
	profile := e.expect(t, profileRequest("GET", b.AccessToken, ""), 200, "")
	if got := readBody[api.Profile](t, profile); got != second {
		t.Fatal("second user's profile changed")
	}
	identity, err := e.signer.Verify(a.AccessToken, e.now())
	if err != nil {
		t.Fatal(err)
	}
	mismatched, err := e.signer.Issue(auth.Session{ID: identity.SessionID, AccountID: second.Id, ExpiresAt: a.ExpiresAt}, e.now())
	if err != nil {
		t.Fatal(err)
	}
	e.expect(t, profileRequest("GET", mismatched.Value, ""), 401, api.ErrorCodeSessionRequired)

	replaced, _ := e.login(t, "second@example.test", cookieA)
	e.expect(t, profileRequest("GET", a.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	e.expect(t, profileRequest("GET", aOther.AccessToken, ""), 200, "")
	e.expect(t, profileRequest("GET", replaced.AccessToken, ""), 200, "")
	e.expect(t, profileRequest("GET", b.AccessToken, ""), 200, "")

	e.expect(t, cookieRequest("/auth/logout", cookieB), 204, "")
	e.expect(t, profileRequest("GET", b.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	for _, sensitive := range []string{password, "First@example.test", "second@example.test", a.AccessToken, b.AccessToken, cookieA.Value, cookieB.Value} {
		if strings.Contains(e.log.String(), sensitive) {
			t.Fatal("personal data or a credential was written to request logs")
		}
	}
	if !strings.Contains(e.log.String(), `"route":"PATCH /api/v1/profile"`) {
		t.Fatal("request log is missing the route template")
	}
}

func TestOriginAndBearerChecks(t *testing.T) {
	e := setup(t)
	for _, path := range []string{"/auth/register", "/auth/login", "/auth/refresh", "/auth/logout", "/profile"} {
		method := "POST"
		if path == "/profile" {
			method = "PATCH"
		}
		for _, bad := range [][]string{nil, {"https://foreign.example.test"}, {origin, origin}, {origin + ", " + origin}} {
			r := makeRequest(method, path, "{not JSON")
			r.Header["Origin"] = bad
			e.expect(t, r, 403, api.ErrorCodeOriginRejected)
		}
	}
	w := e.expect(t, profileRequest("PATCH", "", "{not JSON"), 401, api.ErrorCodeSessionRequired)
	if w.Header().Get("WWW-Authenticate") != `Bearer realm="fitquest"` {
		t.Fatal("wrong challenge for missing token")
	}
	w = e.expect(t, profileRequest("GET", "unverified", ""), 401, api.ErrorCodeSessionRequired)
	if w.Header().Get("WWW-Authenticate") != `Bearer realm="fitquest", error="invalid_token"` {
		t.Fatal("wrong challenge for invalid token")
	}
	w = e.expect(t, cookieRequest("/auth/refresh", nil), 401, api.ErrorCodeSessionRequired)
	assertCookie(t, w, -1)
	w = e.expect(t, cookieRequest("/auth/logout", nil), 204, "")
	assertCookie(t, w, -1)
}

func TestConcurrentRegistrationAndRefresh(t *testing.T) {
	e := setup(t)
	commands := []*http.Request{
		makeRequest("POST", "/auth/register", form("Racer@example.test", password)),
		makeRequest("POST", "/auth/register", form(" racer@EXAMPLE.TEST ", password)),
	}
	got := concurrently(e, commands)
	checkPair(t, e, commands, got, 201, 409, api.ErrorCodeEmailConflict)
	first, cookie := e.login(t, "racer@example.test", nil)
	e.setTime(e.now().Add(time.Minute))
	commands = []*http.Request{cookieRequest("/auth/refresh", cookie), cookieRequest("/auth/refresh", cookie)}
	got = concurrently(e, commands)
	success, rejection := checkPair(t, e, commands, got, 200, 401, api.ErrorCodeSessionRequired)
	next := assertCookie(t, success, 86400-60)
	assertCookie(t, rejection, -1)
	second := readBody[api.AccessTokenResponse](t, success)
	if next.Value == cookie.Value || second.AccessToken == first.AccessToken || !second.ExpiresAt.Equal(e.now().Add(10*time.Minute)) {
		t.Fatal("refresh did not rotate both credentials")
	}
	e.expect(t, profileRequest("GET", first.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	e.expect(t, profileRequest("GET", second.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	e.expect(t, cookieRequest("/auth/refresh", next), 401, api.ErrorCodeSessionRequired)
}

func concurrently(e *environment, requests []*http.Request) []*httptest.ResponseRecorder {
	results := make([]*httptest.ResponseRecorder, len(requests))
	start := make(chan struct{})
	done := make(chan int, len(requests))
	for i, r := range requests {
		go func() {
			<-start
			results[i] = e.send(r)
			done <- i
		}()
	}
	close(start)
	for range requests {
		<-done
	}
	return results
}

func checkPair(t *testing.T, e *environment, requests []*http.Request, results []*httptest.ResponseRecorder, ok, denied int, code api.ErrorCode) (*httptest.ResponseRecorder, *httptest.ResponseRecorder) {
	t.Helper()
	if results[0].Code != ok {
		results[0], results[1] = results[1], results[0]
		requests[0], requests[1] = requests[1], requests[0]
	}
	e.check(t, requests[0], results[0], ok, "")
	e.check(t, requests[1], results[1], denied, code)
	return results[0], results[1]
}

func TestSessionLifetimeAndLogout(t *testing.T) {
	e := setup(t)
	e.register(t, "lifetime@example.test")
	first, cookie := e.login(t, "lifetime@example.test", nil)
	start := e.now()
	if !first.ExpiresAt.Equal(start.Add(10 * time.Minute)) {
		t.Fatal("wrong access lifetime")
	}
	e.setTime(first.ExpiresAt)
	e.expect(t, profileRequest("GET", first.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	w := e.expect(t, cookieRequest("/auth/refresh", cookie), 200, "")
	next := assertCookie(t, w, 86400-600)
	last := start.Add(auth.SessionLifetime)
	e.setTime(last.Add(-time.Second))
	w = e.expect(t, cookieRequest("/auth/refresh", next), 200, "")
	final := assertCookie(t, w, 1)
	access := readBody[api.AccessTokenResponse](t, w)
	if !access.ExpiresAt.Equal(last) {
		t.Fatal("rotated access JWT outlives session")
	}
	e.expect(t, profileRequest("GET", access.AccessToken, ""), 200, "")
	e.setTime(last)
	e.expect(t, profileRequest("GET", access.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	w = e.expect(t, cookieRequest("/auth/refresh", final), 401, api.ErrorCodeSessionRequired)
	assertCookie(t, w, -1)

	access, final = e.login(t, "lifetime@example.test", nil)
	e.setTime(access.ExpiresAt)
	w = e.expect(t, cookieRequest("/auth/logout", final), 204, "")
	assertCookie(t, w, -1)
	e.expect(t, cookieRequest("/auth/refresh", final), 401, api.ErrorCodeSessionRequired)
	e.expect(t, cookieRequest("/auth/logout", final), 204, "")
}

func TestAccountOperator(t *testing.T) {
	e := setup(t)
	account := e.register(t, "operator@example.test")
	one, cookie := e.login(t, "operator@example.test", nil)
	two, _ := e.login(t, "operator@example.test", nil)
	if err := e.operator.DeleteAccount(t.Context(), account.Id); !errors.Is(err, auth.ErrAccountActive) {
		t.Fatalf("deleting an active account: %v", err)
	}
	if err := e.operator.SetAccountActive(t.Context(), account.Id, false); err != nil {
		t.Fatal(err)
	}
	e.expect(t, profileRequest("GET", one.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	e.expect(t, profileRequest("GET", two.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	e.expect(t, cookieRequest("/auth/refresh", cookie), 401, api.ErrorCodeSessionRequired)
	e.expect(t, makeRequest("POST", "/auth/login", form("operator@example.test", password)), 401, api.ErrorCodeInvalidCredentials)
	if err := e.operator.SetAccountActive(t.Context(), account.Id, true); err != nil {
		t.Fatal(err)
	}
	e.expect(t, profileRequest("GET", one.AccessToken, ""), 401, api.ErrorCodeSessionRequired)
	newAccess, _ := e.login(t, "operator@example.test", nil)
	identity, err := e.signer.Verify(newAccess.AccessToken, e.now())
	if err != nil {
		t.Fatal(err)
	}
	if err := e.operator.SetAccountActive(t.Context(), account.Id, false); err != nil {
		t.Fatal(err)
	}
	if err := e.operator.DeleteAccount(t.Context(), account.Id); err != nil {
		t.Fatal(err)
	}
	assertAccountDeleted(t, e.pool, account.Id, identity.SessionID)
	if registered := e.register(t, "operator@example.test"); registered.Id == account.Id {
		t.Fatal("deleted UUID was reused")
	}
}

func assertAccountDeleted(t *testing.T, pool *pgxpool.Pool, id, session uuid.UUID) {
	t.Helper()
	var accounts, credentials, sessions, refresh int
	err := pool.QueryRow(t.Context(), `
		SELECT (SELECT count(*) FROM accounts WHERE id=$1),
		       (SELECT count(*) FROM account_credentials WHERE account_id=$1),
		       (SELECT count(*) FROM sessions WHERE account_id=$1),
		       (SELECT count(*) FROM refresh_tokens WHERE session_id=$2)
	`, id, session).Scan(&accounts, &credentials, &sessions, &refresh)
	if err != nil || accounts+credentials+sessions+refresh != 0 {
		t.Fatalf("account deletion left rows: %v", err)
	}
}

func TestRefreshRollback(t *testing.T) {
	e := setup(t)
	e.register(t, "rollback@example.test")
	_, cookie := e.login(t, "rollback@example.test", nil)
	e.setTime(e.now().Add(time.Second))
	if _, err := e.pool.Exec(t.Context(), `ALTER TABLE refresh_tokens ADD CONSTRAINT test_reject_rotation CHECK (created_at <> '2026-12-01 10:00:01+00')`); err != nil {
		t.Fatal(err)
	}
	remove := func(ctx context.Context) error {
		_, err := e.pool.Exec(ctx, "ALTER TABLE refresh_tokens DROP CONSTRAINT IF EXISTS test_reject_rotation")
		return err
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := remove(ctx); err != nil {
			t.Error(err)
		}
	})
	w := e.expect(t, cookieRequest("/auth/refresh", cookie), 500, api.ErrorCodeInternalError)
	if w.Header().Get("Set-Cookie") != "" {
		t.Fatal("transient storage failure cleared the refresh cookie")
	}
	if err := remove(t.Context()); err != nil {
		t.Fatal(err)
	}
	e.expect(t, cookieRequest("/auth/refresh", cookie), 200, "")
}

func TestAuthRateLimits(t *testing.T) {
	e := setup(t)
	for _, tc := range []struct {
		path      string
		limit     int
		firstCode api.ErrorCode
		body      func(int) string
		rotateIPs bool
	}{
		{"/auth/register", 10, api.ErrorCodeBadRequest, func(_ int) string { return "{" }, false},
		{"/auth/login", 30, api.ErrorCodeBadRequest, func(_ int) string { return "{" }, false},
		{"/auth/login", 10, api.ErrorCodeInvalidCredentials, func(i int) string {
			if i%2 == 0 {
				return form(" Throttled@example.test ", password)
			}
			return form("throttled@EXAMPLE.TEST", password)
		}, true},
	} {
		status := 400
		if tc.rotateIPs {
			status = 401
		}
		request := func(i int) *http.Request {
			r := makeRequest("POST", tc.path, tc.body(i))
			if tc.rotateIPs {
				r.Header.Set("X-Forwarded-For", "198.51.100."+string(rune('1'+i%4)))
			}
			return r
		}
		for i := range tc.limit {
			e.expect(t, request(i), status, tc.firstCode)
		}
		w := e.expect(t, request(tc.limit), 429, api.ErrorCodeRateLimited)
		if w.Header().Get("Retry-After") != "900" {
			t.Fatal("unexpected Retry-After")
		}
		e.setTime(e.now().Add(15 * time.Minute))
		e.expect(t, request(0), status, tc.firstCode)
	}
}
