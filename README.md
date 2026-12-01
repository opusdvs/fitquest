# FitQuest

Начальные каркасы API и веб-приложения; функциональность дневника ещё не реализована.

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
export DATABASE_URL='postgres://fitquest:LOCAL_PASSWORD@127.0.0.1:5432/fitquest?sslmode=disable'
go -C apps/api run ./cmd/fitquest
pnpm --dir apps/web dev
```

API доступен на `127.0.0.1:8080`; проверьте `/livez` и `/readyz`. Адрес frontend выводит Vite. Для остановки завершите процессы и выполните `docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml down`: том базы сохраняется.

## Проверки

`make check` запускает lint, проверку типов, тесты, сборку, валидацию OpenAPI и проверку генерации sqlc. Отдельные цели перечислены в Makefile. Генерация API и её проверка ещё не реализованы.
