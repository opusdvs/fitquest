//go:build integration

package server_test

import (
	"net/url"
	"reflect"
	"testing"

	"github.com/opusdvs/fitquest/apps/api/internal/api"
)

func TestExerciseHistory(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "exercise-history-owner@example.test")
	other := e.register(t, "exercise-history-other@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	otherSession, _ := e.login(t, string(other.Email), nil)
	path := "/exercises/" + strengthExerciseID + "/history"
	get := func(token string, q url.Values) api.ExerciseHistory {
		t.Helper()
		req := catalogRequest("GET", path+"?"+q.Encode(), token, "")
		return readBody[api.ExerciseHistory](t, expectValidWorkoutRequest(t, e, req, 200))
	}
	const early = "2026-11-30T06:00:00Z"
	const later = "2026-11-30T19:00:00Z"
	const current = "2026-11-30T20:00:00Z"
	strength := workoutExerciseForm(strengthExerciseID, strengthSet)
	empty := workoutExerciseForm(strengthExerciseID, `{"type":"strength"}`)
	partial := workoutExerciseForm(strengthExerciseID, `{"type":"strength","weightGrams":0}`)
	older := createTestWorkout(t, e, session.AccessToken, workoutForm(early, strength))
	visible := createTestWorkout(t, e, session.AccessToken, workoutForm(later,
		empty, workoutExerciseForm(cardioExerciseID, cardioSets), partial, strength))
	editing := createTestWorkout(t, e, session.AccessToken, workoutForm(current, strength))
	createTestWorkout(t, e, session.AccessToken, workoutForm("2026-11-30T19:30:00Z", empty))
	createTestWorkout(t, e, session.AccessToken, workoutForm("2026-12-01T10:00:00Z", strength))
	if page := get(otherSession.AccessToken, nil); page.Items == nil || len(page.Items) != 0 {
		t.Fatalf("first use: %+v", page)
	}
	createTestWorkout(t, e, otherSession.AccessToken, workoutForm("2026-11-30T19:45:00Z", strength))

	bounds := url.Values{"before": {current}, "limit": {"1"}, "from": {early}}
	first := get(session.AccessToken, bounds)
	if len(first.Items) != 1 || first.Items[0].WorkoutId != visible.Id || first.NextCursor == nil {
		t.Fatalf("first: %+v", first)
	}
	if !reflect.DeepEqual(first.Items[0].Exercises, visible.Exercises[2:]) {
		t.Fatalf("wrong sets: %+v", first.Items[0])
	}
	bounds.Set("cursor", *first.NextCursor)
	second := get(session.AccessToken, bounds)
	if len(second.Items) != 1 || second.Items[0].WorkoutId != older.Id || second.NextCursor != nil {
		t.Fatalf("second: %+v", second)
	}

	// Moving the draft's date forward must still exclude its original record.
	bounds.Del("cursor")
	bounds.Set("before", "2026-11-30T23:59:59Z")
	bounds.Set("excludeWorkoutId", editing.Id.String())
	if page := get(session.AccessToken, bounds); len(page.Items) != 1 || page.Items[0].WorkoutId != visible.Id {
		t.Fatalf("edited: %+v", page)
	}
	e.expect(t, catalogRequest("GET", path, "", ""), 401, api.ErrorCodeSessionRequired)
}
