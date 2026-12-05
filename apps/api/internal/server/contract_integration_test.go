//go:build integration

package server_test

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
)

type contractCoverage struct {
	remaining map[string]map[string]bool
	total     int
}

func newContractCoverage(t *testing.T) *contractCoverage {
	t.Helper()
	spec := loadContract(t)
	c := &contractCoverage{remaining: make(map[string]map[string]bool)}
	for _, path := range spec.Paths.Map() {
		for _, operation := range path.Operations() {
			statuses := make(map[string]bool)
			for status := range operation.Responses.Map() {
				statuses[status] = true
				c.total++
			}
			c.remaining[operation.OperationID] = statuses
		}
	}
	return c
}

func (c *contractCoverage) check(
	t *testing.T,
	e *environment,
	req *http.Request,
	status int,
	code api.ErrorCode,
) *httptest.ResponseRecorder {
	t.Helper()
	route, params, err := e.routes.FindRoute(req)
	if err != nil {
		t.Fatal(err)
	}
	if status >= 200 && status < 300 {
		input := &openapi3filter.RequestValidationInput{
			Request:    req,
			Route:      route,
			PathParams: params,
			Options:    &openapi3filter.Options{AuthenticationFunc: openapi3filter.NoopAuthenticationFunc},
		}
		// The real handler performs authentication; this check validates the request shape.
		if err := openapi3filter.ValidateRequest(t.Context(), input); err != nil {
			t.Fatalf("%s request contract: %v", route.Operation.OperationID, err)
		}
	}
	w := e.expect(
		t,
		req,
		status,
		code,
	)
	if code != "" && status == 422 {
		fields := readBody[api.Error](t, w).FieldErrors
		if fields == nil || len(*fields) == 0 {
			t.Fatal("validation error has no field errors")
		}
	}
	if status == 429 {
		delay, err := strconv.Atoi(w.Header().Get("Retry-After"))
		if err != nil || delay <= 0 {
			t.Fatal("invalid Retry-After")
		}
	}
	operationID := route.Operation.OperationID
	switch {
	case status == 401 && (operationID != "login" && operationID != "refresh"):
		if w.Header().Get("WWW-Authenticate") != `Bearer realm="fitquest"` {
			t.Fatal("incorrect challenge for missing bearer token")
		}
	case (status == 204 && operationID == "logout") || (status == 401 && operationID == "refresh"):
		assertCookie(t, w, -1)
	}
	delete(c.remaining[operationID], strconv.Itoa(status))
	return w
}

func (c *contractCoverage) assertComplete(t *testing.T) {
	t.Helper()
	for operation, statuses := range c.remaining {
		for status := range statuses {
			t.Errorf("missing contract response: %s %s", operation, status)
		}
	}
	if !t.Failed() {
		t.Logf("validated %d operation/status combinations for %d operations", c.total, len(c.remaining))
	}
}

type contractRequest struct {
	method string
	path   string
	body   string
}

func (r contractRequest) withToken(token string) *http.Request {
	return catalogRequest(
		r.method,
		r.path,
		token,
		r.body,
	)
}

type contractCheck func(req *http.Request, status int, code api.ErrorCode) *httptest.ResponseRecorder

func (c *contractCoverage) bind(t *testing.T, e *environment) contractCheck {
	t.Helper()
	return func(req *http.Request, status int, code api.ErrorCode) *httptest.ResponseRecorder {
		t.Helper()
		return c.check(
			t,
			e,
			req,
			status,
			code,
		)
	}
}

func TestContractHTTP(t *testing.T) {
	c := newContractCoverage(t)
	check := c.bind(t, setup(t))
	const email = "contract-http@example.test"
	credentials := form(email, password)
	token, cookie := checkContractAccounts(t, check, email)

	workoutBody := workoutForm(workoutTime, workoutExerciseForm(strengthExerciseID, strengthSet))
	created := check(catalogRequest(
		"POST",
		"/workouts",
		token,
		workoutBody,
	), 201, "")
	workoutPath := "/workouts/" + readBody[api.Workout](t, created).Id.String()
	protected := contractProtectedRequests(workoutPath, workoutBody)

	checkContractProtected(check, protected, token)
	checkContractRejections(
		check,
		token,
		workoutPath,
		workoutBody,
	)
	checkContractOrigin(
		check,
		credentials,
		protected,
		token,
	)

	check(catalogRequest(
		"DELETE",
		workoutPath,
		token,
		"",
	), 204, "")
	check(catalogRequest("DELETE", "/exercises/"+strengthExerciseID+"/favorite", token, ""), 204, "")
	check(cookieRequest("/auth/logout", cookie), 204, "")
	checkContractRateLimits(t, c)
	checkContractUnavailable(
		t,
		c,
		protected,
		workoutPath,
		workoutBody,
	)
	c.assertComplete(t)
}

