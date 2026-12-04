package httpapi

import (
	"errors"
	"net/http"
	"net/url"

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
	mux.HandleFunc("POST "+BasePath+"/exercises", e.mutation(e.protected(e.createExercise)))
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
	query, err := url.ParseQuery(r.URL.RawQuery)
	filters := query["categoryId"]
	if err != nil || len(filters) > 1 {
		writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Не удалось разобрать параметры запроса.")
		return
	}
	var category *uuid.UUID
	if len(filters) == 1 {
		id, err := parseUUID(filters[0])
		if err != nil {
			writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Укажите корректный UUID категории.")
			return
		}
		category = &id
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	items, err := e.catalog.ListAvailable(r.Context(), identity.AccountID, category)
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

func (e *Exercises) createExercise(w http.ResponseWriter, r *http.Request) {
	fields, ok := readFields(w, r, "categoryId", "name", "type")
	if !ok {
		return
	}
	var category *uuid.UUID
	if raw, present := fields["categoryId"]; present {
		id, err := parseUUID(raw)
		if err != nil {
			writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Укажите корректный UUID категории.")
			return
		}
		category = &id
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	item, err := e.catalog.CreatePersonal(r.Context(), identity.AccountID, identity.SessionID, category, fields["name"], exercises.Type(fields["type"]))
	var invalid exercises.InvalidExercise
	switch {
	case errors.As(err, &invalid):
		writeExerciseValidation(w, invalid)
	case errors.Is(err, exercises.ErrNotFound):
		WriteNotFound(w, r)
	case errors.Is(err, exercises.ErrInactiveSession):
		rejectBearer(w, true)
	case err != nil:
		WriteInternalError(w)
	default:
		writeJSON(w, http.StatusCreated, exerciseResponse(item))
	}
}

func parseUUID(value string) (uuid.UUID, error) {
	if len(value) != 36 {
		return uuid.Nil, errors.New("invalid UUID length")
	}
	return uuid.Parse(value)
}

func writeExerciseValidation(w http.ResponseWriter, invalid exercises.InvalidExercise) {
	var fields []api.FieldError
	if invalid.Category {
		fields = append(fields, bodyError("/categoryId", "Выберите категорию."))
	}
	if invalid.Name {
		fields = append(fields, bodyError("/name", "Введите название от 1 до 120 символов без нулевых символов."))
	}
	if invalid.Type {
		fields = append(fields, bodyError("/type", "Выберите тип упражнения: силовое или кардио."))
	}
	invalidFields(w, fields)
}

func exerciseResponse(item exercises.Exercise) api.Exercise {
	scope := api.Preset
	if item.Personal {
		scope = api.Personal
	}
	return api.Exercise{Id: item.ID, CategoryId: item.CategoryID, Name: item.Name, Type: api.ExerciseType(item.Type), Scope: scope}
}
