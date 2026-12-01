-- name: CreateAccount :one
INSERT INTO accounts (id, email, normalized_email, time_zone)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: AccountByEmail :one
SELECT * FROM accounts WHERE normalized_email = $1;

-- name: ActiveAccount :one
SELECT * FROM accounts WHERE id = $1 AND status = 'active';

-- name: UpdateAccountTimeZone :one
UPDATE accounts SET time_zone = $2 WHERE id = $1 AND status = 'active'
RETURNING *;

-- name: LockAccounts :many
SELECT id, status FROM accounts WHERE id = ANY($1::uuid[])
ORDER BY id FOR UPDATE;

-- name: SetAccountStatus :exec
UPDATE accounts SET status = $2 WHERE id = $1;

-- name: DeleteAccount :exec
DELETE FROM accounts WHERE id = $1;
