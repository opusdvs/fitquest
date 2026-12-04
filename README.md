# FitQuest

FitQuest — адаптивный веб-дневник тренировок. Первый выпуск MVP v0.1.0 опубликован; для разработки и тестирования используется отдельный HTTPS-стенд.

## Локальный запуск со Swagger

Выполняйте команды из корня репозитория на машине, где работает API. Нужны Go версии из `apps/api/go.mod`, Docker Engine, Docker Compose и `curl`. Для запуска frontend также нужны Node.js и pnpm версий из `.nvmrc` и `package.json`.

### PostgreSQL и миграции

Проверьте `docker context show` и доступность порта `5432` для локальной PostgreSQL. При первом запуске создайте файл окружения.

```sh
if [ ! -f deploy/compose/.env ]; then
  (umask 077; cp deploy/compose/.env.example deploy/compose/.env)
fi
```

Перед первой инициализацией тома задайте локальный пароль в `deploy/compose/.env`. Для существующей базы используйте её текущие учётные данные. Запустите PostgreSQL и подставьте пароль в строку подключения. Если пароль содержит специальные символы, закодируйте их для URL. Если задан другой `POSTGRES_PORT`, используйте его в строке подключения.

```sh
docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml up -d --wait

export DATABASE_URL='postgres://fitquest:LOCAL_PASSWORD@127.0.0.1:5432/fitquest?sslmode=disable'
go -C apps/api tool goose -dir db/migrations postgres "$DATABASE_URL" up
```

[Подробности о локальной базе и миграциях](docs/development/local-database.md)

### Go API и Swagger UI

В том же терминале запустите API в режиме `local`. Если порт `8080` уже занят экземпляром FitQuest, можно использовать этот экземпляр или остановить его перед повторным запуском.

```sh
export AUTH_JWT_KEY="$(head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')"
FITQUEST_ENV=local \
HTTP_ADDR=127.0.0.1:8080 \
PUBLIC_ORIGIN=http://127.0.0.1:8080 \
go -C apps/api run ./cmd/fitquest
```

В другом терминале проверьте готовность API и доступность Swagger UI.

```sh
curl -fsS http://127.0.0.1:8080/readyz
curl -fsS -o /dev/null http://127.0.0.1:8080/docs/
```