func checkContractAccounts(t *testing.T, check contractCheck, email string) (string, *http.Cookie) {
	t.Helper()
	credentials := form(email, password)
	check(makeRequest("POST", "/auth/register", credentials), 201, "")
	check(makeRequest("POST", "/auth/register", credentials), 409, api.ErrorCodeEmailConflict)
	login := check(makeRequest("POST", "/auth/login", credentials), 200, "")
	cookie := assertCookie(t, login, 86400)
	refresh := check(cookieRequest("/auth/refresh", cookie), 200, "")
	cookie = assertCookie(t, refresh, 86400)
	token := readBody[api.AccessTokenResponse](t, refresh).AccessToken
	check(makeRequest("POST", "/auth/login", form(email, "incorrect")), 401, api.ErrorCodeInvalidCredentials)
	check(cookieRequest("/auth/refresh", nil), 401, api.ErrorCodeSessionRequired)

	return token, cookie
}

func contractProtectedRequests(workoutPath, workoutBody string) []contractRequest {
	exerciseBody := exerciseForm(upperBodyCategory, "Contract exercise", "strength")
	return []contractRequest{
		{method: "GET", path: "/profile", body: ""},
		{method: "PATCH", path: "/profile", body: `{"timeZone":"UTC"}`},
		{method: "GET", path: "/exercise-categories", body: ""},
		{method: "GET", path: "/exercises", body: ""},
		{method: "GET", path: "/exercises/" + strengthExerciseID},
		{method: "GET", path: "/exercises/" + strengthExerciseID + "/history"},
		{method: "PUT", path: "/exercises/" + strengthExerciseID + "/favorite"},
		{method: "DELETE", path: "/exercises/" + strengthExerciseID + "/favorite"},
		{method: "POST", path: "/exercises", body: exerciseBody},
		{method: "GET", path: "/workouts", body: ""},
		{method: "POST", path: "/workouts", body: workoutBody},
		{method: "GET", path: workoutPath, body: ""},
		{method: "PATCH", path: workoutPath, body: workoutBody},
		{method: "DELETE", path: workoutPath, body: ""},
		{method: "GET", path: "/calendar?month=2026-11", body: ""},
	}
}

func checkContractProtected(check contractCheck, protected []contractRequest, token string) {
	for _, r := range protected {
		check(r.withToken(""), 401, api.ErrorCodeSessionRequired)
		status := 200
		switch r.method {
		case "POST":
			status = 201
		case "PUT":
			status = 204
		case "DELETE":
			// Delete after validation of the other operation/status combinations.
			continue
		}
		check(r.withToken(token), status, "")
	}

}

func checkContractRejections(
	check contractCheck,
	token, workoutPath, workoutBody string,
) {
	missingPath := "/workouts/" + uuid.NewString()
	// Contract rejection cases use ordinary invalid application input.
	rejections := []struct {
		request contractRequest
		status  int
		code    api.ErrorCode
	}{
		{
			request: contractRequest{method: "POST", path: "/auth/register", body: "{"},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "POST", path: "/auth/login", body: "{"},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "POST", path: "/auth/register", body: "{}"},
			status:  422, code: api.ErrorCodeValidationFailed,
		},
		{
			request: contractRequest{method: "POST", path: "/auth/login", body: "{}"},
			status:  422, code: api.ErrorCodeValidationFailed,
		},
		{
			request: contractRequest{method: "PATCH", path: "/profile", body: "{"},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "PATCH", path: "/profile", body: `{"timeZone":"invalid/zone"}`},
			status:  422, code: api.ErrorCodeValidationFailed,
		},
		{
			request: contractRequest{method: "GET", path: "/exercises?categoryId=invalid", body: ""},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "GET", path: "/exercises/invalid"},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "GET", path: "/exercises/" + uuid.NewString()},
			status:  404, code: api.ErrorCodeNotFound,
		},
		{
			request: contractRequest{method: "POST", path: "/exercises", body: "{"},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "POST", path: "/exercises", body: "{}"},
			status:  422, code: api.ErrorCodeValidationFailed,
		},
		{
			request: contractRequest{
				method: "POST",
				path:   "/exercises",
				body:   exerciseForm(uuid.NewString(), "Missing category", "strength"),
			},
			status: 404, code: api.ErrorCodeNotFound,
		},
		{
			request: contractRequest{method: "GET", path: "/exercises/" + strengthExerciseID + "/history?from=invalid"},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "GET", path: "/workouts?limit=0", body: ""},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "POST", path: "/workouts", body: "{"},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "POST", path: "/workouts", body: `{"startedAt":"2026-11-30T20:15:00Z"}`},
			status:  422, code: api.ErrorCodeValidationFailed,
		},
		{
			request: contractRequest{
				method: "POST",
				path:   "/workouts",
				body:   workoutForm(workoutTime, workoutExerciseForm(uuid.NewString(), strengthSet)),
			},
			status: 404, code: api.ErrorCodeNotFound,
		},
		{
			request: contractRequest{method: "GET", path: "/workouts/invalid", body: ""},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "GET", path: missingPath, body: ""},
			status:  404, code: api.ErrorCodeNotFound,
		},
		{
			request: contractRequest{method: "PATCH", path: workoutPath, body: "{"},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "PATCH", path: workoutPath, body: `{"startedAt":"2026-11-30T20:15:00Z"}`},
			status:  422, code: api.ErrorCodeValidationFailed,
		},
		{
			request: contractRequest{method: "PATCH", path: missingPath, body: workoutBody},
			status:  404, code: api.ErrorCodeNotFound,
		},
		{
			request: contractRequest{method: "DELETE", path: "/workouts/invalid", body: ""},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "DELETE", path: missingPath, body: ""},
			status:  404, code: api.ErrorCodeNotFound,
		},
		{
			request: contractRequest{method: "GET", path: "/calendar", body: ""},
			status:  400, code: api.ErrorCodeBadRequest,
		},
		{
			request: contractRequest{method: "GET", path: "/calendar?month=0000-01", body: ""},
			status:  422, code: api.ErrorCodeValidationFailed,
		},
	}
	for _, method := range []string{"PUT", "DELETE"} {
		check(catalogRequest(method, "/exercises/invalid/favorite", token, ""), 400, api.ErrorCodeBadRequest)
		check(catalogRequest(method, "/exercises/"+uuid.NewString()+"/favorite", token, ""), 404, api.ErrorCodeNotFound)
	}
	for _, test := range rejections {
		check(test.request.withToken(token), test.status, test.code)
	}

}

