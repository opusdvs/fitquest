package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
	exercises "github.com/opusdvs/fitquest/apps/api/internal/exercises/app"
)

type Exercises struct {
	requestAccess
	catalog exercises.Catalog
}

func NewExercises(config Config, authService *auth.Service, catalog exercises.Catalog) *Exercises {
	return &Exercises{requestAccess: requestAccess{origin: config.origin, auth: authService}, catalog: catalog}
}

func (e *Exercises) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET "+BasePath+"/exercise-categories", e.protected(e.listCategories))
	mux.HandleFunc("GET "+BasePath+"/exercises", e.protected(e.listExercises))
	mux.HandleFunc("GET "+BasePath+"/exercises/{exerciseId}", e.protected(e.getDetails))
	mux.HandleFunc("POST "+BasePath+"/exercises", e.mutation(e.protected(e.createExercise)))
	mux.HandleFunc("PUT "+BasePath+"/exercises/{exerciseId}/favorite", e.mutation(e.protected(e.setFavorite)))
	mux.HandleFunc("DELETE "+BasePath+"/exercises/{exerciseId}/favorite", e.mutation(e.protected(e.setFavorite)))
}

func (e *Exercises) listCategories(w http.ResponseWriter, r *http.Request) {
	categories, err := e.catalog.ListCategories(r.Context())
	if err != nil {
		WriteInternalError(w)
		return
	}
	result := make(api.ExerciseCategories, 0, len(categories))
	for _, category := range categories {
		result = append(result, api.ExerciseCategory{Id: category.ID, Code: category.Code, Name: category.Name})
	}
	writeJSON(w, http.StatusOK, result)
}

