//go:build integration

package server_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
)

const (
	strengthExerciseID = "50fcfdbe-c90f-5eef-bc04-cc794b1f0330"
	cardioExerciseID   = "31114a1c-91db-5f94-9012-4c057336f45c"
	workoutTime        = "2026-11-30T22:15:00.123456+02:00"
	strengthSet        = `{"type":"strength","repetitions":10,"weightGrams":0}`
	cardioSets         = `{"type":"cardio","durationSeconds":1},{"type":"cardio","durationSeconds":604800,"distanceMeters":0}`
)

func workoutForm(startedAt string, exercises ...string) string {
	return fmt.Sprintf(`{"startedAt":%q,"exercises":[%s]}`, startedAt, strings.Join(exercises, ","))
}

func workoutExerciseForm(id, sets string) string {
	return fmt.Sprintf(`{"exerciseId":%q,"sets":[%s]}`, id, sets)
}

func existingWorkoutExerciseForm(id uuid.UUID, exerciseID, sets string) string {
	return fmt.Sprintf(`{"id":%q,"exerciseId":%q,"sets":[%s]}`, id.String(), exerciseID, sets)
}

func expectValidWorkoutRequest(t *testing.T, e *environment, req *http.Request, status int) *httptest.ResponseRecorder {
	t.Helper()
	route, params, err := e.routes.FindRoute(req)
	if err != nil {
		t.Fatal(err)
	}
	input := &openapi3filter.RequestValidationInput{
		Request:    req,
		Route:      route,
		PathParams: params,
		Options:    &openapi3filter.Options{AuthenticationFunc: openapi3filter.NoopAuthenticationFunc},
	}
	if err := openapi3filter.ValidateRequest(t.Context(), input); err != nil {
		t.Fatalf("%s %s does not match the request contract: %v", req.Method, req.URL.Path, err)
	}
	return e.expect(t, req, status, "")
}

func createTestWorkout(t *testing.T, e *environment, token, body string) api.Workout {
	t.Helper()
	return readBody[api.Workout](t, expectValidWorkoutRequest(t, e, catalogRequest("POST", "/workouts", token, body), 201))
}

func getTestWorkout(t *testing.T, e *environment, token, path string) api.Workout {
	t.Helper()
	return readBody[api.Workout](t, expectValidWorkoutRequest(t, e, catalogRequest("GET", path, token, ""), 200))
}

func getWorkoutHistory(t *testing.T, e *environment, token, query string) api.WorkoutHistory {
	t.Helper()
	return readBody[api.WorkoutHistory](t, expectValidWorkoutRequest(t, e, catalogRequest("GET", "/workouts"+query, token, ""), 200))
}

func metricEquals(recorded *int, want int) bool {
	return recorded != nil && *recorded == want
}

func TestIncompleteWorkoutSetsRoundTrip(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "partial-workouts@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	token := session.AccessToken
	strength := `{"type":"strength"},{"type":"strength","weightGrams":0},{"type":"strength","repetitions":2},` + strengthSet
	cardio := `{"type":"cardio"},{"type":"cardio","distanceMeters":0},` + cardioSets
	input := workoutForm(workoutTime,
		workoutExerciseForm(strengthExerciseID, ""),
		workoutExerciseForm(strengthExerciseID, strength),
		workoutExerciseForm(cardioExerciseID, cardio),
	)
	created := createTestWorkout(t, e, token, input)
	path := "/workouts/" + created.Id.String()
	stored := getTestWorkout(t, e, token, path)
	if len(stored.Exercises) != 3 || !reflect.DeepEqual(stored, created) {
		t.Fatalf("unexpected stored exercises: %+v", stored.Exercises)
	}

	for i, rows := range []string{"", strength, cardio} {
		var expected, actual []map[string]any
		if err := json.Unmarshal([]byte("["+rows+"]"), &expected); err != nil {
			t.Fatal(err)
		}
		encoded, err := json.Marshal(stored.Exercises[i].Sets)
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(encoded, &actual); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(actual, expected) {
			t.Errorf("exercise %d: stored sets %v, expected %v", i, actual, expected)
		}
	}

	updated := workoutForm(workoutTime,
		existingWorkoutExerciseForm(stored.Exercises[0].Id, strengthExerciseID, strengthSet),
		existingWorkoutExerciseForm(stored.Exercises[2].Id, cardioExerciseID, ""),
	)
	w := expectValidWorkoutRequest(t, e, catalogRequest("PATCH", path, token, updated), 200)
	after := getTestWorkout(t, e, token, path)
	if !reflect.DeepEqual(readBody[api.Workout](t, w), after) ||
		len(after.Exercises) != 2 || len(after.Exercises[0].Sets) != 1 || len(after.Exercises[1].Sets) != 0 {
		t.Fatalf("unexpected updated exercises: %+v", after.Exercises)
	}
}

