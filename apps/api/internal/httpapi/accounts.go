package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/opusdvs/fitquest/apps/api/internal/api"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
)

const (
	BasePath        = "/api/v1"
	refreshCookie   = "fitquest_refresh"
	bearerChallenge = `Bearer realm="fitquest"`
)

type Accounts struct {
	requestAccess
	config       Config
	profiles     users.Profiles
	now          func() time.Time
	registration *limiter
	loginIP      *limiter
	loginEmail   *limiter
}

func NewAccounts(config Config, service *auth.Service, profiles users.Profiles, now func() time.Time) *Accounts {
	return &Accounts{
		requestAccess: requestAccess{origin: config.origin, auth: service}, config: config, profiles: profiles, now: now,
		registration: newLimiter(now, 10), loginIP: newLimiter(now, 30), loginEmail: newLimiter(now, 10),
	}
}

func (a *Accounts) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST "+BasePath+"/auth/register", a.mutation(a.register))
	mux.HandleFunc("POST "+BasePath+"/auth/login", a.mutation(a.login))
	mux.HandleFunc("POST "+BasePath+"/auth/refresh", a.mutation(a.refresh))
	mux.HandleFunc("POST "+BasePath+"/auth/logout", a.mutation(a.logout))
	mux.HandleFunc("GET "+BasePath+"/profile", a.protected(a.getProfile))
	mux.HandleFunc("PATCH "+BasePath+"/profile", a.mutation(a.protected(a.updateProfile)))
}

type requestAccess struct {
	origin string
	auth   *auth.Service
}

func (a requestAccess) mutation(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		origins := r.Header.Values("Origin")
		if len(origins) != 1 || origins[0] != a.origin {
			writeError(w, http.StatusForbidden, api.ErrorCodeOriginRejected, "Запрос отклонён проверкой источника.")
			return
		}
		next(w, r)
	}
}

type identityKey struct{}

func (a requestAccess) protected(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		headers := r.Header.Values("Authorization")
		if len(headers) == 0 {
			rejectBearer(w, false)
			return
		}
		if len(headers) != 1 {
			rejectBearer(w, true)
			return
		}
		scheme, token, found := strings.Cut(headers[0], " ")
		if !found || !strings.EqualFold(scheme, "Bearer") {
			rejectBearer(w, true)
			return
		}
		identity, err := a.auth.Authenticate(r.Context(), strings.TrimLeft(token, " "))
		if errors.Is(err, auth.ErrSession) {
			rejectBearer(w, true)
			return
		}
		if err != nil {
			WriteInternalError(w)
			return
		}
		next(w, r.WithContext(context.WithValue(r.Context(), identityKey{}, identity)))
	}
}

func (a *Accounts) register(w http.ResponseWriter, r *http.Request) {
	if exceeded(w, a.registration.attempt(clientIP(r, a.config.trustedProxies))) {
		return
	}
	fields, ok := readFields(w, r, "email", "password", "timeZone")
	if !ok {
		return
	}
	email, normalized, validation := credentials(fields, 15)
	zone := "UTC"
	if value, present := fields["timeZone"]; present {
		zone = value
		if !users.ValidTimeZone(zone) {
			validation = append(validation, bodyError("/timeZone", "Укажите часовой пояс IANA."))
		}
	}
	if len(validation) > 0 {
		invalidFields(w, validation)
		return
	}
	profile, err := a.auth.Register(r.Context(), email, normalized, fields["password"], zone)
	if errors.Is(err, users.ErrEmailConflict) {
		writeError(w, http.StatusConflict, api.ErrorCodeEmailConflict, "Аккаунт с этим адресом уже существует.",
			bodyError("/email", "Укажите другой адрес."))
		return
	}
	if err != nil {
		WriteInternalError(w)
		return
	}
	writeProfile(w, http.StatusCreated, profile)
}

func (a *Accounts) login(w http.ResponseWriter, r *http.Request) {
	if exceeded(w, a.loginIP.attempt(clientIP(r, a.config.trustedProxies))) {
		return
	}
	fields, ok := readFields(w, r, "email", "password")
	if !ok {
		return
	}
	_, normalized, validation := credentials(fields, 1)
	if len(validation) > 0 {
		invalidFields(w, validation)
		return
	}
	if exceeded(w, a.loginEmail.attempt(normalized)) {
		return
	}
	result, err := a.auth.Login(r.Context(), normalized, fields["password"], readRefresh(r))
	if errors.Is(err, auth.ErrCredentials) {
		writeError(w, http.StatusUnauthorized, api.ErrorCodeInvalidCredentials, "Не удалось войти с указанными данными.")
		return
	}
	if err != nil {
		WriteInternalError(w)
		return
	}
	a.writeTokens(w, result)
}

