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

func (s Store) ListAvailable(ctx context.Context, owner uuid.UUID, filters exercises.Filters) ([]exercises.Exercise, error) {
	params := db.ListAvailableExercisesParams{
		OwnerID:       key(owner),
		Equipment:     optionalText(string(filters.Equipment)),
		Type:          optionalText(string(filters.Type)),
		MovementType:  optionalText(string(filters.MovementType)),
		FavoritesOnly: filters.FavoritesOnly,
	}
	if filters.CategoryID != nil {
		params.CategoryID = key(*filters.CategoryID)
	}
	rows, err := s.queries.ListAvailableExercises(ctx, params)
	if err != nil {
		return nil, err
	}
	result := make([]exercises.Exercise, 0, len(rows))
	for _, row := range rows {
		item := exercise(row.Exercise)
		item.Favorite = row.Favorite
		result = append(result, item)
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

func (s Store) GetDetails(ctx context.Context, owner, id uuid.UUID) (exercises.ExerciseDetails, error) {
	row, err := s.queries.AvailableExerciseDetails(ctx, db.AvailableExerciseDetailsParams{
		OwnerID: key(owner), ExerciseID: key(id),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return exercises.ExerciseDetails{}, exercises.ErrNotFound
	}
	if err != nil {
		return exercises.ExerciseDetails{}, err
	}

	related, err := s.queries.ListAvailableRelatedExercises(ctx, db.ListAvailableRelatedExercisesParams{
		OwnerID: key(owner), ExerciseID: key(id),
	})
	if err != nil {
		return exercises.ExerciseDetails{}, err
	}
	details := exercises.ExerciseDetails{
		Exercise: exercise(row.Exercise),
		Category: exercises.Category{
			ID:   row.ExerciseCategory.ID.Bytes,
			Code: row.ExerciseCategory.Code,
			Name: row.ExerciseCategory.Name,
		},
		Description:      row.Description.String,
		PrimaryMuscles:   append([]string{}, row.PrimaryMuscles...),
		SecondaryMuscles: append([]string{}, row.SecondaryMuscles...),
		Technique:        append([]string{}, row.Technique...),
		CommonMistakes:   append([]string{}, row.CommonMistakes...),
		RelatedExercises: make([]exercises.RelatedExercise, 0, len(related)),
	}
	details.Exercise.Favorite = row.Favorite
	for _, item := range related {
		details.RelatedExercises = append(details.RelatedExercises, exercises.RelatedExercise{
			ID: item.ID.Bytes, Name: item.Name,
		})
	}
	return details, nil
}

func (s Store) CreatePersonal(ctx context.Context, owner, session uuid.UUID, value exercises.Exercise) (exercises.Exercise, error) {
	var row db.Exercise
	err := s.withActiveSession(ctx, owner, session, func(queries *db.Queries) error {
		equipment := make([]string, 0, len(value.Equipment))
		for _, entry := range value.Equipment {
			equipment = append(equipment, string(entry))
		}
		var movement pgtype.Text
		if value.MovementType != nil {
			movement = optionalText(string(*value.MovementType))
		}
		var err error
		row, err = queries.CreatePersonalExercise(ctx, db.CreatePersonalExerciseParams{
			ID: key(value.ID), CategoryID: key(value.CategoryID), Name: value.Name,
			Type: string(value.Type), OwnerID: key(owner),
			Alternatives: value.Alternatives, Equipment: equipment, MovementType: movement,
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

func (s Store) SetFavorite(ctx context.Context, owner, session, exerciseID uuid.UUID, favorite bool) error {
	return s.withActiveSession(ctx, owner, session, func(queries *db.Queries) error {
		if _, err := FindAvailable(ctx, queries, owner, exerciseID); err != nil {
			return err
		}
		if favorite {
			return queries.AddExerciseFavorite(ctx, db.AddExerciseFavoriteParams{
				AccountID: key(owner), ExerciseID: key(exerciseID),
			})
		}
		return queries.RemoveExerciseFavorite(ctx, db.RemoveExerciseFavoriteParams{
			AccountID: key(owner), ExerciseID: key(exerciseID),
		})
	})
}

func (s Store) withActiveSession(
	ctx context.Context,
	owner, session uuid.UUID,
	action func(*db.Queries) error,
) error {
	return pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.ReadCommitted}, func(tx pgx.Tx) error {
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
		return action(queries)
	})
}

func DeletePersonalExercises(ctx context.Context, queries *db.Queries, owner uuid.UUID) error {
	return queries.DeletePersonalExercises(ctx, key(owner))
}

func exercise(row db.Exercise) exercises.Exercise {
	result := exercises.Exercise{
		ID: row.ID.Bytes, CategoryID: row.CategoryID.Bytes, Name: row.Name,
		Type: exercises.Type(row.Type), Personal: row.OwnerID.Valid,
		Alternatives: append([]string{}, row.Alternatives...),
		Equipment:    make([]exercises.Equipment, 0, len(row.Equipment)),
	}
	for _, entry := range row.Equipment {
		result.Equipment = append(result.Equipment, exercises.Equipment(entry))
	}
	if row.MovementType.Valid {
		movement := exercises.MovementType(row.MovementType.String)
		result.MovementType = &movement
	}
	return result
}

func optionalText(value string) pgtype.Text {
	return pgtype.Text{String: value, Valid: value != ""}
}

func key(id uuid.UUID) pgtype.UUID {
	return pgtype.UUID{Bytes: id, Valid: true}
}
