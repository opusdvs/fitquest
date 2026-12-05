-- name: ListExerciseCategories :many
SELECT id, code, name FROM exercise_categories ORDER BY code;

-- name: ListAvailableExercises :many
SELECT sqlc.embed(e), (f.exercise_id IS NOT NULL)::boolean AS favorite
FROM exercises e
LEFT JOIN exercise_favorites f ON f.exercise_id = e.id AND f.account_id = sqlc.arg(owner_id)
WHERE (e.owner_id IS NULL OR e.owner_id = sqlc.arg(owner_id))
  AND (sqlc.narg(category_id)::uuid IS NULL OR e.category_id = sqlc.narg(category_id))
  AND (sqlc.narg(equipment)::text IS NULL OR sqlc.narg(equipment) = ANY(e.equipment))
  AND (sqlc.narg(type)::text IS NULL OR e.type = sqlc.narg(type))
  AND (sqlc.narg(movement_type)::text IS NULL OR e.movement_type = sqlc.narg(movement_type))
  AND (NOT sqlc.arg(favorites_only)::boolean OR f.exercise_id IS NOT NULL)
ORDER BY e.name, e.id;

-- name: AvailableExercise :one
SELECT * FROM exercises
WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2);

-- name: CreatePersonalExercise :one
INSERT INTO exercises (id, category_id, name, type, owner_id, alternatives, equipment, movement_type)
VALUES (sqlc.arg(id), sqlc.arg(category_id), sqlc.arg(name), sqlc.arg(type), sqlc.arg(owner_id)::uuid, sqlc.arg(alternatives), sqlc.arg(equipment), sqlc.narg(movement_type))
RETURNING *;

-- name: AddExerciseFavorite :exec
INSERT INTO exercise_favorites (account_id, exercise_id)
VALUES ($1, $2)
ON CONFLICT DO NOTHING;

-- name: RemoveExerciseFavorite :exec
DELETE FROM exercise_favorites WHERE account_id = $1 AND exercise_id = $2;

-- name: DeletePersonalExercises :exec
DELETE FROM exercises WHERE owner_id = $1;
