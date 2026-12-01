package app

import (
	"context"
	"time"

	"github.com/google/uuid"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
)

type Transactor interface {
	Transact(context.Context, func(Tx) error) error
}

type Operator struct {
	store Transactor
	now   func() time.Time
}

func NewOperator(store Transactor, now func() time.Time) Operator {
	return Operator{store: store, now: now}
}

func (s Operator) SetAccountActive(ctx context.Context, id uuid.UUID, active bool) error {
	return s.store.Transact(ctx, func(tx Tx) error {
		accounts, err := tx.LockAccounts(ctx, []uuid.UUID{id})
		if err != nil {
			return err
		}
		if _, found := accounts[id]; !found {
			return users.ErrNotFound
		}
		if err := tx.SetAccountActive(ctx, id, active); err != nil {
			return err
		}
		if !active {
			return tx.RevokeAccountSessions(ctx, id, s.now().UTC())
		}
		return nil
	})
}

func (s Operator) DeleteAccount(ctx context.Context, id uuid.UUID) error {
	return s.store.Transact(ctx, func(tx Tx) error {
		accounts, err := tx.LockAccounts(ctx, []uuid.UUID{id})
		if err != nil {
			return err
		}
		active, found := accounts[id]
		if !found {
			return users.ErrNotFound
		}
		if active {
			return ErrAccountActive
		}
		if err := tx.DeleteWorkouts(ctx, id); err != nil {
			return err
		}
		if err := tx.DeletePersonalExercises(ctx, id); err != nil {
			return err
		}
		return tx.DeleteAccount(ctx, id)
	})
}