func TestEmptyWorkoutLifecycleAndIsolation(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "empty-workout-owner@example.test")
	other := e.register(t, "empty-workout-other@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	otherSession, _ := e.login(t, string(other.Email), nil)
	token, otherToken := session.AccessToken, otherSession.AccessToken
	exercise := workoutExerciseForm(strengthExerciseID, strengthSet)
	previous := createTestWorkout(t, e, token, workoutForm("2026-11-30T10:00:00Z", exercise))
	empty := workoutForm(workoutTime)
	created := createTestWorkout(t, e, token, empty)
	path := "/workouts/" + created.Id.String()
	if created.Exercises == nil || len(created.Exercises) != 0 {
		t.Fatalf("expected an empty exercise list, got %+v", created)
	}
	if got := created.StartedAt.Format(time.RFC3339Nano); got != "2026-11-30T20:15:00.123456Z" {
		t.Fatalf("unexpected start time %s", got)
	}

	assertStored := func(want api.Workout) {
		t.Helper()
		if got := getTestWorkout(t, e, token, path); !reflect.DeepEqual(got, want) {
			t.Fatalf("unexpected stored workout: %+v, want %+v", got, want)
		}
	}
	assertListed := func() {
		t.Helper()
		history := getWorkoutHistory(t, e, token, "")
		want := []api.WorkoutSummary{
			{Id: created.Id, StartedAt: created.StartedAt},
			{Id: previous.Id, StartedAt: previous.StartedAt},
		}
		if !reflect.DeepEqual(history.Items, want) {
			t.Fatalf("unexpected workout history: %+v", history)
		}
		assertCalendarDay(t, getCalendar(t, e, token, "2026-11"), "2026-11-30", previous.Id, created.Id)
	}
	assertExerciseHistory := func(want ...uuid.UUID) {
		t.Helper()
		req := catalogRequest("GET", "/exercises/"+strengthExerciseID+"/history", token, "")
		page := readBody[api.ExerciseHistory](t, expectValidWorkoutRequest(t, e, req, 200))
		ids := make([]uuid.UUID, 0, len(page.Items))
		for _, item := range page.Items {
			ids = append(ids, item.WorkoutId)
		}
		if !slices.Equal(ids, want) {
			t.Fatalf("unexpected exercise history: %+v, want %v", page, want)
		}
	}
	replace := func(body string) api.Workout {
		t.Helper()
		req := catalogRequest("PATCH", path, token, body)
		got := readBody[api.Workout](t, expectValidWorkoutRequest(t, e, req, 200))
		if got.Id != created.Id || !got.StartedAt.Equal(created.StartedAt) {
			t.Fatalf("workout identity or start time changed: %+v", got)
		}
		return got
	}

	assertStored(created)
	assertListed()
	assertExerciseHistory(previous.Id)
	e.expect(t, catalogRequest("GET", path, otherToken, ""), 404, api.ErrorCodeNotFound)
	e.expect(t, catalogRequest("PATCH", path, otherToken, empty), 404, api.ErrorCodeNotFound)
	e.expect(t, catalogRequest("DELETE", path, otherToken, ""), 404, api.ErrorCodeNotFound)
	if got := getWorkoutHistory(t, e, otherToken, ""); len(got.Items) != 0 {
		t.Fatalf("another owner's empty workout in history: %+v", got)
	}
	if got := getCalendar(t, e, otherToken, "2026-11"); len(got.Days) != 0 {
		t.Fatalf("another owner's empty workout in calendar: %+v", got)
	}

	populated := workoutForm(workoutTime, exercise)
	added := replace(populated)
	if len(added.Exercises) != 1 || len(added.Exercises[0].Sets) != 1 {
		t.Fatalf("exercise not added: %+v", added)
	}
	assertStored(added)
	assertExerciseHistory(created.Id, previous.Id)

	// Invalid requests cannot silently clear the workout.
	for _, body := range []string{
		`{"startedAt":"2026-11-30T20:15:00Z"}`,
		`{"exercises":[]}`,
	} {
		e.expect(t, catalogRequest("PATCH", path, token, body), 422, api.ErrorCodeValidationFailed)
	}
	for _, value := range []string{"null", "{}", "1"} {
		body := strings.Replace(empty, "[]", value, 1)
		e.expect(t, catalogRequest("PATCH", path, token, body), 400, api.ErrorCodeBadRequest)
		e.expect(t, catalogRequest("POST", "/workouts", token, body), 400, api.ErrorCodeBadRequest)
	}
	assertStored(added)

	if cleared := replace(empty); !reflect.DeepEqual(cleared, created) {
		t.Fatalf("empty workout changed: %+v", cleared)
	}
	assertWorkoutChildrenDeleted(t, e, added.Exercises[0].Id)
	assertStored(created)
	assertListed()
	assertExerciseHistory(previous.Id)

	readded := replace(populated)
	if len(readded.Exercises) != 1 || readded.Exercises[0].Id == added.Exercises[0].Id {
		t.Fatalf("exercise not recreated: %+v", readded)
	}
	assertStored(readded)
	assertExerciseHistory(created.Id, previous.Id)
	replace(empty)
	assertWorkoutChildrenDeleted(t, e, readded.Exercises[0].Id)
	expectValidWorkoutRequest(t, e, catalogRequest("DELETE", path, token, ""), 204)
	e.expect(t, catalogRequest("GET", path, token, ""), 404, api.ErrorCodeNotFound)
	if history := getWorkoutHistory(t, e, token, ""); len(history.Items) != 1 || history.Items[0].Id != previous.Id {
		t.Fatalf("unexpected history after deletion: %+v", history)
	}
	assertCalendarDay(t, getCalendar(t, e, token, "2026-11"), "2026-11-30", previous.Id)
	assertExerciseHistory(previous.Id)
	if got := getTestWorkout(t, e, token, "/workouts/"+previous.Id.String()); !reflect.DeepEqual(got, previous) {
		t.Fatalf("previous workout changed: %+v", got)
	}
}