Откройте [Swagger UI на порту 8080](http://127.0.0.1:8080/docs/). Для просмотра контракта достаточно работающего API. Для запросов через **Try it out**, которые обращаются к данным, нужна запущенная PostgreSQL с применёнными миграциями.

### Frontend

Для работы с веб-клиентом откройте отдельный терминал на машине разработки:

```sh
pnpm install --frozen-lockfile
pnpm --dir apps/web dev --host 127.0.0.1 --port 5173 --strictPort
```

Vite обслуживает веб-клиент по адресу [http://127.0.0.1:5173/](http://127.0.0.1:5173/). Swagger остаётся на порту `8080`.

### Доступ через SSH

Если API запущен на удалённом сервере, откройте туннель **на своём компьютере**. Подставьте имя пользователя и адрес, которые используете для подключения к серверу.

```sh
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8080:127.0.0.1:8080 \
  user@server
```

Оставьте SSH-сессию открытой и перейдите на [http://127.0.0.1:8080/docs/](http://127.0.0.1:8080/docs/) на своём компьютере. Чтобы открыть и frontend, добавьте к той же команде `-L 127.0.0.1:5173:127.0.0.1:5173` перед `user@server`.

Если SSH пишет `connect failed: Connection refused`, выполните на сервере `curl -fsS http://127.0.0.1:8080/docs/ -o /dev/null` и убедитесь, что Go API запущен. Для изменяющих запросов в Swagger адрес в браузере должен совпадать с `PUBLIC_ORIGIN`, включая схему, имя хоста и порт.

### Остановка

Завершите Go API и Vite клавишами Ctrl+C в их терминалах, затем остановите PostgreSQL.

```sh
docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml down
```

Том локальной базы сохраняется.

## Развёртывание на Development-сервере

`develop.buildbyte.ru` — текущий Development-стенд. Production развёрнут на отдельном сервере с независимыми данными и секретами с использованием готовых Docker-образов из GHCR по digest. Production-приёмка завершена. См. [системные требования и схему окружений](docs/operations/server-requirements.md) и [результаты приёмки](docs/operations/production-deployment.md#результаты-production-приёмки-813).

Конфигурация `deploy/server/compose.yaml` запускает весь стек FitQuest в Docker: PostgreSQL, миграции Goose, Go API и Caddy со сборкой frontend. Приложение и API доступны по одному HTTPS-origin.

### Подготовка окружения

Выполняйте команды из корня репозитория. Проверьте Docker Context, настройте DNS домена на сервер и убедитесь, что порты 80 и 443 свободны.

Если файл окружения ещё не создан:

```sh
if [ ! -f deploy/server/.env ]; then
  (umask 077; cp deploy/server/.env.example deploy/server/.env)
fi
```

Настройте `deploy/server/.env`:

| Переменная | Назначение |
| --- | --- |
| `FITQUEST_DOMAIN` | Домен приложения без схемы и порта. |
| `FITQUEST_REVISION` | Тег образов, полный SHA проверенного коммита. |
| `POSTGRES_PASSWORD` | Пароль PostgreSQL. |
| `AUTH_JWT_KEY` | Ключ подписи JWT в формате Base64URL без дополнения. |

Для существующего окружения сохраняйте текущие секреты. Для нового окружения пароль и ключ создаются по [инструкции развёртывания](docs/operations/deployment.md#подготовка).

### Запуск

```sh
docker context show
docker compose --env-file deploy/server/.env -f deploy/server/compose.yaml config -q
docker compose --env-file deploy/server/.env -f deploy/server/compose.yaml up -d --build --wait --wait-timeout 180
```

Миграции применяются автоматически перед запуском API.

### Проверка состояния

```sh
docker compose --env-file deploy/server/.env -f deploy/server/compose.yaml ps -a
```

Ожидаемое состояние: `postgres` и `api` — Healthy, `migrate` — Exited (0), `caddy` — Running. Откройте в браузере `https://<FITQUEST_DOMAIN>/`.

### Обновление

Для обновления серверного стека следуйте [порядку обновления](docs/operations/deployment.md#обновление): подготовьте проверенный коммит, обновите `FITQUEST_REVISION`, соберите образы, сохраните резервную копию базы и пересоздайте контейнеры.

### Просмотр логов

```sh
docker compose --env-file deploy/server/.env -f deploy/server/compose.yaml logs -f
```

### Остановка

```sh
docker compose --env-file deploy/server/.env -f deploy/server/compose.yaml down
```

Именованные тома PostgreSQL и Caddy сохраняются. Не используйте `down --volumes` для обычной остановки.

**Важно:** серверная конфигурация публикует порты 80 и 443 и требует настроенного домена для HTTPS. Для локальной разработки используйте конфигурацию из раздела выше.

Подробнее: [инструкция развёртывания](docs/operations/deployment.md).

## Production

Отдельный стек `deploy/production/compose.yaml` использует четыре готовых образа по digest без сборки. См. [ручную выкладку и откат](docs/operations/production-deployment.md) и [результаты Production-приёмки](docs/operations/production-deployment.md#результаты-production-приёмки-813).

## Проверки

`make check` запускает lint, проверку типов, тесты, сборку, валидацию OpenAPI и проверку воспроизводимости генерации sqlc и API. `make test-contract` проверяет примеры OpenAPI, воспроизводимость генерации и HTTP-контракт всех 15 операций, включая успешные ответы и документированные ошибки. Для проверки контракта Docker Compose запускает изолированную PostgreSQL.

Браузерные проверки можно запустить по отдельности:

- `make test-e2e-accounts`: сценарии аккаунтов;
- `make test-e2e-exercises`: каталог;
- `make test-e2e-workouts`: тренировки и история;
- `make test-e2e-calendar`: календарь;
- `make test-e2e-journey`: полный сценарий MVP на двух размерах экрана;
- `make test-e2e-coordination`: миграция маркера сессии и ошибки хранилища.

`make test-e2e` последовательно запускает все наборы на отдельных изолированных стеках. См. [требования и команды проверок](docs/development/testing.md). После изменения OpenAPI выполните `pnpm generate:api`; подробности приведены в [инструкции по генерации API](docs/development/api-generation.md).
