-- name: CreateCredentials :exec
INSERT INTO account_credentials (account_id, password_hash) VALUES ($1, $2);

-- name: PasswordHash :one
SELECT password_hash FROM account_credentials WHERE account_id = $1;

-- name: CreateSession :exec
INSERT INTO sessions (id, account_id, created_at, expires_at) VALUES ($1, $2, $3, $4);

-- name: InsertRefreshToken :exec
INSERT INTO refresh_tokens (token_hash, session_id, created_at) VALUES ($1, $2, $3);

-- name: RefreshAccountID :one
SELECT sessions.account_id FROM refresh_tokens
JOIN sessions ON sessions.id = refresh_tokens.session_id
WHERE refresh_tokens.token_hash = $1;

-- name: LockRefreshSession :one
SELECT sessions.*, refresh_tokens.used_at FROM refresh_tokens
JOIN sessions ON sessions.id = refresh_tokens.session_id
WHERE refresh_tokens.token_hash = $1
FOR UPDATE OF sessions;

-- name: LockActiveSession :one
SELECT id FROM sessions
WHERE id = sqlc.arg(id) AND account_id = sqlc.arg(account_id)
  AND expires_at > sqlc.arg(now) AND revoked_at IS NULL
FOR UPDATE;

-- name: MarkRefreshUsed :exec
UPDATE refresh_tokens SET used_at = $2 WHERE token_hash = $1;

-- name: RevokeSession :exec
UPDATE sessions SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL;

-- name: RevokeAccountSessions :exec
UPDATE sessions SET revoked_at = $2 WHERE account_id = $1 AND revoked_at IS NULL;

-- name: IsActiveSession :one
SELECT EXISTS (
    SELECT 1 FROM sessions
    JOIN accounts ON accounts.id = sessions.account_id
    WHERE sessions.id = $1 AND sessions.account_id = $2
      AND sessions.expires_at > $3 AND sessions.revoked_at IS NULL AND accounts.status = 'active'
);
