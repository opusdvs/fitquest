package app

import (
	"context"
	"errors"
	"net/mail"
	"strings"
	"time"
	_ "time/tzdata"

	"github.com/google/uuid"
)

var (
	ErrNotFound      = errors.New("account not found")
	ErrEmailConflict = errors.New("email already registered")
)

type Profile struct {
	ID       uuid.UUID
	Email    string
	TimeZone string
}

type Account struct {
	Profile
	Active bool
}

type Profiles interface {
	ActiveProfile(context.Context, uuid.UUID) (Profile, error)
	UpdateTimeZone(context.Context, uuid.UUID, string) (Profile, error)
}

func NormalizeEmail(input string) (original, normalized string, valid bool) {
	original = strings.TrimSpace(input)
	if len(original) > 254 {
		return "", "", false
	}
	address, err := mail.ParseAddress(original)
	if err != nil || address.Address != original {
		return "", "", false
	}
	return original, strings.ToLower(original), true
}

func ValidTimeZone(name string) bool {
	if name == "" || len(name) > 128 || name == "Local" || name == "localtime" ||
		strings.HasPrefix(name, "posix/") || strings.HasPrefix(name, "right/") {
		return false
	}
	_, err := time.LoadLocation(name)
	return err == nil
}
