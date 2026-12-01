package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"time"

	"github.com/google/uuid"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
)

const SessionLifetime = 24 * time.Hour

var (
	ErrCredentials   = errors.New("invalid credentials")
	ErrSession       = errors.New("active session required")
	ErrAccountActive = errors.New("disable the account before deleting it")
)

type TokenHash [sha256.Size]byte

type Session struct {
	ID        uuid.UUID
	AccountID uuid.UUID
	CreatedAt time.Time
	ExpiresAt time.Time
	Revoked   bool
}

type TokenSession struct {
	Session
	Used bool
}

type Identity struct {
	AccountID uuid.UUID
	SessionID uuid.UUID
}

type AccessToken struct {
	Value     string
	ExpiresAt time.Time
}

type Tokens struct {
	AccessToken
	Refresh          string
	SessionExpiresAt time.Time
}

type AccessTokens interface {
	Issue(Session, time.Time) (AccessToken, error)
	Verify(string, time.Time) (Identity, error)
}

type Passwords interface {
	Hash(string) (string, error)
	Verify(password, encoded string) (bool, error)
}

type Store interface {
	AccountByEmail(context.Context, string) (users.Account, error)
	PasswordHash(context.Context, uuid.UUID) (string, error)
	IsActiveSession(context.Context, Identity, time.Time) (bool, error)
	Transactor
}

type Tx interface {
	CreateAccount(context.Context, users.Profile, string) (users.Profile, error)
	CreateCredentials(context.Context, uuid.UUID, string) error
	LockAccounts(context.Context, []uuid.UUID) (map[uuid.UUID]bool, error)
	SetAccountActive(context.Context, uuid.UUID, bool) error
	DeleteWorkouts(context.Context, uuid.UUID) error
	DeletePersonalExercises(context.Context, uuid.UUID) error
	DeleteAccount(context.Context, uuid.UUID) error
	RefreshAccountID(context.Context, TokenHash) (uuid.UUID, error)
	LockRefreshSession(context.Context, TokenHash) (TokenSession, error)
	CreateSession(context.Context, Session) error
	InsertRefreshToken(context.Context, TokenHash, uuid.UUID, time.Time) error
	MarkRefreshUsed(context.Context, TokenHash, time.Time) error
	RevokeSession(context.Context, uuid.UUID, time.Time) error
	RevokeAccountSessions(context.Context, uuid.UUID, time.Time) error
}

type Service struct {
	store     Store
	access    AccessTokens
	passwords Passwords
	now       func() time.Time
}

func New(store Store, access AccessTokens, passwords Passwords, now func() time.Time) *Service {
	return &Service{store: store, access: access, passwords: passwords, now: now}
}

func (s *Service) Register(ctx context.Context, email, normalized, password, zone string) (users.Profile, error) {
	hash, err := s.passwords.Hash(password)
	if err != nil {
		return users.Profile{}, err
	}
	id, err := uuid.NewRandom()
	if err != nil {
		return users.Profile{}, err
	}
	var profile users.Profile
	err = s.store.Transact(ctx, func(tx Tx) error {
		profile, err = tx.CreateAccount(ctx, users.Profile{ID: id, Email: email, TimeZone: zone}, normalized)
		if err != nil {
			return err
		}
		return tx.CreateCredentials(ctx, id, hash)
	})
	return profile, err
}

func (s *Service) Login(ctx context.Context, normalized, password, previousRefresh string) (Tokens, error) {
	account, err := s.store.AccountByEmail(ctx, normalized)
	if err != nil && !errors.Is(err, users.ErrNotFound) {
		return Tokens{}, err
	}
	var encoded string
	if err == nil {
		encoded, err = s.store.PasswordHash(ctx, account.ID)
		if err != nil && !errors.Is(err, users.ErrNotFound) {
			return Tokens{}, err
		}
	}
	matches, err := s.passwords.Verify(password, encoded)
	if err != nil {
		return Tokens{}, err
	}
	if !matches || !account.Active {
		return Tokens{}, ErrCredentials
	}
	id, err := uuid.NewRandom()
	if err != nil {
		return Tokens{}, err
	}
	oldHash, hasOld := parseRefresh(previousRefresh)
	var result Tokens
	err = s.store.Transact(ctx, func(tx Tx) error {
		ids := []uuid.UUID{account.ID}
		var revokePrevious bool
		if hasOld {
			oldAccount, err := tx.RefreshAccountID(ctx, oldHash)
			if err != nil && !errors.Is(err, ErrSession) {
				return err
			}
			revokePrevious = err == nil
			if revokePrevious && oldAccount != account.ID {
				ids = append(ids, oldAccount)
			}
		}
		accounts, err := tx.LockAccounts(ctx, ids)
		if err != nil {
			return err
		}
		if !accounts[account.ID] {
			return ErrCredentials
		}
		now := s.now().UTC()
		if revokePrevious {
			if err := revokeRefreshSession(ctx, tx, oldHash, now); err != nil {
				return err
			}
		}
		created := now.Truncate(time.Second)
		session := Session{ID: id, AccountID: account.ID, CreatedAt: created, ExpiresAt: created.Add(SessionLifetime)}
		if err := tx.CreateSession(ctx, session); err != nil {
			return err
		}
		result, err = s.issue(ctx, tx, session, now)
		return err
	})
	return result, err
}

