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
	exercisedb "github.com/opusdvs/fitquest/apps/api/internal/exercises/postgres"
	userdb "github.com/opusdvs/fitquest/apps/api/internal/users/postgres"
	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
)

type Store struct {
	pool    *pgxpool.Pool
	queries *db.Queries
	now     func() time.Time
}

func New(pool *pgxpool.Pool, now func() time.Time) Store {
	return Store{pool: pool, queries: db.New(pool), now: now}
}

func (s Store) Transact(ctx context.Context, owner, session uuid.UUID, run func(workouts.Tx) error) error {
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.ReadCommitted}, func(tx pgx.Tx) error {
		queries := s.queries.WithTx(tx)
		// Follow the same account-then-session lock order as logout and account blocking.
		accounts, err := userdb.New(queries).LockAccounts(ctx, []uuid.UUID{owner})
		if err != nil {
			return err
		}
		if !accounts[owner] {
			return workouts.ErrInactiveSession
		}
		now := timestamp(s.now())
		_, err = queries.LockActiveSession(ctx, db.LockActiveSessionParams{
			ID: key(session), AccountID: key(owner), Now: now,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return workouts.ErrInactiveSession
		}
		if err != nil {
			return err
		}
		return run(transaction{queries: queries, now: now})
	})
	var constraint *pgconn.PgError
	if errors.As(err, &constraint) && constraint.Code == "23503" && constraint.ConstraintName == "workout_exercises_catalog_fk" {
		return workouts.ErrNotFound
	}
	return err
}

func (s Store) Get(ctx context.Context, owner, id uuid.UUID) (workouts.Workout, error) {
	return get(ctx, s.queries, owner, id)
}

func (s Store) List(ctx context.Context, owner uuid.UUID, after *workouts.Summary, limit int) ([]workouts.Summary, error) {
	result := make([]workouts.Summary, 0, limit)
	if after == nil {
		rows, err := s.queries.ListWorkouts(ctx, db.ListWorkoutsParams{OwnerID: key(owner), PageSize: int32(limit)})
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			result = append(result, summary(row.ID, row.StartedAt))
		}
		return result, nil
	}
	rows, err := s.queries.ListWorkoutsAfter(ctx, db.ListWorkoutsAfterParams{
		OwnerID: key(owner), AfterTime: timestamp(after.StartedAt), AfterID: key(after.ID), PageSize: int32(limit),
	})
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		result = append(result, summary(row.ID, row.StartedAt))
	}
	return result, nil
}

func (s Store) ListInRange(ctx context.Context, owner uuid.UUID, start, end time.Time) ([]workouts.Summary, error) {
	rows, err := s.queries.ListWorkoutsInRange(ctx, db.ListWorkoutsInRangeParams{
		OwnerID: key(owner), RangeStart: timestamp(start), RangeEnd: timestamp(end),
	})
	if err != nil {
		return nil, err
	}
	result := make([]workouts.Summary, 0, len(rows))
	for _, row := range rows {
		result = append(result, summary(row.ID, row.StartedAt))
	}
	return result, nil
}

type transaction struct {
	queries *db.Queries
	now     pgtype.Timestamptz
}

func (t transaction) Get(ctx context.Context, owner, id uuid.UUID) (workouts.Workout, error) {
	return get(ctx, t.queries, owner, id)
}

func (t transaction) Lock(ctx context.Context, owner, id uuid.UUID) error {
	_, err := t.queries.LockWorkout(ctx, db.LockWorkoutParams{ID: key(id), OwnerID: key(owner)})
	if errors.Is(err, pgx.ErrNoRows) {
		return workouts.ErrNotFound
	}
	return err
}

func (t transaction) FindAvailable(ctx context.Context, owner, id uuid.UUID) (string, string, error) {
	exercise, err := exercisedb.FindAvailable(ctx, t.queries, owner, id)
	if errors.Is(err, exercises.ErrNotFound) {
		err = workouts.ErrNotFound
	}
	return exercise.Name, string(exercise.Type), err
}

func (t transaction) Insert(ctx context.Context, owner uuid.UUID, workout workouts.Workout) error {
	id := key(workout.ID)
	if err := t.queries.InsertWorkout(ctx, db.InsertWorkoutParams{
		ID: id, OwnerID: key(owner), StartedAt: timestamp(workout.StartedAt), Now: t.now,
	}); err != nil {
		return err
	}
	return t.writeExercises(ctx, id, workout.Exercises, nil)
}

func (t transaction) Update(ctx context.Context, owner uuid.UUID, workout workouts.Workout, retained []uuid.UUID) error {
	id := key(workout.ID)
	if err := t.queries.UpdateWorkout(ctx, db.UpdateWorkoutParams{
		ID: id, OwnerID: key(owner), StartedAt: timestamp(workout.StartedAt), Now: t.now,
	}); err != nil {
		return err
	}
	retainedKeys := make([]pgtype.UUID, 0, len(retained))
	existing := make(map[uuid.UUID]struct{}, len(retained))
	for _, exerciseID := range retained {
		retainedKeys = append(retainedKeys, key(exerciseID))
		existing[exerciseID] = struct{}{}
	}
	if err := t.queries.DeleteOmittedWorkoutExercises(ctx, db.DeleteOmittedWorkoutExercisesParams{
		WorkoutID: id, RetainedIds: retainedKeys,
	}); err != nil {
		return err
	}
	return t.writeExercises(ctx, id, workout.Exercises, existing)
}

