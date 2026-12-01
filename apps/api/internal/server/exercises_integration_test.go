//go:build integration

package server_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
	exercises "github.com/opusdvs/fitquest/apps/api/internal/exercises/app"
	exercisedb "github.com/opusdvs/fitquest/apps/api/internal/exercises/postgres"
)

const upperBodyCategory = "38f6197a-d7a3-479c-b99b-e9ed0d7f0020"

func catalogRequest(method, path, token, body string) *http.Request {
	r := makeRequest(method, path, body)
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	return r
}

func exerciseForm(category, name, kind string) string {
	body, err := json.Marshal(map[string]string{"categoryId": category, "name": name, "type": kind})
	if err != nil {
		panic(err)
	}
	return string(body)
}

func TestExerciseCatalogIsolation(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "catalog-owner@example.test")
	other := e.register(t, "catalog-other@example.test")
	ownerSession, ownerCookie := e.login(t, string(owner.Email), nil)
	otherSession, _ := e.login(t, string(other.Email), nil)
	ctx := t.Context()

	list := func(path, token string) api.Exercises {
		t.Helper()
		return readBody[api.Exercises](t, e.expect(t, catalogRequest("GET", path, token, ""), 200, ""))
	}
	categories := readBody[api.ExerciseCategories](t,
		e.expect(t, catalogRequest("GET", "/exercise-categories", ownerSession.AccessToken, ""), 200, ""))
	var codes []string
	for _, category := range categories {
		codes = append(codes, category.Code)
	}
	if !slices.Equal(codes, []string{"cardio", "lower-body", "upper-body"}) {
		t.Fatalf("unexpected categories: %v", categories)
	}
	presets := list("/exercises", ownerSession.AccessToken)
	var cardioCount int
	for _, item := range presets {
		if item.Scope != api.Preset {
			t.Fatalf("unexpected scope: %s", item.Scope)
		}
		if item.Type == api.ExerciseTypeCardio {
			cardioCount++
		}
	}
	if len(presets) != 6 || cardioCount != 2 || !slices.Equal(presets, list("/exercises", otherSession.AccessToken)) {
		t.Fatal("both users should see the same six presets, including two cardio exercises")
	}

	create := func(token, name string) api.Exercise {
		t.Helper()
		return readBody[api.Exercise](t, e.expect(t,
			catalogRequest("POST", "/exercises", token, exerciseForm(upperBodyCategory, name, "strength")), 201, ""))
	}
	personal := create(ownerSession.AccessToken, "  Жим гантелей　")
	otherPersonal := create(otherSession.AccessToken, "Жим гантелей")
	if personal.Name != "Жим гантелей" || personal.Scope != api.Personal || personal.Id == otherPersonal.Id ||
		personal.Type != api.ExerciseTypeStrength || personal.CategoryId.String() != upperBodyCategory {
		t.Fatalf("unexpected created exercise: %+v", personal)
	}
	e.expect(t, cookieRequest("/auth/logout", ownerCookie), 204, "")
	ownerSession, _ = e.login(t, string(owner.Email), nil)
	for _, path := range []string{"/exercises", "/exercises?categoryId=" + upperBodyCategory} {
		ownerItems := list(path, ownerSession.AccessToken)
		otherItems := list(path, otherSession.AccessToken)
		if strings.Contains(path, "?") {
			if len(ownerItems) != 3 || len(otherItems) != 3 {
				t.Fatal("expected two presets and one personal exercise in the filtered list")
			}
			for _, item := range slices.Concat(ownerItems, otherItems) {
				if item.CategoryId.String() != upperBodyCategory {
					t.Fatalf("category filter returned an exercise from another category: %v", item)
				}
			}
		}
		if !slices.Contains(ownerItems, personal) || slices.Contains(ownerItems, otherPersonal) ||
			!slices.Contains(otherItems, otherPersonal) || slices.Contains(otherItems, personal) {
			t.Fatalf("unexpected personal exercise visibility at %s", path)
		}
	}

	catalog := exercises.New(exercisedb.New(e.pool, e.now))
	shared, err := catalog.FindAvailable(ctx, other.Id, presets[0].Id)
	if err != nil || shared.Name != presets[0].Name || string(shared.Type) != string(presets[0].Type) {
		t.Fatalf("cannot resolve a preset for a workout: %v", err)
	}
	own, err := catalog.FindAvailable(ctx, owner.Id, personal.Id)
	if err != nil || own.ID != personal.Id || own.Name != personal.Name {
		t.Fatalf("cannot resolve own exercise: %v", err)
	}
	for _, id := range []uuid.UUID{personal.Id, uuid.Nil} {
		if _, err := catalog.FindAvailable(ctx, other.Id, id); !errors.Is(err, exercises.ErrNotFound) {
			t.Fatalf("foreign and unknown exercises must return the same error: %v", err)
		}
	}
	if err := e.operator.SetAccountActive(ctx, owner.Id, false); err != nil {
		t.Fatal(err)
	}
	if err := e.operator.DeleteAccount(ctx, owner.Id); err != nil {
		t.Fatal(err)
	}
	if _, err := catalog.FindAvailable(ctx, owner.Id, personal.Id); !errors.Is(err, exercises.ErrNotFound) {
		t.Fatalf("deleted account's exercise remains: %v", err)
	}
	remaining := list("/exercises", otherSession.AccessToken)
	if len(remaining) != len(presets)+1 || !slices.Contains(remaining, otherPersonal) {
		t.Fatal("deletion changed another user's catalog")
	}
	for _, preset := range presets {
		if !slices.Contains(remaining, preset) {
			t.Fatalf("deletion removed preset %s", preset.Id)
		}
	}
}

