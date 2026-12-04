package postgres

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/opusdvs/fitquest/apps/api/internal/db"
	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
)

// PostgreSQL stores microseconds. Both >= from and < before require rounding
// a more precise boundary upward to preserve comparisons with stored instants.
func historyBoundary(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return timestamp(t.Add(time.Microsecond - time.Nanosecond).Truncate(time.Microsecond))
}

func (s Store) ListExerciseHistory(
	ctx context.Context,
	owner uuid.UUID,
	filter workouts.ExerciseHistoryFilter,
	limit int,
) ([]workouts.Workout, error) {
	params := db.ListExerciseHistorySetsParams{
		OwnerID: key(owner), ExerciseID: key(filter.ExerciseID), PageSize: int32(limit),
		RangeStart: historyBoundary(filter.From), RangeEnd: historyBoundary(filter.Before),
	}
	if filter.ExcludeWorkoutID != nil {
		params.ExcludedID = key(*filter.ExcludeWorkoutID)
	}
	if filter.After != nil {
		params.AfterID = key(filter.After.ID)
		params.AfterTime = timestamp(filter.After.StartedAt)
	}
	rows, err := s.queries.ListExerciseHistorySets(ctx, params)
	if err != nil {
		return nil, err
	}
	items := []workouts.Workout{}
	for _, row := range rows {
		if len(items) == 0 || items[len(items)-1].ID != row.WorkoutID.Bytes {
			items = append(items, workouts.Workout{Summary: summary(row.WorkoutID, row.StartedAt)})
		}
		workout := &items[len(items)-1]
		last := len(workout.Exercises) - 1
		if last < 0 || workout.Exercises[last].ID != row.WorkoutExerciseID.Bytes {
			workout.Exercises = append(workout.Exercises, workouts.Exercise{
				ID: row.WorkoutExerciseID.Bytes, ExerciseID: row.ExerciseID.Bytes, Name: row.Name, Type: row.Type,
			})
			last++
		}
		exercise := &workout.Exercises[last]
		exercise.Sets = append(exercise.Sets, workouts.Set{
			Type: row.Type, Repetitions: number(row.Repetitions), WeightGrams: number(row.WeightGrams),
			DurationSeconds: number(row.DurationSeconds), DistanceMeters: number(row.DistanceMeters),
		})
	}
	return items, nil
}
