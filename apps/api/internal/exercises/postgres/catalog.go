package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitquest/apps/api/internal/db"
	exercises "github.com/opusdvs/fitquest/apps/api/internal/exercises/app"
	userdb "github.com/opusdvs/fitquest/apps/api/internal/users/postgres"
)

type Store struct {
	pool    *pgxpool.Pool
	queries *db.Queries
	now     func() time.Time
}

func New(pool *pgxpool.Pool, now func() time.Time) Store {
	return Store{pool: pool, queries: db.New(pool), now: now}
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
	return FindAvailable(ctx, s.queries, owner, id)
}

func FindAvailable(ctx context.Context, queries *db.Queries, owner, id uuid.UUID) (exercises.Exercise, error) {
	row, err := queries.AvailableExercise(ctx, db.AvailableExerciseParams{ID: key(id), OwnerID: key(owner)})
	if errors.Is(err, pgx.ErrNoRows) {
		return exercises.Exercise{}, exercises.ErrNotFound
	}
	return exercise(row), err
}

func (s Store) CreatePersonal(ctx context.Context, owner, session uuid.UUID, value exercises.Exercise) (exercises.Exercise, error) {
	var row db.Exercise
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.ReadCommitted}, func(tx pgx.Tx) error {
		queries := s.queries.WithTx(tx)
		// Match the lock order used by logout and account blocking.
		accounts, err := userdb.New(queries).LockAccounts(ctx, []uuid.UUID{owner})
		if err != nil {
			return err
		}
		if !accounts[owner] {
			return exercises.ErrInactiveSession
		}
		_, err = queries.LockActiveSession(ctx, db.LockActiveSessionParams{
			ID: key(session), AccountID: key(owner), Now: pgtype.Timestamptz{Time: s.now().UTC(), Valid: true},
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return exercises.ErrInactiveSession
		}
		if err != nil {
			return err
		}
		row, err = queries.CreatePersonalExercise(ctx, db.CreatePersonalExerciseParams{
			ID: key(value.ID), CategoryID: key(value.CategoryID), Name: value.Name,
			Type: string(value.Type), OwnerID: key(owner),
		})
		return err
	})
	var constraint *pgconn.PgError
	if errors.As(err, &constraint) && constraint.Code == "23503" && constraint.ConstraintName == "exercises_category_fk" {
		return exercises.Exercise{}, exercises.ErrNotFound
	}
	if err != nil {
		return exercises.Exercise{}, err
	}
	return exercise(row), nil
}

func DeletePersonalExercises(ctx context.Context, queries *db.Queries, owner uuid.UUID) error {
	return queries.DeletePersonalExercises(ctx, key(owner))
}

func exercise(row db.Exercise) exercises.Exercise {
	return exercises.Exercise{ID: row.ID.Bytes, CategoryID: row.CategoryID.Bytes, Name: row.Name,
		Type: exercises.Type(row.Type), Personal: row.OwnerID.Valid}
}

func key(id uuid.UUID) pgtype.UUID {
	return pgtype.UUID{Bytes: id, Valid: true}
}
