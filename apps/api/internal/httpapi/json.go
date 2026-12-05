package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"slices"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
)

func readFields(w http.ResponseWriter, r *http.Request, allowed ...string) (map[string]string, bool) {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err == nil && mediaType == "application/json" {
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 8<<10))
		if err == nil && utf8.Valid(body) {
			fields, err := decodeFields(json.NewDecoder(bytes.NewReader(body)), allowed)
			if err == nil {
				return fields, true
			}
		}
	}
	writeError(w, http.StatusBadRequest, api.ErrorCodeBadRequest, "Не удалось разобрать запрос.")
	return nil, false
}

var errInvalidObject = errors.New("invalid request object")

func decodeFields(decoder *json.Decoder, allowed []string) (map[string]string, error) {
	delimiter, err := decoder.Token()
	if err != nil || delimiter != json.Delim('{') {
		return nil, errInvalidObject
	}
	fields := make(map[string]string, len(allowed))
	for decoder.More() {
		token, err := decoder.Token()
		key, isString := token.(string)
		if err != nil || !isString || !slices.Contains(allowed, key) {
			return nil, errInvalidObject
		}
		if _, duplicate := fields[key]; duplicate {
			return nil, errInvalidObject
		}
		token, err = decoder.Token()
		value, isString := token.(string)
		if err != nil || !isString {
			return nil, errInvalidObject
		}
		fields[key] = value
	}
	delimiter, err = decoder.Token()
	if err != nil || delimiter != json.Delim('}') {
		return nil, errInvalidObject
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, errInvalidObject
	}
	return fields, nil
}

func requestObject(raw []byte, allowed ...string) (map[string]json.RawMessage, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	token, err := decoder.Token()
	if err != nil || token != json.Delim('{') {
		return nil, errInvalidObject
	}
	fields := make(map[string]json.RawMessage, len(allowed))
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		if err != nil || !ok || !slices.Contains(allowed, key) {
			return nil, errInvalidObject
		}
		if _, duplicate := fields[key]; duplicate {
			return nil, errInvalidObject
		}
		var value json.RawMessage
		if err := decoder.Decode(&value); err != nil || bytes.Equal(value, []byte("null")) {
			return nil, errInvalidObject
		}
		fields[key] = value
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim('}') {
		return nil, errInvalidObject
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, errInvalidObject
	}
	return fields, nil
}

func requestUUID(raw json.RawMessage) (uuid.UUID, error) {
	var text string
	if err := json.Unmarshal(raw, &text); err != nil {
		return uuid.Nil, errInvalidObject
	}
	id, err := parseUUID(text)
	if err != nil {
		return uuid.Nil, errInvalidObject
	}
	return id, nil
}

func writeProfile(w http.ResponseWriter, status int, profile users.Profile) {
	writeJSON(w, status, api.Profile{Id: profile.ID, Email: api.Email(profile.Email), TimeZone: profile.TimeZone})
}

func bodyError(field, message string) api.FieldError {
	return api.FieldError{Location: api.Body, Field: field, Message: message}
}

func invalidFields(w http.ResponseWriter, fields []api.FieldError) {
	writeError(w, http.StatusUnprocessableEntity, api.ErrorCodeValidationFailed, "Проверьте значения полей.", fields...)
}

func WriteInternalError(w http.ResponseWriter) {
	writeError(w, http.StatusInternalServerError, api.ErrorCodeInternalError, "Внутренняя ошибка сервера.")
}

func WriteNotFound(w http.ResponseWriter, _ *http.Request) {
	writeError(w, http.StatusNotFound, api.ErrorCodeNotFound, "Запись не найдена.")
}

func writeError(w http.ResponseWriter, status int, code api.ErrorCode, message string, fields ...api.FieldError) {
	result := api.Error{Code: code, Message: message, RequestId: w.Header().Get("X-Request-ID")}
	if len(fields) > 0 {
		result.FieldErrors = &fields
	}
	writeJSON(w, status, result)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		WriteInternalError(w)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}
