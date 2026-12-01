-- name: ListExerciseCategories :many
SELECT id, code, name FROM exercise_categories ORDER BY code;

-- name: ListAvailableExercises :many
SELECT id, category_id, name, type, owner_id FROM exercises
WHERE (owner_id IS NULL OR owner_id = sqlc.arg(owner_id))
  AND (sqlc.narg(category_id)::uuid IS NULL OR category_id = sqlc.narg(category_id))
ORDER BY name, id;

-- name: AvailableExercise :one
SELECT id, category_id, name, type, owner_id FROM exercises
WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2);

-- name: CreatePersonalExercise :one
INSERT INTO exercises (id, category_id, name, type, owner_id)
VALUES ($1, $2, $3, $4, sqlc.arg(owner_id)::uuid)
RETURNING id, category_id, name, type, owner_id;

-- name: DeletePersonalExercises :exec
DELETE FROM exercises WHERE owner_id = $1;
