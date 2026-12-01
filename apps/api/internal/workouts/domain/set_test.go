package domain

import "testing"

func TestSetValidation(t *testing.T) {
	value := func(number int) *int { return &number }
	for _, tc := range []struct {
		name string
		set  Set
		want string
	}{
		{name: "strength minimum", set: Set{Type: Strength, Repetitions: value(1), WeightGrams: value(0)}},
		{name: "strength maximum", set: Set{Type: Strength, Repetitions: value(10000), WeightGrams: value(2000000)}},
		{name: "cardio without distance", set: Set{Type: Cardio, DurationSeconds: value(1)}},
		{name: "cardio with zero distance", set: Set{Type: Cardio, DurationSeconds: value(1), DistanceMeters: value(0)}},
		{name: "cardio maximum", set: Set{Type: Cardio, DurationSeconds: value(604800), DistanceMeters: value(1000000)}},
		{name: "unknown type", set: Set{Type: "other"}, want: "type"},
		{name: "missing repetitions", set: Set{Type: Strength, WeightGrams: value(0)}, want: "repetitions"},
		{name: "too many repetitions", set: Set{Type: Strength, Repetitions: value(10001), WeightGrams: value(0)}, want: "repetitions"},
		{name: "zero repetitions", set: Set{Type: Strength, Repetitions: value(0), WeightGrams: value(0)}, want: "repetitions"},
		{name: "missing weight", set: Set{Type: Strength, Repetitions: value(1)}, want: "weightGrams"},
		{name: "negative weight", set: Set{Type: Strength, Repetitions: value(1), WeightGrams: value(-1)}, want: "weightGrams"},
		{name: "excess weight", set: Set{Type: Strength, Repetitions: value(1), WeightGrams: value(2000001)}, want: "weightGrams"},
		{name: "strength with duration", set: Set{Type: Strength, Repetitions: value(1), WeightGrams: value(0), DurationSeconds: value(1)}, want: "durationSeconds"},
		{name: "strength with zero distance", set: Set{Type: Strength, Repetitions: value(1), WeightGrams: value(0), DistanceMeters: value(0)}, want: "distanceMeters"},
		{name: "missing duration", set: Set{Type: Cardio}, want: "durationSeconds"},
		{name: "zero duration", set: Set{Type: Cardio, DurationSeconds: value(0)}, want: "durationSeconds"},
		{name: "excess duration", set: Set{Type: Cardio, DurationSeconds: value(604801)}, want: "durationSeconds"},
		{name: "negative distance", set: Set{Type: Cardio, DurationSeconds: value(1), DistanceMeters: value(-1)}, want: "distanceMeters"},
		{name: "excess distance", set: Set{Type: Cardio, DurationSeconds: value(1), DistanceMeters: value(1000001)}, want: "distanceMeters"},
		{name: "cardio with repetitions", set: Set{Type: Cardio, DurationSeconds: value(1), Repetitions: value(1)}, want: "repetitions"},
		{name: "cardio with zero weight", set: Set{Type: Cardio, DurationSeconds: value(1), WeightGrams: value(0)}, want: "weightGrams"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.set.InvalidField(); got != tc.want {
				t.Errorf("InvalidField() = %q, want %q", got, tc.want)
			}
		})
	}
}
