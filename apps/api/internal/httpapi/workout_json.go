package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
)

const maxWorkoutBody = 1 << 20

func readWorkout(w http.ResponseWriter, r *http.Request, replace bool) (workouts.Input, error) {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		return workouts.Input{}, errInvalidObject
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWorkoutBody))
	if err != nil || !utf8.Valid(raw) {
		return workouts.Input{}, errInvalidObject
	}
	fields, err := requestObject(raw, "startedAt", "exercises")
	if err != nil {
		return workouts.Input{}, err
	}
	var input workouts.Input
	if raw, present := fields["startedAt"]; present {
		var instant string
		if err := json.Unmarshal(raw, &instant); err != nil {
			return input, errInvalidObject
		}
		input.StartedAt, err = parseWorkoutInstant(instant)
		if err != nil {
			return input, err
		}
	} else {
		return input, workouts.Invalid{Field: "/startedAt", Message: "Укажите время начала тренировки."}
	}
	rawExercises, present := fields["exercises"]
	if !present {
		return input, workouts.Invalid{Field: "/exercises", Message: "Передайте список упражнений."}
	}
	entries := []json.RawMessage{}
	if json.Unmarshal(rawExercises, &entries) != nil {
		return input, errInvalidObject
	}
	input.Exercises = make([]workouts.ExerciseInput, 0, len(entries))
	for i, entry := range entries {
		exercise, err := decodeWorkoutExercise(entry, i, replace)
		if err != nil {
			return input, err
		}
		input.Exercises = append(input.Exercises, exercise)
	}
	return input, nil
}

func decodeWorkoutExercise(raw json.RawMessage, index int, replace bool) (workouts.ExerciseInput, error) {
	var result workouts.ExerciseInput
	allowed := []string{"exerciseId", "sets"}
	if replace {
		allowed = append(allowed, "id")
	}
	fields, err := requestObject(raw, allowed...)
	if err != nil {
		return result, err
	}
	if raw, present := fields["id"]; present {
		id, err := requestUUID(raw)
		if err != nil {
			return result, err
		}
		result.ID = &id
	}
	if raw, present := fields["exerciseId"]; present {
		result.ExerciseID, err = requestUUID(raw)
		if err != nil {
			return result, err
		}
	} else {
		return result, workouts.Invalid{Field: fmt.Sprintf("/exercises/%d/exerciseId", index), Message: "Выберите упражнение."}
	}
	var sets []json.RawMessage
	rawSets, present := fields["sets"]
	if !present {
		return result, workouts.Invalid{Field: fmt.Sprintf("/exercises/%d/sets", index), Message: "Передайте список подходов."}
	}
	if json.Unmarshal(rawSets, &sets) != nil {
		return result, errInvalidObject
	}
	for _, raw := range sets {
		set, err := decodeWorkoutSet(raw)
		if err != nil {
			return result, err
		}
		result.Sets = append(result.Sets, set)
	}
	return result, nil
}

func decodeWorkoutSet(raw json.RawMessage) (workouts.Set, error) {
	var result workouts.Set
	fields, err := requestObject(raw, "type", "repetitions", "weightGrams", "durationSeconds", "distanceMeters")
	if err != nil {
		return result, err
	}
	if raw, present := fields["type"]; present && json.Unmarshal(raw, &result.Type) != nil {
		return result, errInvalidObject
	}
	for _, metric := range []struct {
		field string
		value **int
	}{
		{"repetitions", &result.Repetitions},
		{"weightGrams", &result.WeightGrams},
		{"durationSeconds", &result.DurationSeconds},
		{"distanceMeters", &result.DistanceMeters},
	} {
		if raw, present := fields[metric.field]; present {
			value, err := workoutInteger(raw)
			if err != nil {
				return result, err
			}
			*metric.value = &value
		}
	}
	return result, nil
}

// JSON Schema treats a decimal or exponent representation as an integer if its
// value is integral. Count decimal places exactly without expanding exponents.
func workoutInteger(raw json.RawMessage) (int, error) {
	text := string(raw)
	digits, negative := strings.CutPrefix(text, "-")
	if digits == "" || digits[0] < '0' || digits[0] > '9' {
		return 0, errInvalidObject
	}
	var exponent int64
	if i := strings.IndexAny(digits, "eE"); i >= 0 {
		// JSON syntax has already been checked. ParseInt saturates on overflow,
		// enough to classify any exponent larger than the HTTP body limit.
		exponent, _ = strconv.ParseInt(digits[i+1:], 10, 32)
		digits = digits[:i]
	}
	whole, fraction, _ := strings.Cut(digits, ".")
	digits = strings.TrimLeft(whole+fraction, "0")
	if digits == "" {
		return 0, nil
	}
	significant := strings.TrimRight(digits, "0")
	scale := exponent - int64(len(fraction)) + int64(len(digits)-len(significant))
	if scale < 0 {
		return 0, errInvalidObject
	}
	if negative {
		// Metrics are nonnegative. Preserve the domain's field-specific error.
		return -1, nil
	}
	if int64(len(significant))+scale > 7 {
		// Every supported metric is bounded by 2,000,000 or less.
		return 10_000_000, nil
	}
	return strconv.Atoi(significant + strings.Repeat("0", int(scale)))
}

var workoutInstantPattern = regexp.MustCompile(`^[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?([Zz]|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$`)

func parseWorkoutInstant(text string) (time.Time, error) {
	if !workoutInstantPattern.MatchString(text) {
		return time.Time{}, errInvalidObject
	}
	instant, err := time.Parse(time.RFC3339Nano, strings.ToUpper(text))
	instant = instant.UTC()
	if err != nil || instant.Year() < 1 || instant.Year() > 9999 {
		return time.Time{}, errInvalidObject
	}
	return instant, nil
}
