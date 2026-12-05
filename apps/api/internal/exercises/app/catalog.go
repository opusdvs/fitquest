package app

import (
	"context"
	"errors"
	"slices"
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

func (t Type) Valid() bool {
	return t == Strength || t == Cardio
}

type Equipment string

func (e Equipment) Valid() bool {
	switch e {
	case "barbell", "dumbbell", "kettlebell", "machine", "cable", "smith", "band", "bodyweight":
		return true
	default:
		return false
	}
}

type MovementType string

const (
	SingleJoint MovementType = "single_joint"
	MultiJoint  MovementType = "multi_joint"
)

func (m MovementType) Valid() bool {
	return m == SingleJoint || m == MultiJoint
}

type Category struct {
	ID   uuid.UUID
	Code string
	Name string
}

type Exercise struct {
	ID           uuid.UUID
	CategoryID   uuid.UUID
	Name         string
	Type         Type
	Personal     bool
	Alternatives []string
	Equipment    []Equipment
	MovementType *MovementType
	Favorite     bool
}

type RelatedExercise struct {
	ID   uuid.UUID
	Name string
}

type ExerciseDetails struct {
	Exercise         Exercise
	Category         Category
	Description      string
	PrimaryMuscles   []string
	SecondaryMuscles []string
	Technique        []string
	CommonMistakes   []string
	RelatedExercises []RelatedExercise
}

type Filters struct {
	CategoryID    *uuid.UUID
	Query         string
	Equipment     Equipment
	Type          Type
	MovementType  MovementType
	FavoritesOnly bool
}

type PersonalInput struct {
	CategoryID   *uuid.UUID
	Name         string
	Type         Type
	Alternatives []string
	Equipment    []Equipment
	MovementType *MovementType
}

type InvalidExercise struct {
	Category     bool
	Name         bool
	Type         bool
	Alternatives bool
	Equipment    bool
	MovementType bool
}

func (InvalidExercise) Error() string { return "invalid exercise" }

type Store interface {
	ListCategories(context.Context) ([]Category, error)
	ListAvailable(context.Context, uuid.UUID, Filters) ([]Exercise, error)
	FindAvailable(context.Context, uuid.UUID, uuid.UUID) (Exercise, error)
	GetDetails(context.Context, uuid.UUID, uuid.UUID) (ExerciseDetails, error)
	CreatePersonal(context.Context, uuid.UUID, uuid.UUID, Exercise) (Exercise, error)
	SetFavorite(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, bool) error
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

func (c Catalog) ListAvailable(ctx context.Context, owner uuid.UUID, filters Filters) ([]Exercise, error) {
	items, err := c.store.ListAvailable(ctx, owner, filters)
	if err != nil {
		return nil, err
	}
	query := normalize(filters.Query)
	if query == "" {
		return items, nil
	}
	return slices.DeleteFunc(items, func(item Exercise) bool {
		if strings.Contains(normalize(item.Name), query) {
			return false
		}
		return !slices.ContainsFunc(item.Alternatives, func(name string) bool {
			return strings.Contains(normalize(name), query)
		})
	}), nil
}

// FindAvailable returns the exercise's current name and type for selecting it in a workout.
func (c Catalog) FindAvailable(ctx context.Context, owner, id uuid.UUID) (Exercise, error) {
	return c.store.FindAvailable(ctx, owner, id)
}

func (c Catalog) GetDetails(ctx context.Context, owner, id uuid.UUID) (ExerciseDetails, error) {
	return c.store.GetDetails(ctx, owner, id)
}

func (c Catalog) CreatePersonal(ctx context.Context, owner, session uuid.UUID, input PersonalInput) (Exercise, error) {
	name := strings.TrimSpace(input.Name)
	alternatives := trimAlternatives(input.Alternatives)
	invalid := InvalidExercise{
		Category:     input.CategoryID == nil,
		Name:         invalidName(name),
		Type:         !input.Type.Valid(),
		Alternatives: invalidAlternatives(name, alternatives),
		Equipment:    invalidEquipment(input.Equipment),
		MovementType: input.MovementType != nil && (!input.MovementType.Valid() || input.Type == Cardio),
	}
	if invalid != (InvalidExercise{}) {
		return Exercise{}, invalid
	}
	id, err := uuid.NewRandom()
	if err != nil {
		return Exercise{}, err
	}
	equipment := append([]Equipment{}, input.Equipment...)
	return c.store.CreatePersonal(ctx, owner, session, Exercise{
		ID:           id,
		CategoryID:   *input.CategoryID,
		Name:         name,
		Type:         input.Type,
		Personal:     true,
		Alternatives: alternatives,
		Equipment:    equipment,
		MovementType: input.MovementType,
	})
}

func (c Catalog) SetFavorite(ctx context.Context, owner, session, exerciseID uuid.UUID, favorite bool) error {
	return c.store.SetFavorite(ctx, owner, session, exerciseID, favorite)
}

func normalize(value string) string {
	return strings.ReplaceAll(strings.ToLower(strings.Join(strings.Fields(value), " ")), "ё", "е")
}

func invalidName(name string) bool {
	length := utf8.RuneCountInString(name)
	return length < 1 || length > 120 || strings.ContainsRune(name, 0)
}

func trimAlternatives(values []string) []string {
	result := make([]string, 0, len(values))
	for _, value := range values {
		result = append(result, strings.TrimSpace(value))
	}
	return result
}

func invalidAlternatives(name string, alternatives []string) bool {
	if len(alternatives) > 10 {
		return true
	}
	seen := map[string]bool{normalize(name): true}
	for _, alternative := range alternatives {
		key := normalize(alternative)
		if invalidName(alternative) || seen[key] {
			return true
		}
		seen[key] = true
	}
	return false
}

func invalidEquipment(values []Equipment) bool {
	if len(values) > 8 {
		return true
	}
	seen := make(map[Equipment]bool, len(values))
	for _, value := range values {
		if !value.Valid() || seen[value] {
			return true
		}
		seen[value] = true
	}
	return false
}