func TestWorkoutLifecycleAndIsolation(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "workout-owner@example.test")
	other := e.register(t, "workout-other@example.test")
	ownerSession, _ := e.login(t, string(owner.Email), nil)
	otherSession, _ := e.login(t, string(other.Email), nil)
	token := ownerSession.AccessToken
	otherToken := otherSession.AccessToken
	const originalName = "Личная жимовая запись для проверки снимка"
	personal := readBody[api.Exercise](t, e.expect(t, catalogRequest("POST", "/exercises", token,
		exerciseForm(upperBodyCategory, originalName, "strength")), 201, ""))
	catalogID := personal.Id.String()
	body := workoutForm(workoutTime, workoutExerciseForm(catalogID, strengthSet), workoutExerciseForm(cardioExerciseID, cardioSets))
	e.expect(t, catalogRequest("POST", "/workouts", otherToken, body), 404, api.ErrorCodeNotFound)
	created := createTestWorkout(t, e, token, body)
	path := "/workouts/" + created.Id.String()
	if got := created.StartedAt.Format(time.RFC3339Nano); got != "2026-11-30T20:15:00.123456Z" {
		t.Fatalf("unexpected start time %s", got)
	}
	if len(created.Exercises) != 2 || created.Exercises[0].Name != originalName {
		t.Fatalf("unexpected workout exercises: %+v", created.Exercises)
	}
	press, run := created.Exercises[0], created.Exercises[1]
	strength, err := press.Sets[0].AsStrengthSet()
	if err != nil || !metricEquals(strength.Repetitions, 10) || !metricEquals(strength.WeightGrams, 0) {
		t.Fatalf("unexpected strength set: %+v, %v", strength, err)
	}
	cardio, err := run.Sets[0].AsCardioSet()
	if err != nil || !metricEquals(cardio.DurationSeconds, 1) || cardio.DistanceMeters != nil {
		t.Fatalf("unexpected cardio set: %+v, %v", cardio, err)
	}
	cardio, err = run.Sets[1].AsCardioSet()
	if err != nil || !metricEquals(cardio.DurationSeconds, 604800) || !metricEquals(cardio.DistanceMeters, 0) {
		t.Fatalf("unexpected cardio set with zero distance: %+v, %v", cardio, err)
	}

	e.expect(t, catalogRequest("POST", "/workouts", otherToken, workoutForm(workoutTime,
		workoutExerciseForm(uuid.NewString(), strengthSet))), 404, api.ErrorCodeNotFound)
	for _, id := range []uuid.UUID{created.Id, uuid.New()} {
		otherPath := "/workouts/" + id.String()
		e.expect(t, catalogRequest("GET", otherPath, otherToken, ""), 404, api.ErrorCodeNotFound)
		e.expect(t, catalogRequest("PATCH", otherPath, otherToken, workoutForm(workoutTime,
			workoutExerciseForm(strengthExerciseID, strengthSet))), 404, api.ErrorCodeNotFound)
		e.expect(t, catalogRequest("DELETE", otherPath, otherToken, ""), 404, api.ErrorCodeNotFound)
	}
	if got := getWorkoutHistory(t, e, otherToken, ""); got.Items == nil || len(got.Items) != 0 || got.NextCursor != nil {
		t.Fatalf("unexpected history for other owner: %+v", got)
	}
	if got := getTestWorkout(t, e, token, path); !reflect.DeepEqual(got, created) {
		t.Fatalf("stored workout changed: %+v", got)
	}

	// Simulate a later catalog revision without changing the saved workout.
	if _, err := e.pool.Exec(t.Context(), "UPDATE exercises SET name = 'Обновлённое упражнение', type = 'cardio' WHERE id = $1", personal.Id); err != nil {
		t.Fatal(err)
	}
	_, err = e.pool.Exec(t.Context(), "DELETE FROM exercises WHERE id = $1", personal.Id)
	assertWorkoutSQLState(t, err, "23503")
	update := workoutForm(workoutTime,
		existingWorkoutExerciseForm(run.Id, cardioExerciseID, `{"type":"cardio","durationSeconds":12,"distanceMeters":1000000}`),
		existingWorkoutExerciseForm(press.Id, catalogID, `{"type":"strength","repetitions":10000,"weightGrams":2000000}`))
	updated := readBody[api.Workout](t, expectValidWorkoutRequest(t, e, catalogRequest("PATCH", path, token, update), 200))
	if len(updated.Exercises) != 2 || updated.Exercises[0].Id != run.Id || updated.Exercises[1].Id != press.Id ||
		updated.Exercises[1].Name != originalName || updated.Exercises[1].Type != api.ExerciseTypeStrength ||
		len(updated.Exercises[0].Sets) != 1 {
		t.Fatalf("reorder, set removal or preserved snapshot is incorrect: %+v", updated)
	}
	stored := getTestWorkout(t, e, token, path)
	if !reflect.DeepEqual(stored, updated) {
		t.Fatalf("updated workout did not survive retrieval: %+v", stored)
	}
	cardio, err = stored.Exercises[0].Sets[0].AsCardioSet()
	if err != nil || !metricEquals(cardio.DurationSeconds, 12) || !metricEquals(cardio.DistanceMeters, 1000000) {
		t.Fatalf("maximum distance was not preserved: %+v, %v", cardio, err)
	}
	strength, err = stored.Exercises[1].Sets[0].AsStrengthSet()
	if err != nil || !metricEquals(strength.Repetitions, 10000) || !metricEquals(strength.WeightGrams, 2000000) {
		t.Fatalf("maximum strength values were not preserved: %+v, %v", strength, err)
	}

	replace := workoutForm(workoutTime,
		existingWorkoutExerciseForm(press.Id, cardioExerciseID, cardioSets),
		workoutExerciseForm(strengthExerciseID, strengthSet))
	replaced := readBody[api.Workout](t, expectValidWorkoutRequest(t, e, catalogRequest("PATCH", path, token, replace), 200))
	if len(replaced.Exercises) != 2 || replaced.Exercises[0].Id != press.Id ||
		replaced.Exercises[0].ExerciseId != run.ExerciseId || replaced.Exercises[0].Name != run.Name ||
		replaced.Exercises[0].Type != api.ExerciseTypeCardio || replaced.Exercises[1].Id == run.Id ||
		replaced.Exercises[1].Id == press.Id {
		t.Fatalf("exercise replacement or insertion is incorrect: %+v", replaced)
	}
	assertWorkoutChildrenDeleted(t, e, run.Id)
	expectValidWorkoutRequest(t, e, catalogRequest("DELETE", path, token, ""), 204)
	e.expect(t, catalogRequest("GET", path, token, ""), 404, api.ErrorCodeNotFound)
	if got := getWorkoutHistory(t, e, token, ""); got.Items == nil || len(got.Items) != 0 {
		t.Fatalf("deleted workout in owner history: %+v", got)
	}
	assertWorkoutChildrenDeleted(t, e, replaced.Exercises[0].Id, replaced.Exercises[1].Id)
	if strings.Contains(e.log.String(), originalName) || strings.Contains(e.log.String(), workoutTime) {
		t.Fatal("request log contains workout data")
	}
}

