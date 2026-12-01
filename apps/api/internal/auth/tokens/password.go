package tokens

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"strings"

	"golang.org/x/crypto/argon2"
	"golang.org/x/text/unicode/norm"
)

const (
	passwordMemory   = 19 * 1024
	passwordPasses   = 2
	passwordThreads  = 1
	passwordHashSize = 32
	passwordSaltSize = 16
	passwordHeader   = "$argon2id$v=19$m=19456,t=2,p=1$"
)

type Argon2id struct{}

func (Argon2id) Hash(password string) (string, error) {
	var salt [passwordSaltSize]byte
	if _, err := rand.Read(salt[:]); err != nil {
		return "", err
	}
	hash := passwordKey(password, salt[:])
	encode := base64.RawStdEncoding.EncodeToString
	return passwordHeader + encode(salt[:]) + "$" + encode(hash), nil
}

func (Argon2id) Verify(password, encoded string) (bool, error) {
	var salt [passwordSaltSize]byte
	var expected [passwordHashSize]byte
	if encoded != "" {
		value, validHeader := strings.CutPrefix(encoded, passwordHeader)
		saltText, hashText, validParts := strings.Cut(value, "$")
		decode := base64.RawStdEncoding.Strict().DecodeString
		saltBytes, saltErr := decode(saltText)
		hashBytes, hashErr := decode(hashText)
		if !validHeader || !validParts || saltErr != nil || hashErr != nil ||
			len(saltBytes) != len(salt) || len(hashBytes) != len(expected) {
			return false, errors.New("invalid stored password hash")
		}
		copy(salt[:], saltBytes)
		copy(expected[:], hashBytes)
	}
	actual := passwordKey(password, salt[:])
	matches := subtle.ConstantTimeCompare(actual, expected[:]) == 1
	return matches && encoded != "", nil
}

func passwordKey(password string, salt []byte) []byte {
	return argon2.IDKey([]byte(norm.NFC.String(password)), salt, passwordPasses, passwordMemory, passwordThreads, passwordHashSize)
}
