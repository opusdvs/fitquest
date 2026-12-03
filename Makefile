.PHONY: check lint typecheck test build contract check-generated check-api-generated

check: lint typecheck test build contract check-generated

lint:
	go -C apps/api vet ./...
	pnpm exec biome lint apps/web/src

typecheck:
	pnpm --filter @fitquest/api-client typecheck
	pnpm --dir apps/web typecheck

test:
	go -C apps/api test -mod=readonly ./...
	pnpm --dir apps/web test

build:
	go -C apps/api build -mod=readonly -o /tmp/fitquest-api ./cmd/fitquest
	pnpm --dir apps/web build

contract:
	pnpm exec redocly lint contracts/openapi/fitquest.yaml

check-generated: check-api-generated
	./scripts/check-sqlc.sh

check-api-generated:
	pnpm generate:api --check

.PHONY: test-integration test-contract

test-integration:
	./scripts/test-integration.sh

test-contract: contract check-api-generated test-integration

.PHONY: test-e2e-accounts test-e2e-exercises test-e2e-workouts
test-e2e-accounts:
	./scripts/test-e2e-accounts.sh accounts.spec.ts

test-e2e-exercises:
	./scripts/test-e2e-accounts.sh exercises.spec.ts

test-e2e-workouts:
	./scripts/test-e2e-accounts.sh workouts.spec.ts

.PHONY: test-e2e-calendar
test-e2e-calendar:
	./scripts/test-e2e-accounts.sh calendar.spec.ts
