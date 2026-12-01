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

Если изменён `POSTGRES_PORT`, используйте его в URL. Переменные инициализации PostgreSQL действуют только при создании пустого тома: изменение файла окружения не меняет существующие учётные данные или базу. Начальная миграция проверяет механизм и не создаёт таблиц предметной области. Откат миграций с данными требует отдельной оценки; не изменяйте уже применённые миграции.

Для остановки без удаления данных:

```sh
docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml down
```