func checkContractOrigin(
	check contractCheck,
	credentials string,
	protected []contractRequest,
	token string,
) {
	mutations := []contractRequest{
		{method: "POST", path: "/auth/register", body: credentials},
		{method: "POST", path: "/auth/login", body: credentials},
		{method: "POST", path: "/auth/refresh", body: ""},
		{method: "POST", path: "/auth/logout", body: ""},
	}
	for _, r := range protected {
		if r.method != "GET" {
			mutations = append(mutations, r)
		}
	}
	for _, r := range mutations {
		req := r.withToken(token)
		req.Header.Del("Origin")
		check(req, 403, api.ErrorCodeOriginRejected)
	}

}

func checkContractRateLimits(t *testing.T, c *contractCoverage) {
	t.Helper()

	// Exercise 429 separately so limits cannot interfere with other scenarios.
	limited := setup(t)
	for _, limit := range []struct {
		path  string
		count int
	}{
		{path: "/auth/register", count: 10},
		{path: "/auth/login", count: 30},
	} {
		for range limit.count {
			limited.expect(
				t,
				makeRequest("POST", limit.path, "{"),
				400,
				api.ErrorCodeBadRequest,
			)
		}
		c.check(
			t,
			limited,
			makeRequest("POST", limit.path, "{"),
			429,
			api.ErrorCodeRateLimited,
		)
	}

}

func checkContractUnavailable(
	t *testing.T,
	c *contractCoverage,
	protected []contractRequest,
	workoutPath, workoutBody string,
) {
	t.Helper()
	// Only this environment's connection pool is closed. The dedicated database
	// and existing test stacks are left untouched.
	failed := setup(t)
	failed.register(t, "contract-db-failure@example.test")
	session, sessionCookie := failed.login(t, "contract-db-failure@example.test", nil)
	failedWorkout := createTestWorkout(t, failed, session.AccessToken, workoutBody)
	failed.pool.Close()
	for _, r := range protected {
		if r.path == workoutPath {
			r.path = "/workouts/" + failedWorkout.Id.String()
		}
		c.check(
			t,
			failed,
			r.withToken(session.AccessToken),
			500,
			api.ErrorCodeInternalError,
		)
	}
	c.check(
		t,
		failed,
		makeRequest("POST", "/auth/register", form("contract-db-unavailable@example.test", password)),
		500,
		api.ErrorCodeInternalError,
	)
	c.check(
		t,
		failed,
		makeRequest("POST", "/auth/login", form("contract-db-failure@example.test", password)),
		500,
		api.ErrorCodeInternalError,
	)
	c.check(
		t,
		failed,
		cookieRequest("/auth/refresh", sessionCookie),
		500,
		api.ErrorCodeInternalError,
	)
	c.check(
		t,
		failed,
		cookieRequest("/auth/logout", sessionCookie),
		500,
		api.ErrorCodeInternalError,
	)
}