func (a *Accounts) refresh(w http.ResponseWriter, r *http.Request) {
	result, err := a.auth.Refresh(r.Context(), readRefresh(r))
	if errors.Is(err, auth.ErrSession) {
		a.clearRefresh(w)
		writeError(w, http.StatusUnauthorized, api.ErrorCodeSessionRequired, "Войдите в аккаунт.")
		return
	}
	if err != nil {
		WriteInternalError(w)
		return
	}
	a.writeTokens(w, result)
}

func (a *Accounts) logout(w http.ResponseWriter, r *http.Request) {
	if err := a.auth.Logout(r.Context(), readRefresh(r)); err != nil {
		WriteInternalError(w)
		return
	}
	a.clearRefresh(w)
	w.WriteHeader(http.StatusNoContent)
}

func (a *Accounts) getProfile(w http.ResponseWriter, r *http.Request) {
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	profile, err := a.profiles.ActiveProfile(r.Context(), identity.AccountID)
	profileResult(w, profile, err)
}

func (a *Accounts) updateProfile(w http.ResponseWriter, r *http.Request) {
	fields, ok := readFields(w, r, "timeZone")
	if !ok {
		return
	}
	zone := fields["timeZone"]
	if !users.ValidTimeZone(zone) {
		invalidFields(w, []api.FieldError{bodyError("/timeZone", "Укажите часовой пояс IANA.")})
		return
	}
	identity := r.Context().Value(identityKey{}).(auth.Identity)
	profile, err := a.profiles.UpdateTimeZone(r.Context(), identity.AccountID, zone)
	profileResult(w, profile, err)
}

func profileResult(w http.ResponseWriter, profile users.Profile, err error) {
	switch {
	case errors.Is(err, users.ErrNotFound):
		rejectBearer(w, true)
	case err != nil:
		WriteInternalError(w)
	default:
		writeProfile(w, http.StatusOK, profile)
	}
}

func credentials(fields map[string]string, minLength int) (string, string, []api.FieldError) {
	email, normalized, valid := users.NormalizeEmail(fields["email"])
	var fieldsWithErrors []api.FieldError
	if !valid {
		fieldsWithErrors = append(fieldsWithErrors, bodyError("/email", "Укажите корректный адрес."))
	}
	if length := utf8.RuneCountInString(fields["password"]); length < minLength || length > 128 {
		fieldsWithErrors = append(fieldsWithErrors, bodyError("/password", "Проверьте длину пароля."))
	}
	return email, normalized, fieldsWithErrors
}

func exceeded(w http.ResponseWriter, delay time.Duration) bool {
	if delay <= 0 {
		return false
	}
	w.Header().Set("Retry-After", strconv.FormatInt(ceilSeconds(delay), 10))
	writeError(w, http.StatusTooManyRequests, api.ErrorCodeRateLimited, "Слишком много попыток. Повторите позже.")
	return true
}

func rejectBearer(w http.ResponseWriter, invalid bool) {
	challenge := bearerChallenge
	if invalid {
		challenge += `, error="invalid_token"`
	}
	w.Header().Set("WWW-Authenticate", challenge)
	writeError(w, http.StatusUnauthorized, api.ErrorCodeSessionRequired, "Войдите в аккаунт.")
}

func readRefresh(r *http.Request) string {
	cookies := r.CookiesNamed(refreshCookie)
	if len(cookies) == 1 {
		return cookies[0].Value
	}
	return ""
}

func (a *Accounts) cookie(value string) *http.Cookie {
	return &http.Cookie{Name: refreshCookie, Value: value, Path: BasePath + "/auth", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, Secure: a.config.secure}
}

func (a *Accounts) clearRefresh(w http.ResponseWriter) {
	cookie := a.cookie("")
	cookie.MaxAge = -1
	cookie.Expires = time.Unix(1, 0).UTC()
	http.SetCookie(w, cookie)
}

func (a *Accounts) writeTokens(w http.ResponseWriter, result auth.Tokens) {
	cookie := a.cookie(result.Refresh)
	cookie.MaxAge = int(max(1, ceilSeconds(result.SessionExpiresAt.Sub(a.now()))))
	cookie.Expires = result.SessionExpiresAt
	http.SetCookie(w, cookie)
	writeJSON(w, http.StatusOK, api.AccessTokenResponse{AccessToken: result.Value, ExpiresAt: result.AccessToken.ExpiresAt})
}

func ceilSeconds(duration time.Duration) int64 {
	return int64((duration + time.Second - 1) / time.Second)
}
