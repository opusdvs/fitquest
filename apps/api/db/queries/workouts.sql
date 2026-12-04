-- name: ListWorkouts :many
SELECT id, started_at FROM workouts
WHERE owner_id = sqlc.arg(owner_id)
ORDER BY started_at DESC, id DESC
LIMIT sqlc.arg(page_size);

-- name: ListWorkoutsAfter :many
SELECT id, started_at FROM workouts
WHERE owner_id = sqlc.arg(owner_id)
  AND (started_at, id) < (sqlc.arg(after_time)::timestamptz, sqlc.arg(after_id)::uuid)
ORDER BY started_at DESC, id DESC
LIMIT sqlc.arg(page_size);

-- name: ListWorkoutsInRange :many
SELECT id, started_at FROM workouts
WHERE owner_id = sqlc.arg(owner_id)
  AND started_at >= sqlc.arg(range_start)
  AND started_at < sqlc.arg(range_end)
ORDER BY started_at ASC, id ASC;

-- name: GetWorkout :many
SELECT w.id, w.started_at, e.id AS workout_exercise_id, e.exercise_id, e.name, e.type,
       s.id AS set_id, s.repetitions, s.weight_grams, s.duration_seconds, s.distance_meters
FROM workouts w
LEFT JOIN workout_exercises e ON e.workout_id = w.id
LEFT JOIN workout_sets s ON s.workout_exercise_id = e.id
WHERE w.id = sqlc.arg(id) AND w.owner_id = sqlc.arg(owner_id)
ORDER BY e.position, s.position;

-- name: LockWorkout :one
SELECT id FROM workouts
WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id)
FOR UPDATE;

-- name: InsertWorkout :exec
INSERT INTO workouts (id, owner_id, started_at, created_at, updated_at)
VALUES (sqlc.arg(id), sqlc.arg(owner_id), sqlc.arg(started_at), sqlc.arg(now), sqlc.arg(now));

-- name: UpdateWorkout :exec
UPDATE workouts SET started_at = sqlc.arg(started_at), updated_at = sqlc.arg(now)
WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id);

-- name: InsertWorkoutExercise :exec
INSERT INTO workout_exercises (id, workout_id, exercise_id, name, type, position)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: UpdateWorkoutExercise :exec
UPDATE workout_exercises
SET exercise_id = sqlc.arg(exercise_id), name = sqlc.arg(name),
    type = sqlc.arg(type), position = sqlc.arg(position)
WHERE workout_id = sqlc.arg(workout_id) AND id = sqlc.arg(id);

-- name: DeleteOmittedWorkoutExercises :exec
DELETE FROM workout_exercises
WHERE workout_id = sqlc.arg(workout_id)
  AND NOT (id = ANY(sqlc.arg(retained_ids)::uuid[]));

-- name: DeleteWorkoutSets :exec
DELETE FROM workout_sets WHERE workout_exercise_id = sqlc.arg(workout_exercise_id);

-- name: InsertWorkoutSet :exec
INSERT INTO workout_sets (id, workout_exercise_id, position, repetitions, weight_grams, duration_seconds, distance_meters)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: DeleteWorkout :exec
DELETE FROM workouts WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id);

-- name: DeleteWorkoutsByOwner :exec
DELETE FROM workouts WHERE owner_id = $1;
