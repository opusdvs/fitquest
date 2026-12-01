package postgres

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/opusdvs/fitquest/apps/api/internal/db"
	exercises "github.com/opusdvs/fitquest/apps/api/internal/exercises/app"
)

type Store struct {
	queries *db.Queries
}

func New(queries *db.Queries) Store {
	return Store{queries: queries}
}

func (s Store) ListCategories(ctx context.Context) ([]exercises.Category, error) {
	rows, err := s.queries.ListExerciseCategories(ctx)
	if err != nil {
		return nil, err
	}
	result := make([]exercises.Category, 0, len(rows))
	for _, row := range rows {
		result = append(result, exercises.Category{ID: row.ID.Bytes, Code: row.Code, Name: row.Name})
	}
	return result, nil
}

func (s Store) ListAvailable(ctx context.Context, owner uuid.UUID, category *uuid.UUID) ([]exercises.Exercise, error) {
	params := db.ListAvailableExercisesParams{OwnerID: key(owner)}
	if category != nil {
		params.CategoryID = key(*category)
	}
	rows, err := s.queries.ListAvailableExercises(ctx, params)
	if err != nil {
		return nil, err
	}
	result := make([]exercises.Exercise, 0, len(rows))
	for _, row := range rows {
		result = append(result, exercise(row))
	}
	return result, nil
}

func (s Store) FindAvailable(ctx context.Context, owner, id uuid.UUID) (exercises.Exercise, error) {
	row, err := s.queries.AvailableExercise(ctx, db.AvailableExerciseParams{ID: key(id), OwnerID: key(owner)})
	if errors.Is(err, pgx.ErrNoRows) {
		return exercises.Exercise{}, exercises.ErrNotFound
	}
	return exercise(row), err
}

func (s Store) CreatePersonal(ctx context.Context, owner uuid.UUID, value exercises.Exercise) (exercises.Exercise, error) {
	row, err := s.queries.CreatePersonalExercise(ctx, db.CreatePersonalExerciseParams{
		ID: key(value.ID), CategoryID: key(value.CategoryID), Name: value.Name,
		Type: string(value.Type), OwnerID: key(owner),
	})
	var constraint *pgconn.PgError
	if errors.As(err, &constraint) && constraint.Code == "23503" {
		switch constraint.ConstraintName {
		case "exercises_category_fk":
			return exercises.Exercise{}, exercises.ErrNotFound
		case "exercises_owner_fk":
			return exercises.Exercise{}, exercises.ErrOwnerNotFound
		}
	}
	return exercise(row), err
}

func (s Store) DeletePersonalExercises(ctx context.Context, owner uuid.UUID) error {
	return s.queries.DeletePersonalExercises(ctx, key(owner))
}

func exercise(row db.Exercise) exercises.Exercise {
	return exercises.Exercise{ID: row.ID.Bytes, CategoryID: row.CategoryID.Bytes, Name: row.Name,
		Type: exercises.Type(row.Type), Personal: row.OwnerID.Valid}
}

func key(id uuid.UUID) pgtype.UUID {
	return pgtype.UUID{Bytes: id, Valid: true}
}