func assertWorkoutChildrenDeleted(t *testing.T, e *environment, ids ...uuid.UUID) {
	t.Helper()
	for _, id := range ids {
		var count int
		err := e.pool.QueryRow(t.Context(), `
			SELECT (SELECT count(*) FROM workout_exercises WHERE id = $1)
			     + (SELECT count(*) FROM workout_sets WHERE workout_exercise_id = $1)
		`, id).Scan(&count)
		if err != nil || count != 0 {
			t.Fatalf("remaining workout exercise or set rows: %d, %v", count, err)
		}
	}
}

func TestWorkoutHTTPValidation(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "workout-validation@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	token := session.AccessToken
	valid := workoutForm(workoutTime, workoutExerciseForm(strengthExerciseID, strengthSet))
	r := catalogRequest("POST", "/workouts", "", "{")
	r.Header.Del("Origin")
	e.expect(t, r, 403, api.ErrorCodeOriginRejected)
	e.expect(t, catalogRequest("POST", "/workouts", "", "{"), 401, api.ErrorCodeSessionRequired)
	e.expect(t, catalogRequest("GET", "/workouts", "", ""), 401, api.ErrorCodeSessionRequired)
	e.expect(t, catalogRequest("GET", "/workouts/bad-id", token, ""), 400, api.ErrorCodeBadRequest)

	for _, body := range []string{
		`{`,
		valid + " " + valid,
		strings.Replace(valid, `"type":"strength"`, `"type":"strength","type":"cardio"`, 1),
		strings.Replace(valid, `"weightGrams":0`, `"weightGrams":0,"ownerId":"unexpected"`, 1),
		strings.Replace(valid, `"weightGrams":0`, `"weightGrams":null`, 1),
		workoutForm("2026-11-30T22:15:00", workoutExerciseForm(strengthExerciseID, strengthSet)),
		valid + strings.Repeat(" ", 1<<20),
	} {
		e.expect(t, catalogRequest("POST", "/workouts", token, body), 400, api.ErrorCodeBadRequest)
	}

	for _, test := range []struct {
		body  string
		field string
	}{
		{`{"startedAt":"2026-11-30T20:15:00Z"}`, "/exercises"},
		{`{"exercises":[]}`, "/startedAt"},
		{workoutForm(workoutTime, fmt.Sprintf(`{"exerciseId":%q}`, strengthExerciseID)), "/exercises/0/sets"},
		{workoutForm(workoutTime, workoutExerciseForm(strengthExerciseID, `{"type":"strength","repetitions":0,"weightGrams":1}`)), "/exercises/0/sets/0/repetitions"},
		{workoutForm(workoutTime, workoutExerciseForm(strengthExerciseID, `{"type":"strength","weightGrams":-1}`)), "/exercises/0/sets/0/weightGrams"},
		{workoutForm(workoutTime, workoutExerciseForm(cardioExerciseID, `{"type":"cardio","durationSeconds":604801}`)), "/exercises/0/sets/0/durationSeconds"},
	} {
		w := e.expect(t, catalogRequest("POST", "/workouts", token, test.body), 422, api.ErrorCodeValidationFailed)
		assertWorkoutFieldError(t, readBody[api.Error](t, w), test.field)
	}
	e.expect(t, catalogRequest("POST", "/workouts", token,
		workoutForm(workoutTime, workoutExerciseForm(strengthExerciseID, cardioSets))), 422, api.ErrorCodeValidationFailed)

	for _, query := range []string{"?limit=0", "?limit=101", "?limit=1&limit=2", "?cursor=", "?cursor=bogus", "?cursor=a&cursor=b"} {
		e.expect(t, catalogRequest("GET", "/workouts"+query, token, ""), 400, api.ErrorCodeBadRequest)
	}
	if got := getWorkoutHistory(t, e, token, ""); len(got.Items) != 0 {
		t.Fatalf("invalid requests created workouts: %+v", got)
	}
	created := createTestWorkout(t, e, token, valid)
	another := createTestWorkout(t, e, token, valid)
	path := "/workouts/" + created.Id.String()
	same := existingWorkoutExerciseForm(created.Exercises[0].Id, strengthExerciseID, strengthSet)
	e.expect(t, catalogRequest("PATCH", path, token, workoutForm(workoutTime, same, same)), 422, api.ErrorCodeValidationFailed)
	e.expect(t, catalogRequest("PATCH", path, token, workoutForm(workoutTime,
		existingWorkoutExerciseForm(another.Exercises[0].Id, strengthExerciseID, strengthSet))), 404, api.ErrorCodeNotFound)
}