func (t transaction) writeExercises(ctx context.Context, workoutID pgtype.UUID, items []workouts.Exercise, existing map[uuid.UUID]struct{}) error {
	for position, item := range items {
		id, exerciseID := key(item.ID), key(item.ExerciseID)
		if _, retained := existing[item.ID]; retained {
			// The deferred position constraint allows two retained exercises to swap positions.
			if err := t.queries.UpdateWorkoutExercise(ctx, db.UpdateWorkoutExerciseParams{
				ID: id, WorkoutID: workoutID, ExerciseID: exerciseID, Name: item.Name, Type: item.Type, Position: int32(position),
			}); err != nil {
				return err
			}
			if err := t.queries.DeleteWorkoutSets(ctx, id); err != nil {
				return err
			}
		} else if err := t.queries.InsertWorkoutExercise(ctx, db.InsertWorkoutExerciseParams{
			ID: id, WorkoutID: workoutID, ExerciseID: exerciseID, Name: item.Name, Type: item.Type, Position: int32(position),
		}); err != nil {
			return err
		}
		if err := t.writeSets(ctx, id, item.Sets); err != nil {
			return err
		}
	}
	return nil
}

func (t transaction) writeSets(ctx context.Context, exerciseID pgtype.UUID, sets []workouts.Set) error {
	for position, set := range sets {
		id, err := uuid.NewRandom()
		if err != nil {
			return err
		}
		if err := t.queries.InsertWorkoutSet(ctx, db.InsertWorkoutSetParams{
			ID: key(id), WorkoutExerciseID: exerciseID, Position: int32(position),
			Repetitions: integer(set.Repetitions), WeightGrams: integer(set.WeightGrams),
			DurationSeconds: integer(set.DurationSeconds), DistanceMeters: integer(set.DistanceMeters),
		}); err != nil {
			return err
		}
	}
	return nil
}

func (t transaction) Delete(ctx context.Context, owner, id uuid.UUID) error {
	return t.queries.DeleteWorkout(ctx, db.DeleteWorkoutParams{ID: key(id), OwnerID: key(owner)})
}

func DeleteByOwner(ctx context.Context, queries *db.Queries, owner uuid.UUID) error {
	return queries.DeleteWorkoutsByOwner(ctx, key(owner))
}

func get(ctx context.Context, queries *db.Queries, owner, id uuid.UUID) (workouts.Workout, error) {
	rows, err := queries.GetWorkout(ctx, db.GetWorkoutParams{ID: key(id), OwnerID: key(owner)})
	if err != nil {
		return workouts.Workout{}, err
	}
	if len(rows) == 0 {
		return workouts.Workout{}, workouts.ErrNotFound
	}
	workout := workouts.Workout{
		Summary:   summary(rows[0].ID, rows[0].StartedAt),
		Exercises: []workouts.Exercise{},
	}
	for _, row := range rows {
		if !row.WorkoutExerciseID.Valid {
			continue
		}
		last := len(workout.Exercises) - 1
		if last < 0 || workout.Exercises[last].ID != row.WorkoutExerciseID.Bytes {
			workout.Exercises = append(workout.Exercises, workouts.Exercise{
				ID: row.WorkoutExerciseID.Bytes, ExerciseID: row.ExerciseID.Bytes,
				Name: row.Name.String, Type: row.Type.String,
			})
			last++
		}
		if !row.SetID.Valid {
			continue
		}
		exercise := &workout.Exercises[last]
		exercise.Sets = append(exercise.Sets, workouts.Set{
			Type: row.Type.String, Repetitions: number(row.Repetitions), WeightGrams: number(row.WeightGrams),
			DurationSeconds: number(row.DurationSeconds), DistanceMeters: number(row.DistanceMeters),
		})
	}
	return workout, nil
}

func key(id uuid.UUID) pgtype.UUID {
	return pgtype.UUID{Bytes: id, Valid: true}
}

func timestamp(value time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: value.UTC(), Valid: true}
}

func summary(id pgtype.UUID, startedAt pgtype.Timestamptz) workouts.Summary {
	return workouts.Summary{ID: id.Bytes, StartedAt: startedAt.Time.UTC()}
}

func integer(value *int) pgtype.Int4 {
	if value == nil {
		return pgtype.Int4{}
	}
	return pgtype.Int4{Int32: int32(*value), Valid: true}
}

func number(value pgtype.Int4) *int {
	if !value.Valid {
		return nil
	}
	result := int(value.Int32)
	return &result
}
