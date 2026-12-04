-- name: ListExerciseHistorySets :many
WITH results AS NOT MATERIALIZED (
    SELECT w.id AS workout_id, w.started_at, e.id AS workout_exercise_id, e.exercise_id,
           e.name, e.type, e.position AS exercise_position, s.position AS set_position,
           s.repetitions, s.weight_grams, s.duration_seconds, s.distance_meters
    FROM workouts w
    JOIN workout_exercises e ON e.workout_id = w.id
    JOIN workout_sets s ON s.workout_exercise_id = e.id
    WHERE w.owner_id = sqlc.arg(owner_id) AND e.exercise_id = sqlc.arg(exercise_id)
      AND num_nonnulls(s.repetitions, s.weight_grams, s.duration_seconds, s.distance_meters) > 0
      AND (sqlc.narg(range_start)::timestamptz IS NULL OR w.started_at >= sqlc.narg(range_start))
      AND (sqlc.narg(range_end)::timestamptz IS NULL OR w.started_at < sqlc.narg(range_end))
      AND w.id IS DISTINCT FROM sqlc.narg(excluded_id)::uuid
      AND (sqlc.narg(after_time)::timestamptz IS NULL
           OR (w.started_at, w.id) < (sqlc.narg(after_time), sqlc.narg(after_id)::uuid))
), page AS (
    SELECT DISTINCT r.workout_id, r.started_at
    FROM results r
    ORDER BY r.started_at DESC, r.workout_id DESC
    LIMIT sqlc.arg(page_size)
)
SELECT r.workout_id, r.started_at, r.workout_exercise_id, r.exercise_id, r.name, r.type,
       r.repetitions, r.weight_grams, r.duration_seconds, r.distance_meters
FROM page p JOIN results r ON r.workout_id = p.workout_id
ORDER BY p.started_at DESC, p.workout_id DESC, r.exercise_position, r.set_position;