func assertWorkoutFieldError(t *testing.T, err api.Error, path string) {
	t.Helper()
	if err.FieldErrors == nil || !slices.ContainsFunc(*err.FieldErrors, func(field api.FieldError) bool {
		return field.Location == api.Body && field.Field == path
	}) {
		t.Fatalf("missing field error for %s: %v", path, err.FieldErrors)
	}
}

func TestWorkoutHistoryCursor(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "workout-history@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	token := session.AccessToken
	exercise := workoutExerciseForm(strengthExerciseID, strengthSet)
	older := createTestWorkout(t, e, token, workoutForm("2026-11-30T19:00:00Z", exercise))
	var tied []string
	for range 3 {
		tied = append(tied, createTestWorkout(t, e, token, workoutForm(workoutTime, exercise)).Id.String())
	}
	slices.Sort(tied)
	slices.Reverse(tied)
	first := getWorkoutHistory(t, e, token, "?limit=2")
	if len(first.Items) != 2 || first.NextCursor == nil || first.Items[0].Id.String() != tied[0] || first.Items[1].Id.String() != tied[1] {
		t.Fatalf("unexpected initial history order: %+v", first)
	}
	query := "?limit=2&cursor=" + url.QueryEscape(*first.NextCursor)
	unchanged := getWorkoutHistory(t, e, token, query)
	if len(unchanged.Items) != 2 || unchanged.Items[0].Id.String() != tied[2] || unchanged.Items[1].Id != older.Id || unchanged.NextCursor != nil {
		t.Fatalf("unexpected continuation over unchanged records: %+v", unchanged)
	}

	e.expect(t, catalogRequest("DELETE", "/workouts/"+tied[1], token, ""), 204, "")
	olderPath := "/workouts/" + older.Id.String()
	moved := workoutForm("2026-11-30T23:00:00Z", existingWorkoutExerciseForm(older.Exercises[0].Id, strengthExerciseID, strengthSet))
	e.expect(t, catalogRequest("PATCH", olderPath, token, moved), 200, "")
	next := getWorkoutHistory(t, e, token, query)
	if len(next.Items) != 1 || next.Items[0].Id.String() != tied[2] || next.NextCursor != nil {
		t.Fatalf("cursor lost its boundary after delete or move: %+v", next)
	}
	refresh := getWorkoutHistory(t, e, token, "")
	if len(refresh.Items) != 3 || refresh.Items[0].Id != older.Id || refresh.NextCursor != nil {
		t.Fatalf("refresh does not reflect current records: %+v", refresh)
	}
}

