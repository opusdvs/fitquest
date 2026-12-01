package postgres

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/opusdvs/fitquest/apps/api/internal/db"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
)

type Store struct {
	queries *db.Queries
}

func New(queries *db.Queries) Store {
	return Store{queries: queries}
}

func (s Store) CreateAccount(ctx context.Context, profile users.Profile, normalized string) (users.Profile, error) {
	row, err := s.queries.CreateAccount(ctx, db.CreateAccountParams{
		ID: pgtype.UUID{Bytes: profile.ID, Valid: true}, Email: profile.Email,
		NormalizedEmail: normalized, TimeZone: profile.TimeZone,
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "accounts_normalized_email_key" {
		return users.Profile{}, users.ErrEmailConflict
	}
	return accountProfile(row), err
}

func (s Store) AccountByEmail(ctx context.Context, normalized string) (users.Account, error) {
	row, err := s.queries.AccountByEmail(ctx, normalized)
	return users.Account{Profile: accountProfile(row), Active: row.Status == "active"}, accountError(err)
}

func (s Store) ActiveProfile(ctx context.Context, id uuid.UUID) (users.Profile, error) {
	row, err := s.queries.ActiveAccount(ctx, pgtype.UUID{Bytes: id, Valid: true})
	return accountProfile(row), accountError(err)
}

func (s Store) UpdateTimeZone(ctx context.Context, id uuid.UUID, zone string) (users.Profile, error) {
	row, err := s.queries.UpdateAccountTimeZone(ctx, db.UpdateAccountTimeZoneParams{
		ID: pgtype.UUID{Bytes: id, Valid: true}, TimeZone: zone,
	})
	return accountProfile(row), accountError(err)
}

func (s Store) LockAccounts(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	keys := make([]pgtype.UUID, len(ids))
	for i, id := range ids {
		keys[i] = pgtype.UUID{Bytes: id, Valid: true}
	}
	rows, err := s.queries.LockAccounts(ctx, keys)
	if err != nil {
		return nil, err
	}
	accounts := make(map[uuid.UUID]bool, len(rows))
	for _, row := range rows {
		accounts[row.ID.Bytes] = row.Status == "active"
	}
	return accounts, nil
}

func (s Store) SetAccountActive(ctx context.Context, id uuid.UUID, active bool) error {
	status := "disabled"
	if active {
		status = "active"
	}
	return s.queries.SetAccountStatus(ctx, db.SetAccountStatusParams{
		ID: pgtype.UUID{Bytes: id, Valid: true}, Status: status,
	})
}

func (s Store) DeleteAccount(ctx context.Context, id uuid.UUID) error {
	return s.queries.DeleteAccount(ctx, pgtype.UUID{Bytes: id, Valid: true})
}

func accountProfile(row db.Account) users.Profile {
	return users.Profile{ID: row.ID.Bytes, Email: row.Email, TimeZone: row.TimeZone}
}

func accountError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return users.ErrNotFound
	}
	return err
}
