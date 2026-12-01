package tokens

import (
	"encoding/base64"
	"errors"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
)

const (
	accessType     = "fitquest-access+jwt"
	accessAudience = "fitquest-api"
	accessLifetime = 10 * time.Minute
)

type JWT struct {
	issuer string
	key    []byte
}

type accessClaims struct {
	jwt.RegisteredClaims
	SessionID string `json:"sid"`
}

func NewJWT(issuer, encodedKey string) (JWT, error) {
	encoding := base64.RawURLEncoding.Strict()
	key, err := encoding.DecodeString(encodedKey)
	if err != nil || len(key) < 32 || encoding.EncodeToString(key) != encodedKey {
		return JWT{}, errors.New("AUTH_JWT_KEY must encode at least 32 bytes as unpadded Base64URL")
	}
	return JWT{issuer: issuer, key: key}, nil
}

func (j JWT) Issue(session auth.Session, now time.Time) (auth.AccessToken, error) {
	now = now.UTC().Truncate(time.Second)
	exp := jwt.NewNumericDate(now.Add(accessLifetime))
	if session.ExpiresAt.Before(exp.Time) {
		exp = jwt.NewNumericDate(session.ExpiresAt)
	}
	id, err := uuid.NewRandom()
	if err != nil {
		return auth.AccessToken{}, err
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, accessClaims{
		RegisteredClaims: jwt.RegisteredClaims{
			ID: id.String(), Issuer: j.issuer, Audience: jwt.ClaimStrings{accessAudience},
			Subject: session.AccountID.String(), IssuedAt: jwt.NewNumericDate(now), ExpiresAt: exp,
		},
		SessionID: session.ID.String(),
	})
	token.Header["typ"] = accessType
	raw, err := token.SignedString(j.key)
	return auth.AccessToken{Value: raw, ExpiresAt: exp.Time}, err
}

func (j JWT) Verify(raw string, now time.Time) (auth.Identity, error) {
	var claims accessClaims
	_, err := jwt.ParseWithClaims(raw, &claims, func(token *jwt.Token) (any, error) {
		if token.Header["typ"] != accessType {
			return nil, auth.ErrSession
		}
		return j.key, nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithIssuer(j.issuer), jwt.WithAudience(accessAudience), jwt.WithIssuedAt(),
		jwt.WithTimeFunc(func() time.Time { return now }), jwt.WithExpirationRequired(), jwt.WithStrictDecoding())
	if err != nil || claims.IssuedAt == nil || !claims.ExpiresAt.After(claims.IssuedAt.Time) ||
		claims.ExpiresAt.Sub(claims.IssuedAt.Time) > accessLifetime {
		return auth.Identity{}, auth.ErrSession
	}
	accountID, accountErr := uuid.Parse(claims.Subject)
	sessionID, sessionErr := uuid.Parse(claims.SessionID)
	if accountErr != nil || sessionErr != nil || accountID.String() != claims.Subject || sessionID.String() != claims.SessionID {
		return auth.Identity{}, auth.ErrSession
	}
	return auth.Identity{AccountID: accountID, SessionID: sessionID}, nil
}
