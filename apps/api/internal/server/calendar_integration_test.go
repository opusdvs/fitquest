//go:build integration

package server_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
)

func getCalendar(t *testing.T, e *environment, token, month string) api.CalendarMonth {
	t.Helper()
	return readBody[api.CalendarMonth](t, expectValidWorkoutRequest(t, e,
		catalogRequest("GET", "/calendar?month="+month, token, ""), http.StatusOK))
}

func assertCalendarDay(t *testing.T, result api.CalendarMonth, date string, want ...uuid.UUID) {
	t.Helper()
	if len(result.Days) != 1 || result.Days[0].Date.String() != date {
		t.Fatalf("want day %s, got %+v", date, result)
	}
	var got []uuid.UUID
	for _, item := range result.Days[0].Workouts {
		got = append(got, item.Id)
	}
	if !slices.Equal(got, want) {
		t.Fatalf("workout IDs = %v, want %v", got, want)
	}
}

func TestCalendarLifecycleAndIsolation(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "calendar-owner@example.test")
	other := e.register(t, "calendar-other@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	otherSession, _ := e.login(t, string(other.Email), nil)
	token, otherToken := session.AccessToken, otherSession.AccessToken
	const november, december = "2026-11", "2026-12"
	exercise := workoutExerciseForm(strengthExerciseID, strengthSet)
	first := createTestWorkout(t, e, token, workoutForm("2026-11-30T20:00:00Z", exercise))
	second := createTestWorkout(t, e, token, workoutForm("2026-11-30T20:00:00Z", exercise))
	late := createTestWorkout(t, e, token, workoutForm("2026-11-30T22:00:00Z", exercise))
	foreign := createTestWorkout(t, e, otherToken, workoutForm("2026-11-30T20:00:00Z", exercise))

	tied := []uuid.UUID{first.Id, second.Id}
	slices.SortFunc(tied, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	result := getCalendar(t, e, token, november)
	if result.Month != november || result.TimeZone != "UTC" {
		t.Fatalf("unexpected calendar metadata: %+v", result)
	}
	assertCalendarDay(t, result, "2026-11-30", tied[0], tied[1], late.Id)
	assertCalendarDay(t, getCalendar(t, e, otherToken, november), "2026-11-30", foreign.Id)

	e.expect(t, profileRequest("PATCH", token, `{"timeZone":"Europe/Vilnius"}`), http.StatusOK, "")
	assertCalendarDay(t, getCalendar(t, e, token, november), "2026-11-30", tied...)
	result = getCalendar(t, e, token, december)
	assertCalendarDay(t, result, "2026-12-01", late.Id)
	if result.TimeZone != "Europe/Vilnius" || result.Days[0].Workouts[0].StartedAt != late.StartedAt {
		t.Fatalf("unexpected result after changing profile zone: %+v", result)
	}

	path := "/workouts/" + late.Id.String()
	replacement := workoutForm("2026-12-01T22:00:00Z", exercise)
	expectValidWorkoutRequest(t, e, catalogRequest("PATCH", path, token, replacement), http.StatusOK)
	assertCalendarDay(t, getCalendar(t, e, token, december), "2026-12-02", late.Id)
	e.expect(t, catalogRequest("DELETE", path, token, ""), http.StatusNoContent, "")
	for _, month := range []string{december, "0001-01", "9999-12"} {
		result = getCalendar(t, e, token, month)
		if result.Month != month || result.Days == nil || len(result.Days) != 0 {
			t.Fatalf("want empty days array for %s, got %+v", month, result)
		}
	}
}

func TestCalendarRequestValidation(t *testing.T) {
	e := setup(t)
	const email = "calendar-validation@example.test"
	e.register(t, email)
	session, cookie := e.login(t, email, nil)
	token := session.AccessToken
	const validPath = "/calendar?month=2026-10"
	e.expect(t, catalogRequest("GET", validPath, "", ""), http.StatusUnauthorized, api.ErrorCodeSessionRequired)
	e.expect(t, catalogRequest("GET", validPath, "invalid", ""), http.StatusUnauthorized, api.ErrorCodeSessionRequired)
	for _, query := range []string{"", "?month=", "?month=2026-1", "?month=2026-13", "?month=10000-01", "?month=2026-10&month=2026-11", "?month=%ZZ"} {
		t.Run(query, func(t *testing.T) {
			e.expect(t, catalogRequest("GET", "/calendar"+query, token, ""), http.StatusBadRequest, api.ErrorCodeBadRequest)
		})
	}
	response := e.expect(t, catalogRequest("GET", "/calendar?month=0000-01", token, ""),
		http.StatusUnprocessableEntity, api.ErrorCodeValidationFailed)
	fields := readBody[api.Error](t, response).FieldErrors
	if fields == nil || len(*fields) != 1 || (*fields)[0].Location != api.Query || (*fields)[0].Field != "month" {
		t.Fatalf("expected a query/month field error, got %+v", fields)
	}

	e.expect(t, cookieRequest("/auth/logout", cookie), http.StatusNoContent, "")
	e.expect(t, catalogRequest("GET", validPath, token, ""), http.StatusUnauthorized, api.ErrorCodeSessionRequired)
}