func TestExerciseCatalogValidation(t *testing.T) {
	e := setup(t)
	account := e.register(t, "catalog-validation@example.test")
	session, _ := e.login(t, string(account.Email), nil)
	token := session.AccessToken

	for _, path := range []string{"/exercise-categories", "/exercises"} {
		e.expect(t, catalogRequest("GET", path, "", ""), 401, api.ErrorCodeSessionRequired)
	}
	post := func(body string) *http.Request { return catalogRequest("POST", "/exercises", token, body) }
	r := catalogRequest("POST", "/exercises", "", "{")
	r.Header.Del("Origin")
	e.expect(t, r, 403, api.ErrorCodeOriginRejected)
	e.expect(t, catalogRequest("POST", "/exercises", "", "{"), 401, api.ErrorCodeSessionRequired)
	r = post(exerciseForm(upperBodyCategory, "Личное", "strength"))
	r.Header.Add("Origin", origin)
	e.expect(t, r, 403, api.ErrorCodeOriginRejected)

	for _, filter := range []string{"", "bad", upperBodyCategory + "&categoryId=" + upperBodyCategory} {
		e.expect(t, catalogRequest("GET", "/exercises?categoryId="+filter, token, ""), 400, api.ErrorCodeBadRequest)
	}
	unknown := uuid.Nil.String()
	w := e.expect(t, catalogRequest("GET", "/exercises?categoryId="+unknown, token, ""), 200, "")
	if w.Body.String() != "[]" {
		t.Fatalf("expected an empty array, got %s", w.Body.String())
	}
	e.expect(t, post(exerciseForm(unknown, "Личное", "cardio")), 404, api.ErrorCodeNotFound)
	e.expect(t, post(exerciseForm("bad", "Личное", "cardio")), 400, api.ErrorCodeBadRequest)
	e.expect(t, post("{"), 400, api.ErrorCodeBadRequest)
	e.expect(t, post(`{"ownerId":"`+account.Id.String()+`"}`), 400, api.ErrorCodeBadRequest)

	w = e.expect(t, post("{}"), 422, api.ErrorCodeValidationFailed)
	fields := readBody[api.Error](t, w).FieldErrors
	if fields == nil || len(*fields) != 3 || (*fields)[0].Field != "/categoryId" ||
		(*fields)[1].Field != "/name" || (*fields)[2].Field != "/type" {
		t.Fatalf("expected errors for all required fields: %v", fields)
	}
	for _, name := range []string{"　 ", strings.Repeat("я", 121), "a\x00b"} {
		e.expect(t, post(exerciseForm(upperBodyCategory, name, "strength")), 422, api.ErrorCodeValidationFailed)
	}
	e.expect(t, post(exerciseForm(upperBodyCategory, "Личное", "other")), 422, api.ErrorCodeValidationFailed)
	w = e.expect(t, catalogRequest("GET", "/exercises", token, ""), 200, "")
	for _, item := range readBody[api.Exercises](t, w) {
		if item.Scope != api.Preset {
			t.Fatal("a rejected request created a personal exercise")
		}
	}
	w = e.expect(t, post(exerciseForm(upperBodyCategory, "　"+strings.Repeat("я", 120), "cardio")), 201, "")
	if item := readBody[api.Exercise](t, w); item.Name != strings.Repeat("я", 120) || item.Type != api.ExerciseTypeCardio {
		t.Fatalf("unexpected exercise at length boundary: %+v", item)
	}
}

