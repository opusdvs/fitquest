package app

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

var (
	ErrNotFound        = errors.New("exercise or category not found")
	ErrInactiveSession = errors.New("exercise owner session is inactive")
)

type Type string

const (
	Strength Type = "strength"
	Cardio   Type = "cardio"
)

type Category struct {
	ID   uuid.UUID
	Code string
	Name string
}

type Exercise struct {
	ID         uuid.UUID
	CategoryID uuid.UUID
	Name       string
	Type       Type
	Personal   bool
}

type InvalidExercise struct {
	Category bool
	Name     bool
	Type     bool
}

func (InvalidExercise) Error() string { return "invalid exercise" }

type Store interface {
	ListCategories(context.Context) ([]Category, error)
	ListAvailable(context.Context, uuid.UUID, *uuid.UUID) ([]Exercise, error)
	FindAvailable(context.Context, uuid.UUID, uuid.UUID) (Exercise, error)
	CreatePersonal(context.Context, uuid.UUID, uuid.UUID, Exercise) (Exercise, error)
}

type Catalog struct {
	store Store
}

func New(store Store) Catalog {
	return Catalog{store: store}
}

func (c Catalog) ListCategories(ctx context.Context) ([]Category, error) {
	return c.store.ListCategories(ctx)
}

func (c Catalog) ListAvailable(ctx context.Context, owner uuid.UUID, category *uuid.UUID) ([]Exercise, error) {
	return c.store.ListAvailable(ctx, owner, category)
}

// FindAvailable returns the exercise's current name and type for selecting it in a workout.
func (c Catalog) FindAvailable(ctx context.Context, owner, id uuid.UUID) (Exercise, error) {
	return c.store.FindAvailable(ctx, owner, id)
}

func (c Catalog) CreatePersonal(ctx context.Context, owner, session uuid.UUID, category *uuid.UUID, name string, kind Type) (Exercise, error) {
	name = strings.TrimSpace(name)
	length := utf8.RuneCountInString(name)
	invalid := InvalidExercise{
		Category: category == nil,
		Name:     length < 1 || length > 120 || strings.ContainsRune(name, 0),
		Type:     kind != Strength && kind != Cardio,
	}
	if invalid.Category || invalid.Name || invalid.Type {
		return Exercise{}, invalid
	}
	id, err := uuid.NewRandom()
	if err != nil {
		return Exercise{}, err
	}
	return c.store.CreatePersonal(ctx, owner, session, Exercise{
		ID: id, CategoryID: *category, Name: name, Type: kind, Personal: true,
	})
}
