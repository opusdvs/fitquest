package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
	"github.com/opusdvs/fitquest/apps/api/internal/db"
	exercisedb "github.com/opusdvs/fitquest/apps/api/internal/exercises/postgres"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
	userdb "github.com/opusdvs/fitquest/apps/api/internal/users/postgres"
	workoutdb "github.com/opusdvs/fitquest/apps/api/internal/workouts/postgres"
)

type Store struct {
	userdb.Store
	queries *db.Queries
	pool    *pgxpool.Pool
}

func New(pool *pgxpool.Pool, accounts userdb.Store) Store {
	return Store{Store: accounts, queries: db.New(pool), pool: pool}
}

func (s Store) PasswordHash(ctx context.Context, id uuid.UUID) (string, error) {
	hash, err := s.queries.PasswordHash(ctx, key(id))
	if errors.Is(err, pgx.ErrNoRows) {
		return "", users.ErrNotFound
	}
	return hash, err
}

func (s Store) IsActiveSession(ctx context.Context, identity auth.Identity, now time.Time) (bool, error) {
	return s.queries.IsActiveSession(ctx, db.IsActiveSessionParams{
		ID: key(identity.SessionID), AccountID: key(identity.AccountID), ExpiresAt: timestamp(now),
	})
}

func (s Store) Transact(ctx context.Context, action func(auth.Tx) error) error {
	return pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.ReadCommitted}, func(tx pgx.Tx) error {
		queries := s.queries.WithTx(tx)
		return action(transaction{Store: userdb.New(queries), queries: queries})
	})
}

type transaction struct {
	userdb.Store
	queries *db.Queries
}

func (t transaction) DeleteWorkouts(ctx context.Context, id uuid.UUID) error {
	return workoutdb.DeleteByOwner(ctx, t.queries, id)
}

func (t transaction) DeletePersonalExercises(ctx context.Context, id uuid.UUID) error {
	return exercisedb.DeletePersonalExercises(ctx, t.queries, id)
}

func (t transaction) CreateCredentials(ctx context.Context, id uuid.UUID, hash string) error {
	return t.queries.CreateCredentials(ctx, db.CreateCredentialsParams{AccountID: key(id), PasswordHash: hash})
}

func (t transaction) RefreshAccountID(ctx context.Context, hash auth.TokenHash) (uuid.UUID, error) {
	id, err := t.queries.RefreshAccountID(ctx, hash[:])
	return id.Bytes, sessionError(err)
}

func (t transaction) LockRefreshSession(ctx context.Context, hash auth.TokenHash) (auth.TokenSession, error) {
	row, err := t.queries.LockRefreshSession(ctx, hash[:])
	if err != nil {
		return auth.TokenSession{}, sessionError(err)
	}
	return auth.TokenSession{Session: auth.Session{
		ID: row.ID.Bytes, AccountID: row.AccountID.Bytes, CreatedAt: row.CreatedAt.Time,
		ExpiresAt: row.ExpiresAt.Time, Revoked: row.RevokedAt.Valid,
	}, Used: row.UsedAt.Valid}, nil
}

func (t transaction) CreateSession(ctx context.Context, session auth.Session) error {
	return t.queries.CreateSession(ctx, db.CreateSessionParams{
		ID: key(session.ID), AccountID: key(session.AccountID),
		CreatedAt: timestamp(session.CreatedAt), ExpiresAt: timestamp(session.ExpiresAt),
	})
}

func (t transaction) InsertRefreshToken(ctx context.Context, hash auth.TokenHash, sessionID uuid.UUID, now time.Time) error {
	return t.queries.InsertRefreshToken(ctx, db.InsertRefreshTokenParams{
		TokenHash: hash[:], SessionID: key(sessionID), CreatedAt: timestamp(now),
	})
}

func (t transaction) MarkRefreshUsed(ctx context.Context, hash auth.TokenHash, now time.Time) error {
	return t.queries.MarkRefreshUsed(ctx, db.MarkRefreshUsedParams{TokenHash: hash[:], UsedAt: timestamp(now)})
}

func (t transaction) RevokeSession(ctx context.Context, id uuid.UUID, now time.Time) error {
	return t.queries.RevokeSession(ctx, db.RevokeSessionParams{ID: key(id), RevokedAt: timestamp(now)})
}

func (t transaction) RevokeAccountSessions(ctx context.Context, id uuid.UUID, now time.Time) error {
	return t.queries.RevokeAccountSessions(ctx, db.RevokeAccountSessionsParams{AccountID: key(id), RevokedAt: timestamp(now)})
}

func key(id uuid.UUID) pgtype.UUID {
	return pgtype.UUID{Bytes: id, Valid: true}
}

func timestamp(t time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: t, Valid: true}
}

func sessionError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return auth.ErrSession
	}
	return err
}