type gatedExerciseBody struct {
	reader  *strings.Reader
	started chan struct{}
	resume  <-chan struct{}
	ctx     context.Context
}

func (b *gatedExerciseBody) Read(p []byte) (int, error) {
	if b.started != nil {
		close(b.started)
		b.started = nil
		select {
		case <-b.resume:
		case <-b.ctx.Done():
			return 0, b.ctx.Err()
		}
	}
	return b.reader.Read(p)
}

func TestCreateExerciseAfterSessionRevocation(t *testing.T) {
	for _, action := range []string{"logout", "disable"} {
		t.Run(action, func(t *testing.T) {
			e := setup(t)
			account := e.register(t, "catalog-"+action+"@example.test")
			session, cookie := e.login(t, string(account.Email), nil)

			// The handler starts reading the body after the initial bearer check.
			ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
			defer cancel()
			started := make(chan struct{})
			resume := make(chan struct{})
			response := make(chan *httptest.ResponseRecorder, 1)
			req := catalogRequest("POST", "/exercises", session.AccessToken, "").WithContext(ctx)
			req.Body = io.NopCloser(&gatedExerciseBody{
				reader:  strings.NewReader(exerciseForm(upperBodyCategory, "Личное", "strength")),
				started: started,
				resume:  resume,
				ctx:     ctx,
			})
			go func() { response <- e.send(req) }()
			select {
			case <-started:
			case w := <-response:
				t.Fatalf("request finished before reading the body: status %d", w.Code)
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			}

			if action == "logout" {
				e.expect(t, cookieRequest("/auth/logout", cookie).WithContext(ctx), 204, "")
			} else if err := e.operator.SetAccountActive(ctx, account.Id, false); err != nil {
				t.Fatal(err)
			}
			close(resume)
			select {
			case w := <-response:
				e.check(t, req, w, 401, api.ErrorCodeSessionRequired)
				if got := w.Header().Get("WWW-Authenticate"); got != `Bearer realm="fitquest", error="invalid_token"` {
					t.Fatalf("unexpected WWW-Authenticate: %q", got)
				}
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			}

			if action == "disable" {
				if err := e.operator.SetAccountActive(ctx, account.Id, true); err != nil {
					t.Fatal(err)
				}
			}
			nextSession, _ := e.login(t, string(account.Email), nil)
			w := e.expect(t, catalogRequest("GET", "/exercises", nextSession.AccessToken, ""), 200, "")
			for _, item := range readBody[api.Exercises](t, w) {
				if item.Scope != api.Preset {
					t.Fatal("a request with a revoked session created a personal exercise")
				}
			}
		})
	}
}
