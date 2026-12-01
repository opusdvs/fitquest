package httpapi

import (
	"errors"
	"net/http"
	"net/url"
	"time"

	openapiTypes "github.com/oapi-codegen/runtime/types"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
	calendar "github.com/opusdvs/fitquest/apps/api/internal/calendar/app"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
)

type Calendar struct {
	requestAccess
	service calendar.Service
}

func NewCalendar(authService *auth.Service, service calendar.Service) *Calendar {
	return &Calendar{requestAccess: requestAccess{auth: authService}, service: service}
}

func (h *Calendar) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET "+BasePath+"/calendar", h.protected(h.month))
}

func (h *Calendar) month(w http.ResponseWriter, r *http.Request) {
	query, err := url.ParseQuery(r.URL.RawQuery)
	values := query["month"]
	if err != nil || len(values) != 1 {
		writeCalendarBadRequest(w)
		return
	}
	const monthLayout = "2006-01"
	month, err := time.Parse(monthLayout, values[0])
	if err != nil || month.Format(monthLayout) != values[0] {
		writeCalendarBadRequest(w)
		return
	}
	if month.Year() == 0 {
		invalidFields(w, []api.FieldError{{Location: api.Query, Field: "month", Message: "Укажите год от 0001 до 9999."}})
		return
	}

	identity := r.Context().Value(identityKey{}).(auth.Identity)
	result, err := h.service.Month(r.Context(), identity.AccountID, month)
	switch {
	case errors.Is(err, users.ErrNotFound):
		rejectBearer(w, true)
		return
	case err != nil:
		WriteInternalError(w)
		return
	}

	response := api.CalendarMonth{Month: values[0], TimeZone: result.TimeZone, Days: make([]api.CalendarDay, 0, len(result.Days))}
	for _, day := range result.Days {
		entry := api.CalendarDay{Date: openapiTypes.Date{Time: day.Date}, Workouts: make([]api.WorkoutSummary, 0, len(day.Workouts))}
		for _, item := range day.Workouts {
			entry.Workouts = append(entry.Workouts, api.WorkoutSummary{Id: item.ID, StartedAt: item.StartedAt.UTC()})
		}
		response.Days = append(response.Days, entry)
	}
	writeJSON(w, http.StatusOK, response)
}

func writeCalendarBadRequest(w http.ResponseWriter) {
	writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Укажите один параметр month в формате YYYY-MM.")
}
