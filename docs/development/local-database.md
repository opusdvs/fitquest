# Локальная база данных

Для запуска нужны Docker Engine, Docker Compose и Go toolchain из [списка инструментов](toolchain.md). Проверьте `docker context show`, доступность daemon и порта 5432. Проект Compose называется `fitquest`; данные сохраняются в отдельном томе. PostgreSQL доступен только на loopback.

Скопируйте `deploy/compose/.env.example` в `deploy/compose/.env` и задайте локальный пароль. Из корня репозитория выполните:

```sh
docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml up -d --wait
```

Из каталога `apps/api` примените миграции, подставив свои параметры подключения (специальные символы в URL необходимо кодировать):

```sh
go tool goose -dir db/migrations postgres 'postgres://fitquest:LOCAL_PASSWORD@127.0.0.1:5432/fitquest?sslmode=disable' up
go tool goose -dir db/migrations postgres 'postgres://fitquest:LOCAL_PASSWORD@127.0.0.1:5432/fitquest?sslmode=disable' status
go tool sqlc generate
go test ./...
```

Если изменён `POSTGRES_PORT`, используйте его в URL. Переменные инициализации PostgreSQL действуют только при создании пустого тома: изменение файла окружения не меняет существующие учётные данные или базу. Начальная миграция проверяет механизм. Миграция `00002_accounts.sql` добавляет аккаунты, учётные данные, сессии и refresh-токены. Откат этой миграции удаляет перечисленные таблицы вместе с данными. Для восстановления данных нужен резервный снимок.

Для остановки без удаления данных:

```sh
docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml down
```

## Сервер API

Укажите адрес базы, публичный origin и ключ подписи JWT. Запускайте команды из корня репозитория.

```sh
export DATABASE_URL='postgres://fitquest:LOCAL_PASSWORD@127.0.0.1:5432/fitquest?sslmode=disable'
export PUBLIC_ORIGIN=http://127.0.0.1:8080
export AUTH_JWT_KEY="$(head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')"
FITQUEST_ENV=local go -C apps/api run ./cmd/fitquest
```

Сервер слушает `127.0.0.1:8080`. `GET /livez` проверяет процесс, `GET /readyz` — доступность PostgreSQL с таймаутом в одну секунду. Логи в формате JSON выводятся в stdout; `LOG_LEVEL` задаёт уровень (по умолчанию `INFO`). Сервер генерирует `X-Request-ID` для каждого запроса. Для проверок без Docker выполните `go -C apps/api test ./...`.

`PUBLIC_ORIGIN` включает схему, имя хоста и, при необходимости, порт. Используйте тот же адрес в браузере и заголовке `Origin` изменяющих запросов, например при проверке через Swagger UI. HTTP на loopback разрешён в режимах `local` и `test`. Для остальных окружений укажите HTTPS origin. Сохраните локальный ключ подписи между запусками, если текущие JWT должны оставаться действительными. В deployment передавайте `AUTH_JWT_KEY` из секрета окружения.

`TRUSTED_PROXY_CIDRS` при необходимости содержит список CIDR через запятую. Укажите адреса прокси, которые заменяют входящий `X-Forwarded-For` одним реальным IP клиента. Без настройки лимиты используют IP подключения. Лимиты ведутся в памяти процесса API.

## Операции с аккаунтами

Оператор использует тот же бинарник и `DATABASE_URL`. Для команд достаточно подключения к базе. В качестве `ACCOUNT_ID` используйте UUID профиля.

```sh
go -C apps/api run ./cmd/fitquest account disable "$ACCOUNT_ID"
go -C apps/api run ./cmd/fitquest account enable "$ACCOUNT_ID"
go -C apps/api run ./cmd/fitquest account delete "$ACCOUNT_ID"
```

`disable` блокирует аккаунт и отзывает все его сессии в одной транзакции. После `enable` пользователю потребуется войти заново. `delete` разрешён для заблокированного аккаунта и удаляет профиль, учётные данные, сессии и связанные refresh-токены. Порядок удаления данных будущих модулей описан в архитектуре. [Жизненный цикл аккаунта](../architecture/system.md#жизненный-цикл-аккаунта)