func (s *Service) Refresh(ctx context.Context, raw string) (Tokens, error) {
	hash, valid := parseRefresh(raw)
	if !valid {
		return Tokens{}, ErrSession
	}
	var result Tokens
	err := s.withRefreshAccount(ctx, hash, func(tx Tx, active bool) error {
		token, err := tx.LockRefreshSession(ctx, hash)
		if errors.Is(err, ErrSession) {
			return nil
		}
		if err != nil {
			return err
		}
		now := s.now().UTC()
		if !active || token.Revoked || !now.Before(token.ExpiresAt) {
			return nil
		}
		if token.Used {
			// A replay revokes the session even though the HTTP response is a rejection.
			return tx.RevokeSession(ctx, token.ID, now)
		}
		if err := tx.MarkRefreshUsed(ctx, hash, now); err != nil {
			return err
		}
		result, err = s.issue(ctx, tx, token.Session, now)
		return err
	})
	if err == nil && result.Refresh == "" {
		err = ErrSession
	}
	return result, err
}

func (s *Service) Logout(ctx context.Context, raw string) error {
	hash, valid := parseRefresh(raw)
	if !valid {
		return nil
	}
	return s.withRefreshAccount(ctx, hash, func(tx Tx, _ bool) error {
		return revokeRefreshSession(ctx, tx, hash, s.now().UTC())
	})
}

func (s *Service) Authenticate(ctx context.Context, raw string) (Identity, error) {
	now := s.now().UTC()
	identity, err := s.access.Verify(raw, now)
	if err != nil {
		return Identity{}, ErrSession
	}
	active, err := s.store.IsActiveSession(ctx, identity, now)
	if err != nil {
		return Identity{}, err
	}
	if !active {
		return Identity{}, ErrSession
	}
	return identity, nil
}

func (s *Service) withRefreshAccount(ctx context.Context, hash TokenHash, action func(Tx, bool) error) error {
	return s.store.Transact(ctx, func(tx Tx) error {
		id, err := tx.RefreshAccountID(ctx, hash)
		if errors.Is(err, ErrSession) {
			return nil
		}
		if err != nil {
			return err
		}
		accounts, err := tx.LockAccounts(ctx, []uuid.UUID{id})
		if err != nil {
			return err
		}
		if active, found := accounts[id]; found {
			return action(tx, active)
		}
		return nil
	})
}

func revokeRefreshSession(ctx context.Context, tx Tx, hash TokenHash, now time.Time) error {
	session, err := tx.LockRefreshSession(ctx, hash)
	if errors.Is(err, ErrSession) {
		return nil
	}
	if err != nil {
		return err
	}
	return tx.RevokeSession(ctx, session.ID, now)
}

func (s *Service) issue(ctx context.Context, tx Tx, session Session, now time.Time) (Tokens, error) {
	var secret [32]byte
	if _, err := rand.Read(secret[:]); err != nil {
		return Tokens{}, err
	}
	access, err := s.access.Issue(session, now)
	if err != nil {
		return Tokens{}, err
	}
	if err := tx.InsertRefreshToken(ctx, sha256.Sum256(secret[:]), session.ID, now); err != nil {
		return Tokens{}, err
	}
	return Tokens{AccessToken: access, Refresh: base64.RawURLEncoding.EncodeToString(secret[:]), SessionExpiresAt: session.ExpiresAt}, nil
}

func parseRefresh(raw string) (TokenHash, bool) {
	if len(raw) != base64.RawURLEncoding.EncodedLen(32) {
		return TokenHash{}, false
	}
	secret, err := base64.RawURLEncoding.Strict().DecodeString(raw)
	if err != nil || len(secret) != 32 {
		return TokenHash{}, false
	}
	return sha256.Sum256(secret), true
}