func (e *Exercises) listExercises(w http.ResponseWriter, r *http.Request) {
	filters, err := exerciseFilters(r.URL.RawQuery)
	if err != nil {
		writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Не удалось разобрать параметры запроса.")
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	items, err := e.catalog.ListAvailable(r.Context(), identity.AccountID, filters)
	if err != nil {
		WriteInternalError(w)
		return
	}
	result := make(api.Exercises, 0, len(items))
	for _, item := range items {
		result = append(result, exerciseResponse(item))
	}
	writeJSON(w, http.StatusOK, result)
}

func (e *Exercises) getDetails(w http.ResponseWriter, r *http.Request) {
	id, err := parseUUID(r.PathValue("exerciseId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Укажите корректный UUID упражнения.")
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	details, err := e.catalog.GetDetails(r.Context(), identity.AccountID, id)
	if writeExerciseError(w, r, err) {
		return
	}
	writeJSON(w, http.StatusOK, exerciseDetailsResponse(details))
}

func exerciseDetailsResponse(details exercises.ExerciseDetails) api.ExerciseDetails {
	result := api.ExerciseDetails{
		Exercise: exerciseResponse(details.Exercise),
		Category: api.ExerciseCategory{
			Id: details.Category.ID, Code: details.Category.Code, Name: details.Category.Name,
		},
		PrimaryMuscles:   nonempty(details.PrimaryMuscles),
		SecondaryMuscles: nonempty(details.SecondaryMuscles),
		Technique:        nonempty(details.Technique),
		CommonMistakes:   nonempty(details.CommonMistakes),
	}
	if details.Description != "" {
		result.Description = &details.Description
	}
	if len(details.RelatedExercises) > 0 {
		related := make([]api.RelatedExercise, 0, len(details.RelatedExercises))
		for _, item := range details.RelatedExercises {
			related = append(related, api.RelatedExercise{Id: item.ID, Name: item.Name})
		}
		result.RelatedExercises = &related
	}
	return result
}

func nonempty(values []string) *[]string {
	if len(values) == 0 {
		return nil
	}
	return &values
}

func exerciseFilters(raw string) (exercises.Filters, error) {
	var result exercises.Filters
	query, err := url.ParseQuery(raw)
	if err != nil {
		return result, err
	}
	allowed := []string{"categoryId", "q", "equipment", "type", "movementType", "favoritesOnly"}
	for key, values := range query {
		if len(values) != 1 || !slices.Contains(allowed, key) {
			return result, errInvalidObject
		}
	}

	if query.Has("categoryId") {
		id, err := parseUUID(query.Get("categoryId"))
		if err != nil {
			return result, err
		}
		result.CategoryID = &id
	}
	result.Query = query.Get("q")
	if !utf8.ValidString(result.Query) || utf8.RuneCountInString(result.Query) > 120 || strings.ContainsRune(result.Query, 0) {
		return result, errInvalidObject
	}
	result.Equipment = exercises.Equipment(query.Get("equipment"))
	result.Type = exercises.Type(query.Get("type"))
	result.MovementType = exercises.MovementType(query.Get("movementType"))
	invalidEquipment := query.Has("equipment") && !result.Equipment.Valid()
	invalidType := query.Has("type") && !result.Type.Valid()
	invalidMovement := query.Has("movementType") && !result.MovementType.Valid()
	if invalidEquipment || invalidType || invalidMovement {
		return result, errInvalidObject
	}
	if query.Has("favoritesOnly") {
		switch query.Get("favoritesOnly") {
		case "true":
			result.FavoritesOnly = true
		case "false":
		default:
			return result, errInvalidObject
		}
	}
	return result, nil
}

func (e *Exercises) createExercise(w http.ResponseWriter, r *http.Request) {
	input, err := readExercise(w, r)
	if err != nil {
		writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Не удалось разобрать запрос.")
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	item, err := e.catalog.CreatePersonal(r.Context(), identity.AccountID, identity.SessionID, input)
	if writeExerciseError(w, r, err) {
		return
	}
	writeJSON(w, http.StatusCreated, exerciseResponse(item))
}

func readExercise(w http.ResponseWriter, r *http.Request) (exercises.PersonalInput, error) {
	var input exercises.PersonalInput
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		return input, errInvalidObject
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 32<<10))
	if err != nil || !utf8.Valid(body) {
		return input, errInvalidObject
	}
	fields, err := requestObject(body, "categoryId", "name", "type", "alternatives", "equipment", "movementType")
	if err != nil {
		return input, err
	}

	if raw, present := fields["categoryId"]; present {
		id, err := requestUUID(raw)
		if err != nil {
			return input, err
		}
		input.CategoryID = &id
	}
	if raw, present := fields["name"]; present && json.Unmarshal(raw, &input.Name) != nil {
		return input, errInvalidObject
	}
	if raw, present := fields["type"]; present && json.Unmarshal(raw, &input.Type) != nil {
		return input, errInvalidObject
	}
	if raw, present := fields["movementType"]; present && json.Unmarshal(raw, &input.MovementType) != nil {
		return input, errInvalidObject
	}
	if raw, present := fields["alternatives"]; present {
		input.Alternatives, err = stringArray[string](raw)
		if err != nil {
			return input, err
		}
	}
	if raw, present := fields["equipment"]; present {
		input.Equipment, err = stringArray[exercises.Equipment](raw)
		if err != nil {
			return input, err
		}
	}
	return input, nil
}

func stringArray[T ~string](raw json.RawMessage) ([]T, error) {
	var values []*T
	if err := json.Unmarshal(raw, &values); err != nil {
		return nil, errInvalidObject
	}
	result := make([]T, 0, len(values))
	for _, value := range values {
		if value == nil {
			return nil, errInvalidObject
		}
		result = append(result, *value)
	}
	return result, nil
}

func (e *Exercises) setFavorite(w http.ResponseWriter, r *http.Request) {
	id, err := parseUUID(r.PathValue("exerciseId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Укажите корректный UUID упражнения.")
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	err = e.catalog.SetFavorite(
		r.Context(),
		identity.AccountID,
		identity.SessionID,
		id,
		r.Method == http.MethodPut,
	)
	if writeExerciseError(w, r, err) {
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func writeExerciseError(w http.ResponseWriter, r *http.Request, err error) bool {
	var invalid exercises.InvalidExercise
	switch {
	case err == nil:
		return false
	case errors.As(err, &invalid):
		writeExerciseValidation(w, invalid)
	case errors.Is(err, exercises.ErrNotFound):
		WriteNotFound(w, r)
	case errors.Is(err, exercises.ErrInactiveSession):
		rejectBearer(w, true)
	default:
		WriteInternalError(w)
	}
	return true
}

func parseUUID(value string) (uuid.UUID, error) {
	if len(value) != 36 {
		return uuid.Nil, errors.New("invalid UUID length")
	}
	return uuid.Parse(value)
}

func writeExerciseValidation(w http.ResponseWriter, invalid exercises.InvalidExercise) {
	fields := []api.FieldError{}
	if invalid.Category {
		fields = append(fields, bodyError("/categoryId", "Выберите категорию."))
	}
	if invalid.Name {
		fields = append(fields, bodyError("/name", "Введите название от 1 до 120 символов без нулевых символов."))
	}
	if invalid.Type {
		fields = append(fields, bodyError("/type", "Выберите тип упражнения: силовое или кардио."))
	}
	if invalid.Alternatives {
		fields = append(fields, bodyError("/alternatives", "Укажите до 10 разных альтернативных названий от 1 до 120 символов."))
	}
	if invalid.Equipment {
		fields = append(fields, bodyError("/equipment", "Выберите оборудование из списка без повторов."))
	}
	if invalid.MovementType {
		fields = append(fields, bodyError("/movementType", "Выберите допустимый характер силового упражнения."))
	}
	invalidFields(w, fields)
}

func exerciseResponse(item exercises.Exercise) api.Exercise {
	scope := api.Preset
	if item.Personal {
		scope = api.Personal
	}
	result := api.Exercise{
		Id: item.ID, CategoryId: item.CategoryID, Name: item.Name, Type: api.ExerciseType(item.Type), Scope: scope,
		Alternatives: item.Alternatives, Equipment: make([]api.ExerciseEquipment, 0, len(item.Equipment)),
		Favorite: item.Favorite,
	}
	for _, value := range item.Equipment {
		result.Equipment = append(result.Equipment, api.ExerciseEquipment(value))
	}
	if item.MovementType != nil {
		movement := api.ExerciseMovementType(*item.MovementType)
		result.MovementType = &movement
	}
	return result
}
