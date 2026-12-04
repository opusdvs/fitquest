package httpapi

import (
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
)

func TestHistoryQuery(t *testing.T) {
	instant := time.Date(2026, 12, 1, 10, 0, 0, 123456000, time.UTC)
	last := workouts.Summary{StartedAt: instant, ID: uuid.New()}
	token := encodeHistoryCursor(last)
	limit, after, err := historyQuery("cursor=" + token)
	if err != nil || limit != 20 || after == nil || *after != last {
		t.Fatalf("unexpected continuation: %d, %v, %v", limit, after, err)
	}
	for _, query := range []string{
		"limit=0", "limit=101", "limit=", "limit=1&limit=2", "limit=%ZZ",
		"cursor=", "cursor=invalid", "cursor=" + token + "&cursor=" + token,
		"cursor=" + strings.Repeat("x", 513),
		"cursor=" + base64.RawURLEncoding.EncodeToString([]byte("v2|2026-12-01T10:00:00Z|"+last.ID.String())),
		"cursor=" + base64.RawURLEncoding.EncodeToString([]byte("v1|2026-12-01T10:00:00.000000001Z|"+last.ID.String())),
	} {
		if _, _, err := historyQuery(query); err == nil {
			t.Errorf("accepted invalid history query %q", query)
		}
	}
}

func TestReadWorkout(t *testing.T) {
	const workout = `{"startedAt":"2026-10-25T03:30:00+02:00","exercises":[{"exerciseId":"38f6197a-d7a3-479c-b99b-e9ed0d7f0046","sets":[{"type":"cardio","durationSeconds":1},{"type":"cardio","durationSeconds":1,"distanceMeters":0}]}]}`
	request := func(body string) *http.Request {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/workouts", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		return req
	}
	input, err := readWorkout(httptest.NewRecorder(), request(workout), false)
	if err != nil {
		t.Fatal(err)
	}
	sets := input.Exercises[0].Sets
	if input.StartedAt.Format(time.RFC3339) != "2026-10-25T01:30:00Z" || len(sets) != 2 ||
		sets[0].DistanceMeters != nil || sets[1].DistanceMeters == nil || *sets[1].DistanceMeters != 0 {
		t.Fatalf("incorrect input: %+v", input)
	}
	for _, invalid := range []string{
		workout + `{}`,
		workout + strings.Repeat(" ", maxWorkoutBody),
		strings.Replace(workout, `"type":"cardio"`, `"type":"cardio","type":"cardio"`, 1),
		strings.Replace(workout, `"type":"cardio"`, `"type":"cardio","ownerId":"ignored"`, 1),
		strings.Replace(workout, `"distanceMeters":0`, `"distanceMeters":null`, 1),
		strings.Replace(workout, "+02:00", "", 1),
		strings.Replace(workout, "+02:00", "+24:00", 1),
	} {
		if _, err := readWorkout(httptest.NewRecorder(), request(invalid), false); !errors.Is(err, errInvalidObject) {
			t.Errorf("expected a format error for body of length %d, got %v", len(invalid), err)
		}
	}
}

func TestReadEmptyWorkout(t *testing.T) {
	const instant = `"startedAt":"2026-10-25T03:30:00+02:00"`
	for _, replacing := range []bool{false, true} {
		read := func(body string) (workouts.Input, error) {
			req := httptest.NewRequest(http.MethodPost, "/api/v1/workouts", strings.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			return readWorkout(httptest.NewRecorder(), req, replacing)
		}
		input, err := read("{" + instant + `,"exercises":[]}`)
		if err != nil || input.Exercises == nil || len(input.Exercises) != 0 {
			t.Fatalf("expected an empty exercise list, got %+v, %v", input, err)
		}
		for _, test := range []struct {
			body  string
			field string
		}{
			{body: "{" + instant + "}", field: "/exercises"},
			{body: `{"exercises":[]}`, field: "/startedAt"},
		} {
			_, err := read(test.body)
			var invalid workouts.Invalid
			if !errors.As(err, &invalid) || invalid.Field != test.field {
				t.Errorf("expected %s field error for %s, got %v", test.field, test.body, err)
			}
		}
		for _, value := range []string{`null`, `{}`, `1`, `"[]"`} {
			_, err := read("{" + instant + `,"exercises":` + value + "}")
			if !errors.Is(err, errInvalidObject) {
				t.Errorf("expected format error for exercises %s, got %v", value, err)
			}
		}
	}
}

func TestWorkoutInteger(t *testing.T) {
	for _, test := range []struct {
		raw  string
		want int
	}{
		{"0.0", 0}, {"-0", 0}, {"0e-99999999999999", 0},
		{"1e1", 10}, {"1.200e+2", 120}, {"1200e-2", 12},
		{"2000000", 2_000_000}, {"9e99999999999999", 10_000_000}, {"-7", -1},
	} {
		got, err := workoutInteger([]byte(test.raw))
		if err != nil || got != test.want {
			t.Errorf("%s: got %d, %v, want %d", test.raw, got, err, test.want)
		}
	}
	for _, raw := range []string{`"1"`, "true", "1.5", "1.000000000000000001", "1e-99999999999999"} {
		if _, err := workoutInteger([]byte(raw)); !errors.Is(err, errInvalidObject) {
			t.Errorf("expected a format error for %s, got %v", raw, err)
		}
	}
}