func assertWorkoutSQLState(t *testing.T, err error, code string) {
	t.Helper()
	var constraint *pgconn.PgError
	if !errors.As(err, &constraint) || constraint.Code != code {
		t.Fatalf("expected PostgreSQL error %s, got %v", code, err)
	}
}

func TestWorkoutChildWriteRollback(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "workout-rollback@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	token := session.AccessToken
	exercise := workoutExerciseForm(strengthExerciseID, strengthSet)
	before := createTestWorkout(t, e, token, workoutForm(workoutTime, exercise))
	ctx := t.Context()
	setExercise := before.Exercises[0].Id
	invalidSetUpdates := []string{
		"repetitions = 0",
		"weight_grams = -1",
		"duration_seconds = 1",
	}
	for _, change := range invalidSetUpdates {
		_, err := e.pool.Exec(ctx, "UPDATE workout_sets SET "+change+" WHERE workout_exercise_id = $1", setExercise)
		assertWorkoutSQLState(t, err, "23514")
	}
	if _, err := e.pool.Exec(ctx, "ALTER TABLE workout_sets ADD CONSTRAINT test_reject_workout_set CHECK (weight_grams <> 314159)"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := e.pool.Exec(ctx, "ALTER TABLE workout_sets DROP CONSTRAINT test_reject_workout_set"); err != nil {
			t.Error(err)
		}
	})

	path := "/workouts/" + before.Id.String()
	reject := workoutExerciseForm(strengthExerciseID, `{"type":"strength","repetitions":10,"weightGrams":314159}`)
	later := "2026-12-01T22:15:00Z"
	e.expect(t, catalogRequest("POST", "/workouts", token, workoutForm(later, exercise, reject)), 500, api.ErrorCodeInternalError)
	update := existingWorkoutExerciseForm(before.Exercises[0].Id, strengthExerciseID, `{"type":"strength","repetitions":11,"weightGrams":1}`)
	e.expect(t, catalogRequest("PATCH", path, token, workoutForm(later, update, reject)), 500, api.ErrorCodeInternalError)
	if got := getTestWorkout(t, e, token, path); !reflect.DeepEqual(got, before) {
		t.Fatalf("failed replace changed the workout: %+v", got)
	}
	if got := getWorkoutHistory(t, e, token, ""); len(got.Items) != 1 || got.Items[0].Id != before.Id {
		t.Fatalf("failed create left a workout: %+v", got)
	}
}

