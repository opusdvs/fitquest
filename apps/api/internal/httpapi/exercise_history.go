package httpapi

import (
	"net/http"
	"net/url"
	"time"

	"github.com/opusdvs/fitquest/apps/api/internal/api"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
)

func (h *Workouts) exerciseHistory(w http.ResponseWriter, r *http.Request) {
	filter, limit, err := exerciseHistoryQuery(r.PathValue("exerciseId"), r.URL.RawQuery)
	if err != nil {
		workoutBadRequest(w)
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	page, err := h.service.ExerciseHistory(r.Context(), identity.AccountID, filter, limit)
	if writeWorkoutError(w, r, err) {
		return
	}
	result := api.ExerciseHistory{Items: make([]api.ExerciseHistoryEntry, 0, len(page.Items))}
	for _, workout := range page.Items {
		exercises, err := encodeWorkoutExercises(workout.Exercises)
		if err != nil {
			WriteInternalError(w)
			return
		}
		result.Items = append(result.Items, api.ExerciseHistoryEntry{
			WorkoutId: workout.ID, StartedAt: workout.StartedAt.UTC(), Exercises: exercises,
		})
	}
	if page.Next != nil {
		cursor := encodeHistoryCursor(*page.Next)
		result.NextCursor = &cursor
	}
	writeJSON(w, http.StatusOK, result)
}

func exerciseHistoryQuery(exerciseID, raw string) (workouts.ExerciseHistoryFilter, int, error) {
	var filter workouts.ExerciseHistoryFilter
	id, err := parseUUID(exerciseID)
	if err != nil {
		return filter, 0, err
	}
	filter.ExerciseID = id
	q, err := url.ParseQuery(raw)
	if err != nil || len(q["excludeWorkoutId"]) > 1 {
		return filter, 0, errInvalidObject
	}
	if q.Has("excludeWorkoutId") {
		id, err := parseUUID(q.Get("excludeWorkoutId"))
		if err != nil {
			return filter, 0, err
		}
		filter.ExcludeWorkoutID = &id
	}
	if filter.From, err = optionalInstant(q, "from"); err != nil {
		return filter, 0, err
	}
	if filter.Before, err = optionalInstant(q, "before"); err != nil {
		return filter, 0, err
	}
	if filter.From != nil && filter.Before != nil && filter.From.After(*filter.Before) {
		return filter, 0, errInvalidObject
	}
	limit, after, err := historyPagination(q)
	filter.After = after
	return filter, limit, err
}

func optionalInstant(query url.Values, key string) (*time.Time, error) {
	values := query[key]
	if len(values) == 0 {
		return nil, nil
	}
	if len(values) != 1 {
		return nil, errInvalidObject
	}
	instant, err := parseWorkoutInstant(values[0])
	if err != nil {
		return nil, err
	}
	return &instant, nil
}
