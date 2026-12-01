package tokens

import (
	"bytes"
	"encoding/base64"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
)

func TestPasswordHash(t *testing.T) {
	passwords := Argon2id{}
	first, err := passwords.Hash(" long pass cafe\u0301 ")
	if err != nil {
		t.Fatal(err)
	}
	second, err := passwords.Hash(" long pass café ")
	if err != nil || second == first {
		t.Fatal("expected independently salted hashes")
	}
	cases := []struct {
		password, hash string
		match          bool
	}{
		{" long pass café ", first, true},
		{" long pass cafe\u0301 ", second, true},
		{"long pass café", first, false},
		{" long pass Café ", first, false},
		{" long pass café ", "", false},
	}
	for i, tc := range cases {
		match, err := passwords.Verify(tc.password, tc.hash)
		if err != nil || match != tc.match {
			t.Errorf("case %d: match=%t, err=%v", i, match, err)
		}
	}
	if _, err := passwords.Verify("password", "corrupt hash"); err == nil {
		t.Error("expected a stored hash parsing error")
	}
}

func TestJWTValidation(t *testing.T) {
	const issuer = "https://fitquest.example.test"
	key := bytes.Repeat([]byte{42}, 32)
	signer, err := NewJWT(issuer, base64.RawURLEncoding.EncodeToString(key))
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	session := auth.Session{ID: uuid.New(), AccountID: uuid.New(), ExpiresAt: now.Add(30 * time.Second)}
	token, err := signer.Issue(session, now)
	if err != nil || !token.ExpiresAt.Equal(session.ExpiresAt) {
		t.Fatal("JWT must expire by the end of the session")
	}
	identity, err := signer.Verify(token.Value, now)
	if err != nil || identity.SessionID != session.ID || identity.AccountID != session.AccountID {
		t.Fatal("issued JWT must verify")
	}
	if _, err := signer.Verify(token.Value, token.ExpiresAt); err == nil {
		t.Error("JWT accepted at the expiration boundary")
	}

	cases := []struct {
		name   string
		change func(*jwt.Token, *accessClaims) []byte
	}{
		{"signature", func(_ *jwt.Token, _ *accessClaims) []byte { return bytes.Repeat([]byte{24}, 32) }},
		{"alg", func(token *jwt.Token, _ *accessClaims) []byte {
			token.Method = jwt.SigningMethodHS512
			token.Header["alg"] = token.Method.Alg()
			return key
		}},
		{"type", func(token *jwt.Token, _ *accessClaims) []byte { token.Header["typ"] = "JWT"; return key }},
		{"issuer", func(_ *jwt.Token, c *accessClaims) []byte { c.Issuer = "https://other.example.test"; return key }},
		{"audience", func(_ *jwt.Token, c *accessClaims) []byte { c.Audience = jwt.ClaimStrings{"other"}; return key }},
		{"missing iat", func(_ *jwt.Token, c *accessClaims) []byte { c.IssuedAt = nil; return key }},
		{"future iat", func(_ *jwt.Token, c *accessClaims) []byte {
			c.IssuedAt = jwt.NewNumericDate(now.Add(time.Second))
			return key
		}},
		{"missing exp", func(_ *jwt.Token, c *accessClaims) []byte { c.ExpiresAt = nil; return key }},
		{"long lifetime", func(_ *jwt.Token, c *accessClaims) []byte {
			c.ExpiresAt = jwt.NewNumericDate(now.Add(11 * time.Minute))
			return key
		}},
		{"subject", func(_ *jwt.Token, c *accessClaims) []byte { c.Subject = "missing"; return key }},
		{"session", func(_ *jwt.Token, c *accessClaims) []byte { c.SessionID = ""; return key }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			claims := &accessClaims{RegisteredClaims: jwt.RegisteredClaims{
				Issuer: issuer, Subject: session.AccountID.String(), Audience: jwt.ClaimStrings{accessAudience},
				IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(session.ExpiresAt),
			}, SessionID: session.ID.String()}
			token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
			token.Header["typ"] = accessType
			raw, err := token.SignedString(tc.change(token, claims))
			if err != nil {
				t.Fatal(err)
			}
			if _, err := signer.Verify(raw, now); err == nil {
				t.Error("accepted invalid token")
			}
		})
	}
}

func TestJWTKeyConfig(t *testing.T) {
	key := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{20}, 32))
	for _, invalid := range []string{"", "a", key + "=", key + "\n", base64.RawURLEncoding.EncodeToString(make([]byte, 31))} {
		if _, err := NewJWT("https://fitquest.example.test", invalid); err == nil {
			t.Error("accepted invalid key encoding or length")
		}
	}
}
