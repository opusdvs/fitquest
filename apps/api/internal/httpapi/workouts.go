package httpapi

import (
	"encoding/base64"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
)

type Workouts struct {
	requestAccess
	service workouts.Service
}

func NewWorkouts(config Config, authService *auth.Service, service workouts.Service) *Workouts {
	return &Workouts{requestAccess: requestAccess{origin: config.origin, auth: authService}, service: service}
}

func (h *Workouts) RegisterRoutes(mux *http.ServeMux) {
	const path = BasePath + "/workouts"
	const detail = path + "/{workoutId}"
	mux.HandleFunc("GET "+BasePath+"/exercises/{exerciseId}/history", h.protected(h.exerciseHistory))
	mux.HandleFunc("GET "+path, h.protected(h.list))
	mux.HandleFunc("POST "+path, h.mutation(h.protected(h.create)))
	mux.HandleFunc("GET "+detail, h.protected(h.get))
	mux.HandleFunc("PATCH "+detail, h.mutation(h.protected(h.replace)))
	mux.HandleFunc("DELETE "+detail, h.mutation(h.protected(h.delete)))
}

func (h *Workouts) list(w http.ResponseWriter, r *http.Request) {
	limit, after, err := historyQuery(r.URL.RawQuery)
	if err != nil {
		workoutBadRequest(w)
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	page, err := h.service.List(r.Context(), identity.AccountID, after, limit)
	if writeWorkoutError(w, r, err) {
		return
	}
	result := api.WorkoutHistory{Items: make([]api.WorkoutSummary, 0, len(page.Items))}
	for _, item := range page.Items {
		result.Items = append(result.Items, api.WorkoutSummary{Id: item.ID, StartedAt: item.StartedAt.UTC()})
	}
	if page.Next != nil {
		cursor := encodeHistoryCursor(*page.Next)
		result.NextCursor = &cursor
	}
	writeJSON(w, http.StatusOK, result)
}

func (h *Workouts) create(w http.ResponseWriter, r *http.Request) {
	input, err := readWorkout(w, r, false)
	if writeWorkoutError(w, r, err) {
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	item, err := h.service.Create(r.Context(), identity.AccountID, identity.SessionID, input)
	if !writeWorkoutError(w, r, err) {
		writeWorkout(w, http.StatusCreated, item)
	}
}

func (h *Workouts) get(w http.ResponseWriter, r *http.Request) {
	id, ok := workoutPathID(w, r)
	if !ok {
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	item, err := h.service.Get(r.Context(), identity.AccountID, id)
	if !writeWorkoutError(w, r, err) {
		writeWorkout(w, http.StatusOK, item)
	}
}

func (h *Workouts) replace(w http.ResponseWriter, r *http.Request) {
	id, ok := workoutPathID(w, r)
	if !ok {
		return
	}
	input, err := readWorkout(w, r, true)
	if writeWorkoutError(w, r, err) {
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	item, err := h.service.Replace(r.Context(), identity.AccountID, identity.SessionID, id, input)
	if !writeWorkoutError(w, r, err) {
		writeWorkout(w, http.StatusOK, item)
	}
}

func (h *Workouts) delete(w http.ResponseWriter, r *http.Request) {
	id, ok := workoutPathID(w, r)
	if !ok {
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	err := h.service.Delete(r.Context(), identity.AccountID, identity.SessionID, id)
	if !writeWorkoutError(w, r, err) {
		w.WriteHeader(http.StatusNoContent)
	}
}

func workoutPathID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := parseUUID(r.PathValue("workoutId"))
	if err != nil {
		workoutBadRequest(w)
	}
	return id, err == nil
}

func workoutBadRequest(w http.ResponseWriter) {
	writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Не удалось разобрать запрос.")
}

func writeWorkoutError(w http.ResponseWriter, r *http.Request, err error) bool {
	var invalid workouts.Invalid
	switch {
	case err == nil:
		return false
	case errors.Is(err, errInvalidObject):
		workoutBadRequest(w)
	case errors.As(err, &invalid):
		invalidFields(w, []api.FieldError{bodyError(invalid.Field, invalid.Message)})
	case errors.Is(err, workouts.ErrInactiveSession):
		rejectBearer(w, true)
	case errors.Is(err, workouts.ErrNotFound):
		WriteNotFound(w, r)
	default:
		WriteInternalError(w)
	}
	return true
}

func writeWorkout(w http.ResponseWriter, status int, item workouts.Workout) {
	exercises, err := encodeWorkoutExercises(item.Exercises)
	if err != nil {
		WriteInternalError(w)
		return
	}
	writeJSON(w, status, api.Workout{Id: item.ID, StartedAt: item.StartedAt.UTC(), Exercises: exercises})
}

func encodeWorkoutExercises(items []workouts.Exercise) ([]api.WorkoutExercise, error) {
	result := make([]api.WorkoutExercise, 0, len(items))
	for _, exercise := range items {
		entry := api.WorkoutExercise{
			Id: exercise.ID, ExerciseId: exercise.ExerciseID, Name: exercise.Name,
			Type: api.ExerciseType(exercise.Type), Sets: make(api.WorkoutSetList, 0, len(exercise.Sets)),
		}
		for _, set := range exercise.Sets {
			encoded, err := encodeWorkoutSet(set)
			if err != nil {
				return nil, err
			}
			entry.Sets = append(entry.Sets, encoded)
		}
		result = append(result, entry)
	}
	return result, nil
}

func encodeWorkoutSet(set workouts.Set) (api.WorkoutSet, error) {
	var encoded api.WorkoutSet
	switch set.Type {
	case "strength":
		err := encoded.FromStrengthSet(api.StrengthSet{
			Type: api.StrengthSetType(set.Type), Repetitions: set.Repetitions, WeightGrams: set.WeightGrams,
		})
		return encoded, err
	case "cardio":
		err := encoded.FromCardioSet(api.CardioSet{
			Type: api.CardioSetType(set.Type), DurationSeconds: set.DurationSeconds, DistanceMeters: set.DistanceMeters,
		})
		return encoded, err
	}
	return encoded, errors.New("invalid stored workout set")
}

func historyQuery(raw string) (int, *workouts.Summary, error) {
	query, err := url.ParseQuery(raw)
	if err != nil {
		return 0, nil, errInvalidObject
	}
	return historyPagination(query)
}

func historyPagination(query url.Values) (int, *workouts.Summary, error) {
	if len(query["limit"]) > 1 || len(query["cursor"]) > 1 {
		return 0, nil, errInvalidObject
	}
	limit := 20
	if query.Has("limit") {
		var err error
		limit, err = strconv.Atoi(query.Get("limit"))
		if err != nil || limit < 1 || limit > 100 {
			return 0, nil, errInvalidObject
		}
	}
	if !query.Has("cursor") {
		return limit, nil, nil
	}
	cursor, err := decodeHistoryCursor(query.Get("cursor"))
	return limit, cursor, err
}

func encodeHistoryCursor(item workouts.Summary) string {
	payload := "v1|" + item.StartedAt.UTC().Format(time.RFC3339Nano) + "|" + item.ID.String()
	return base64.RawURLEncoding.EncodeToString([]byte(payload))
}

func decodeHistoryCursor(value string) (*workouts.Summary, error) {
	if value == "" || len(value) > 512 {
		return nil, errInvalidObject
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(value)
	if err != nil {
		return nil, errInvalidObject
	}
	parts := strings.Split(string(raw), "|")
	if len(parts) != 3 || parts[0] != "v1" {
		return nil, errInvalidObject
	}
	startedAt, err := parseWorkoutInstant(parts[1])
	if err != nil || startedAt.Nanosecond()%1000 != 0 {
		return nil, errInvalidObject
	}
	id, err := parseUUID(parts[2])
	cursor := workouts.Summary{StartedAt: startedAt, ID: id}
	if err != nil || encodeHistoryCursor(cursor) != value {
		return nil, errInvalidObject
	}
	return &cursor, nil
}
