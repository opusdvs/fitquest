#!/bin/sh
set -eu

run=$(mktemp -d)
project=fitquest-test-$(basename "$run" | tr '[:upper:]' '[:lower:]' | tr -cd '[:alnum:]')
export POSTGRES_DB=fitquest_test POSTGRES_USER=fitquest_test POSTGRES_PASSWORD=fitquest_test_only POSTGRES_PORT=0

compose() {
  docker compose --env-file /dev/null -p "$project" -f deploy/compose/compose.yaml "$@"
}

cleanup() {
  compose down --volumes >&2
  rmdir "$run"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
docker context show
compose up -d --wait --wait-timeout 120
address=$(compose port postgres 5432)
export FITQUEST_TEST_DATABASE_URL="postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${address}/${POSTGRES_DB}?sslmode=disable"
go -C apps/api tool goose -dir db/migrations postgres "$FITQUEST_TEST_DATABASE_URL" up
go -C apps/api tool goose -dir db/migrations postgres "$FITQUEST_TEST_DATABASE_URL" up
go -C apps/api test -v -mod=readonly -count=1 -tags=integration ./...
