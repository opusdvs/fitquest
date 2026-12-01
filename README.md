# FitQuest

API поддерживает регистрацию, вход, выход и профиль с часовым поясом. Веб-приложение пока показывает стартовую страницу.

## Локальный запуск

Нужны Go и Node.js версий из `apps/api/go.mod` и `.nvmrc`, pnpm из `package.json`, Make, Docker Engine и Docker Compose. Проверяйте активный Docker context и свободные порты 5432, 8080 и 5173. Подробности и ограничения базы — в [инструкции](docs/development/local-database.md).

```sh
pnpm install --frozen-lockfile
cp deploy/compose/.env.example deploy/compose/.env
# Задайте локальный пароль в deploy/compose/.env.
docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml up -d --wait
```

Примените миграции по инструкции локальной базы, указав свои учётные данные. Затем в отдельных терминалах:

```sh
export PUBLIC_ORIGIN=http://127.0.0.1:8080
export AUTH_JWT_KEY="$(head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')"
export DATABASE_URL='postgres://fitquest:LOCAL_PASSWORD@127.0.0.1:5432/fitquest?sslmode=disable'
FITQUEST_ENV=local go -C apps/api run ./cmd/fitquest
pnpm --dir apps/web dev
```

API доступен на `127.0.0.1:8080`. Проверьте `/livez` и `/readyz`. Swagger UI доступен по адресу `http://127.0.0.1:8080/docs`. Адрес frontend выводит Vite. Для остановки завершите процессы и выполните `docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml down`. Том базы сохраняется.

## Развёртывание на сервере

Порядок запуска и обновления стека HTTPS описан в [инструкции развёртывания](docs/operations/deployment.md).

## Проверки

`make check` запускает lint, проверку типов, тесты, сборку, валидацию OpenAPI и проверку воспроизводимости генерации sqlc и API. `make test-contract` проверяет ответы аккаунтов по OpenAPI на изолированной PostgreSQL, которую запускает Docker Compose. После изменения OpenAPI выполните `pnpm generate:api`. Подробности описаны в [инструкции по генерации API](docs/development/api-generation.md).