func TestWorkoutConcurrentReplacements(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "workout-concurrent@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	token := session.AccessToken
	created := createTestWorkout(t, e, token, workoutForm(workoutTime,
		workoutExerciseForm(strengthExerciseID, strengthSet), workoutExerciseForm(cardioExerciseID, cardioSets)))
	path := "/workouts/" + created.Id.String()
	press, run := created.Exercises[0].Id, created.Exercises[1].Id
	pressForm := existingWorkoutExerciseForm(press, strengthExerciseID, strengthSet)
	runForm := existingWorkoutExerciseForm(run, cardioExerciseID, cardioSets)
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	first := catalogRequest("PATCH", path, token, workoutForm("2026-11-30T20:01:00Z", runForm, pressForm)).WithContext(ctx)
	second := catalogRequest("PATCH", path, token, workoutForm("2026-11-30T20:02:00Z", pressForm, runForm)).WithContext(ctx)
	start := make(chan struct{})
	responses := make(chan *httptest.ResponseRecorder, 2)
	go func() { <-start; responses <- e.send(first) }()
	go func() { <-start; responses <- e.send(second) }()
	close(start)
	var results []api.Workout
	for range 2 {
		select {
		case w := <-responses:
			e.check(t, first, w, 200, "")
			result := readBody[api.Workout](t, w)
			results = append(results, result)
			if len(result.Exercises) != 2 {
				t.Fatalf("expected complete replacement, got %+v", result)
			}
			switch result.StartedAt.Minute() {
			case 1:
				if result.Exercises[0].Id != run || result.Exercises[1].Id != press {
					t.Fatalf("first replacement has unexpected order: %+v", result)
				}
			case 2:
				if result.Exercises[0].Id != press || result.Exercises[1].Id != run {
					t.Fatalf("second replacement has unexpected order: %+v", result)
				}
			default:
				t.Fatalf("unexpected replacement time: %v", result.StartedAt)
			}
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
	}
	stored := getTestWorkout(t, e, token, path)
	if results[0].StartedAt.Equal(results[1].StartedAt) ||
		(!reflect.DeepEqual(stored, results[0]) && !reflect.DeepEqual(stored, results[1])) {
		t.Fatalf("concurrent writes yielded inconsistent results or stored data: %+v", stored)
	}
}

func TestWorkoutWriteAfterSessionRevocation(t *testing.T) {
	for _, method := range []string{"POST", "PATCH"} {
		t.Run(method, func(t *testing.T) {
			e := setup(t)
			owner := e.register(t, "workout-revocation-"+strings.ToLower(method)+"@example.test")
			session, cookie := e.login(t, string(owner.Email), nil)
			body := workoutForm(workoutTime, workoutExerciseForm(strengthExerciseID, strengthSet))
			path := "/workouts"
			var before api.Workout
			if method == "PATCH" {
				before = createTestWorkout(t, e, session.AccessToken, body)
				path += "/" + before.Id.String()
				body = workoutForm("2026-12-01T22:15:00Z", workoutExerciseForm(cardioExerciseID, cardioSets))
			}
			ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
			defer cancel()
			started := make(chan struct{})
			resume := make(chan struct{})
			response := make(chan *httptest.ResponseRecorder, 1)
			req := catalogRequest(method, path, session.AccessToken, "").WithContext(ctx)
			req.Body = io.NopCloser(&gatedExerciseBody{
				reader:  strings.NewReader(body),
				started: started,
				resume:  resume,
				ctx:     ctx,
			})
			go func() { response <- e.send(req) }()
			select {
			case <-started:
			case w := <-response:
				t.Fatalf("workout request finished before reading the body: status %d", w.Code)
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			}
			e.expect(t, cookieRequest("/auth/logout", cookie).WithContext(ctx), 204, "")
			close(resume)
			select {
			case w := <-response:
				e.check(t, req, w, 401, api.ErrorCodeSessionRequired)
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			}

			next, _ := e.login(t, string(owner.Email), nil)
			if method == "PATCH" {
				if after := getTestWorkout(t, e, next.AccessToken, path); !reflect.DeepEqual(after, before) {
					t.Fatalf("request changed workout after revocation: %+v", after)
				}
			} else if history := getWorkoutHistory(t, e, next.AccessToken, ""); len(history.Items) != 0 {
				t.Fatalf("request created workout after revocation: %+v", history)
			}
		})
	}
}

func TestWorkoutAccountDeletion(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "workout-delete-owner@example.test")
	other := e.register(t, "workout-delete-other@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	otherSession, _ := e.login(t, string(other.Email), nil)
	personal := readBody[api.Exercise](t, e.expect(t, catalogRequest("POST", "/exercises", session.AccessToken,
		exerciseForm(upperBodyCategory, "Личное для удаления аккаунта", "strength")), 201, ""))
	mine := createTestWorkout(t, e, session.AccessToken, workoutForm(workoutTime,
		workoutExerciseForm(personal.Id.String(), strengthSet)))
	theirs := createTestWorkout(t, e, otherSession.AccessToken, workoutForm(workoutTime,
		workoutExerciseForm(strengthExerciseID, strengthSet)))
	if err := e.operator.SetAccountActive(t.Context(), owner.Id, false); err != nil {
		t.Fatal(err)
	}
	if err := e.operator.DeleteAccount(t.Context(), owner.Id); err != nil {
		t.Fatal(err)
	}

	assertWorkoutChildrenDeleted(t, e, mine.Exercises[0].Id)
	var count int
	err := e.pool.QueryRow(t.Context(), `
		SELECT (SELECT count(*) FROM workouts WHERE id = $1)
		     + (SELECT count(*) FROM exercises WHERE id = $2)
	`, mine.Id, personal.Id).Scan(&count)
	if err != nil || count != 0 {
		t.Fatalf("account deletion left workout or personal exercise rows: %d, %v", count, err)
	}
	path := "/workouts/" + theirs.Id.String()
	if got := getTestWorkout(t, e, otherSession.AccessToken, path); !reflect.DeepEqual(got, theirs) {
		t.Fatalf("account deletion changed another owner's workout: %+v", got)
	}
}
