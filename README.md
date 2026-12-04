# FitQuest

FitQuest — адаптивный веб-дневник тренировок. Первый выпуск MVP v0.1.0 опубликован; для разработки и тестирования используется отдельный HTTPS-стенд.

## Локальный запуск со Swagger

Выполняйте команды из корня репозитория. Нужны Go, Docker Engine, Compose и curl; для frontend также Node.js и pnpm. См. [источники версий](docs/development/toolchain.md).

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

Для работы с веб-клиентом остановите API, если он запущен, и выполните команду запуска API из предыдущего раздела, заменив `PUBLIC_ORIGIN` на `http://127.0.0.1:5173`. Vite проксирует запросы `/api/v1` к API на порту 8080. Сервер принимает изменяющие запросы только с настроенного origin.

Откройте отдельный терминал на той же машине:

```sh
pnpm install --frozen-lockfile
pnpm --dir apps/web dev --host 127.0.0.1 --port 5173 --strictPort
```

Vite обслуживает веб-клиент по адресу [http://127.0.0.1:5173/](http://127.0.0.1:5173/). Swagger остаётся на порту `8080`, но изменяющие запросы из его интерфейса требуют перезапуска API с origin Swagger.

### Доступ через SSH

Если API или frontend запущен на удалённом сервере, откройте туннель **на своём компьютере**. Подставьте имя пользователя и адрес, которые используете для подключения к серверу.

```sh
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8080:127.0.0.1:8080 \
  user@server
```

Оставьте SSH-сессию открытой и перейдите на [http://127.0.0.1:8080/docs/](http://127.0.0.1:8080/docs/) на своём компьютере. Для работы с frontend в режиме origin :5173 добавьте к той же команде `-L 127.0.0.1:5173:127.0.0.1:5173` перед `user@server`.

Если SSH пишет `connect failed: Connection refused`, выполните на сервере `curl -fsS http://127.0.0.1:8080/docs/ -o /dev/null` и убедитесь, что Go API запущен. Для изменяющих запросов в Swagger адрес в браузере должен совпадать с `PUBLIC_ORIGIN`, включая схему, имя хоста и порт.

### Остановка

Завершите Go API и Vite клавишами Ctrl+C в их терминалах, затем остановите PostgreSQL.

```sh
docker compose --env-file deploy/compose/.env -f deploy/compose/compose.yaml down
```

Том локальной базы сохраняется.

## Документация

[Полный указатель](docs/README.md).

| Задача | Инструкция |
| --- | --- |
| Инструменты и зависимости | [Toolchain](docs/development/toolchain.md) |
| Миграции и операции с аккаунтами | [Локальная БД](docs/development/local-database.md) |
| Изменение API | [Генерация и Swagger](docs/development/api-generation.md), [OpenAPI](contracts/openapi/fitquest.yaml) |
| Тесты | [Команды, сценарии и изоляция](docs/development/testing.md) |
| Работа с Git | [GitHub Flow](docs/development/git-flow.md), [правила для агентов](AGENTS.md) |
| Развёртывание Development | [Инструкция](docs/operations/deployment.md), действующий проект `fitquest-public-stage` на `develop.buildbyte.ru` |
| Выкладка и откат Production | [Инструкция](docs/operations/production-deployment.md), [обслуживание данных](docs/operations/data-maintenance.md), [системные требования](docs/operations/server-requirements.md) |
| Подготовка и публикация выпуска | [Версионирование](docs/development/versioning.md), [сборка и публикация](docs/operations/release.md) |
| Состояние и планы продукта | [ROADMAP](ROADMAP.md), [BACKLOG](BACKLOG.md), [CHANGELOG](CHANGELOG.md) |

## Проверки

После `pnpm install --frozen-lockfile` выполните `make check`. Для интеграционных и контрактных тестов используйте `make test-contract`, для браузерных — `make test-e2e` (требуются Docker и Chromium с sandbox). См. [подготовку среды и отдельные команды](docs/development/testing.md).
