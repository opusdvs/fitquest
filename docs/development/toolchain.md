# Инструменты и версии

Для локальной разработки и CI используйте одни источники версий.

| Инструменты | Источник |
| --- | --- |
| Go, pgx, sqlc, Goose, oapi-codegen | [go.mod](../../apps/api/go.mod), [go.sum](../../apps/api/go.sum) |
| Node.js, pnpm | [.nvmrc](../../.nvmrc), [package.json](../../package.json) |
| React, TypeScript, Vite, React Router, TanStack Query, Vitest, Testing Library, Playwright | [apps/web/package.json](../../apps/web/package.json), [lockfile](../../pnpm-lock.yaml) |
| Biome, Redocly CLI, Swagger UI | [package.json](../../package.json), lockfile |
| openapi-typescript, openapi-fetch | [packages/api-client/package.json](../../packages/api-client/package.json), lockfile |
| PostgreSQL | [локальный Compose](../../deploy/compose/compose.yaml), тестовые конфигурации в [scripts/](../../scripts/), Production-набор образов в [deploy/production/](../../deploy/production/) |
| CI | [workflow](../../.github/workflows/ci.yml) |

Проверенные ориентиры среды: Docker Engine 29.10.1, Compose 5.8.1, Git 2.53.0, Make 4.4.1; фактические версии проверяйте перед запуском. Steiger 0.10.0 был в первоначальном плане, но не входит в текущие зависимости и проверки CI. Redocly проверяет OpenAPI 3.1.1. CI и локальный Playwright используют одинаково закреплённые браузеры.

## Порядок обновления

1. Проверить release notes, требования среды и peer-зависимости, поддерживаемые версии Go и Node.
2. Обновить единый источник версии, lockfile или go.sum; при необходимости обновить CI, образы и браузеры.
3. Установить зависимости из чистого состояния, выполнить генерацию, убедиться в её воспроизводимости и запустить применимые lint, проверку типов, тесты, сборку и интеграционные проверки.
4. Обновить этот документ и дорожную карту при изменении согласованных версий; зафиксировать результаты проверок и ограничения в PR. Если совместимость не подтверждена, не отмечать соответствующую реализацию готовой.

## Проверка совместимости (30 ноября 2026)

Первоначальный план (30 ноября 2026): Go 1.27.4, pgx 5.12.0, sqlc 1.31.1, Goose 3.30.2, oapi-codegen 2.9.0, PostgreSQL 18.7-trixie, Node 26.13.1, pnpm 12.24.0; React/React DOM 19.3.1, TypeScript 5.9.3, Vite 8.4.0, React Router 8.5.3, TanStack Query 5.108.4, Biome 2.6.9, Steiger 0.10.0, Redocly 2.85.0, openapi-typescript 7.13.0, openapi-fetch 0.17.0, Swagger UI 5.36.0, Vitest 5.1.2, Testing Library 16.3.3, Playwright 1.65.1.

30 ноября 2026 года `npm view <пакет>@<версия> version engines` подтвердил наличие первоначально выбранных JS-версий; заявленные `engines.node` совместимы с Node 26.13.1. Проверка `peerDependencies` подтвердила совместимость React 19.3.1 с React Router, TanStack Query и React Testing Library, Vite 8.4.0 с Vitest 5.1.2 и TypeScript 5.9.3 с openapi-typescript. При установке необходимо также удовлетворить остальные peer-зависимости, включая React DOM и Testing Library DOM. `go mod download` успешно получил pgx 5.13.0 и oapi-codegen 2.9.0 с локальным Go 1.27.4.

Проверка 30 ноября охватывала доступность и заявленные ограничения версий. На тот момент совместная установка, генерация, сборка, тесты, запуск PostgreSQL и CI ещё не выполнялись, поскольку каркасы и конфигурации не были созданы. Последующие проверки каркасов приведены в исторических разделах ниже. [Первоначальный аудит окружения](environment-audit.md).

## Каркас backend

Историческая проверка первичной сборки: Go-модуль `apps/api` использует Go 1.27.4. Инструменты sqlc 1.31.1, Goose 3.30.2 и oapi-codegen 2.9.0 закреплены в `go.mod` и запускаются из корня командами `go -C apps/api tool sqlc version`, `go -C apps/api tool goose -version` и `go -C apps/api tool oapi-codegen -version`.

Проверено локально на Go 1.27.4: `go -C apps/api mod tidy -diff`, `go -C apps/api mod verify`, `go -C apps/api test -mod=readonly ./...` и сборка `go -C apps/api build -mod=readonly -trimpath -o /tmp/fitquest-scaffold-binary ./cmd/fitquest`. Собранный файл завершился с кодом 0. Для сборки инструментов в среде с ограниченной памятью использовались `GOMAXPROCS=1` и `GOGC=25`.

## Каркас frontend

Историческая проверка первичной сборки: Node.js 26.13.1 закреплён в `.nvmrc`, pnpm 12.24.0 — в корневом `package.json`. Из корня выполните `pnpm install --frozen-lockfile`, затем `pnpm --dir apps/web build`. Для разработки доступна команда `pnpm --dir apps/web dev`.

Установка и production-сборка проверены на чистой копии файлов с Node.js 26.13.1 и pnpm 12.24.0. Для браузерной проверки нужны системные библиотеки Chromium и работающий sandbox, как описано в [стратегии тестирования](testing.md#зависимости-браузера).
