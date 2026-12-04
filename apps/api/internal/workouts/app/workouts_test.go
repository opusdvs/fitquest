package app

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/workouts/domain"
)

func TestWorkoutValidation(t *testing.T) {
	id := uuid.MustParse("38f6197a-d7a3-479c-b99b-e9ed0d7f0030")
	duration := 90
	exercise := ExerciseInput{ID: &id, Sets: []Set{{Type: domain.Cardio, DurationSeconds: &duration}}}
	for _, tc := range []struct {
		name      string
		input     Input
		replacing bool
		wantField string
	}{
		{name: "create without exercises", input: Input{Exercises: []ExerciseInput{}}},
		{name: "replace with no exercises", input: Input{Exercises: []ExerciseInput{}}, replacing: true},
		{name: "no sets", input: Input{Exercises: []ExerciseInput{{}}}},
		{name: "duplicate exercise IDs", input: Input{Exercises: []ExerciseInput{exercise, exercise}}, replacing: true, wantField: "/exercises/1/id"},
		{name: "create with exercise entry ID", input: Input{Exercises: []ExerciseInput{exercise}}, wantField: "/exercises/0/id"},
		{name: "canonical time would use five digit year", input: Input{StartedAt: time.Date(10000, 1, 1, 0, 0, 0, 0, time.UTC)}, wantField: "/startedAt"},
		{name: "minimum time is valid", input: Input{Exercises: []ExerciseInput{exercise}}, replacing: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := validate(tc.input, tc.replacing)
			if tc.wantField == "" {
				if err != nil {
					t.Fatalf("validate() = %v", err)
				}
				return
			}
			var invalid Invalid
			if !errors.As(err, &invalid) || invalid.Field != tc.wantField {
				t.Fatalf("validate() = %#v, want invalid field %s", err, tc.wantField)
			}
		})
	}
}

func TestAssembleRejectsSetForAnotherExerciseType(t *testing.T) {
	id := uuid.MustParse("38f6197a-d7a3-479c-b99b-e9ed0d7f0030")
	duration := 90
	input := Input{Exercises: []ExerciseInput{{ID: &id, Sets: []Set{{Type: domain.Cardio, DurationSeconds: &duration}}}}}
	previous := []Exercise{{ID: id, Type: domain.Strength}}
	_, _, err := assemble(context.Background(), nil, uuid.Nil, uuid.Nil, input, previous)
	var invalid Invalid
	if !errors.As(err, &invalid) || invalid.Field != "/exercises/0/sets/0/type" {
		t.Fatalf("assemble() = %#v, want invalid set type", err)
	}
}
