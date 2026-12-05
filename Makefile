.PHONY: check lint typecheck test build contract check-generated check-api-generated check-exercise-animations check-exercise-thumbnails

check: lint typecheck test build contract check-generated check-exercise-animations check-exercise-thumbnails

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

check-exercise-animations:
	node scripts/exercise-animations/validate.mjs

check-exercise-thumbnails:
	node scripts/exercise-animations/validate-thumbnails.mjs

.PHONY: test-integration test-contract

test-integration:
	./scripts/test-integration.sh

test-contract: contract check-api-generated test-integration

.PHONY: test-e2e-accounts test-e2e-exercises test-e2e-workouts
test-e2e-accounts:
	./scripts/test-e2e.sh accounts.spec.ts
	./scripts/test-e2e.sh landing.spec.ts

test-e2e-exercises:
	./scripts/test-e2e.sh exercises.spec.ts
	./scripts/test-e2e.sh exercise-details.spec.ts

test-e2e-workouts:
	./scripts/test-e2e.sh workouts.spec.ts
	./scripts/test-e2e.sh create-workout.spec.ts
	./scripts/test-e2e.sh empty-workout.spec.ts
	./scripts/test-e2e.sh add-set-dialog.spec.ts
	./scripts/test-e2e.sh exercise-history.spec.ts
	./scripts/test-e2e.sh horizontal-sets.spec.ts
	./scripts/test-e2e.sh compact-layout.spec.ts
	./scripts/test-e2e.sh simplified-pages.spec.ts

.PHONY: test-e2e-calendar
test-e2e-calendar:
	./scripts/test-e2e.sh calendar.spec.ts

.PHONY: test-e2e test-e2e-journey
test-e2e-journey:
	./scripts/test-e2e.sh journey.spec.ts

test-e2e:
	@status=0; for suite in accounts exercises workouts calendar journey coordination accessibility theme; do \
		$(MAKE) test-e2e-$$suite || status=1; \
	done; exit $$status

.PHONY: test-e2e-coordination
test-e2e-coordination:
	./scripts/test-e2e.sh coordination.spec.ts

.PHONY: test-e2e-accessibility
test-e2e-accessibility:
	./scripts/test-e2e.sh accessibility.spec.ts

.PHONY: test-e2e-theme
test-e2e-theme:
	./scripts/test-e2e.sh theme.spec.ts
