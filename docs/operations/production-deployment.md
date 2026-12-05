# Production: ручная выкладка FitQuest

Production-конфигурация находится в `deploy/production/`, проект
`fitquest-prod`. Это отдельный стек, не обновление Development
(`fitquest-public-stage`). Целевой сервер `prod-fitquest` и домен `prod.fitquest.buildbyte.ru` согласованы;
[аудит 8.7](production-server-audit.md) подтвердил минимальный профиль.
[Подготовка сервера 8.8](production-server-setup.md) и [первая выкладка 8.12](#результаты-первой-выкладки-812) выполнены. Мониторинг и нагрузочная проверка перенесены в FQ-505 и FQ-507 (v0.2.0). Автоматизация резервирования перенесена в [FQ-504 (v0.2.0)](../roadmap/v0.2.0.md#fq-504-резервное-копирование-production); до неё действует ручной регламент.
Использовать проверенный checkout в `~/fitquest-production/checkout`,
манифест в `~/fitquest-production/state` и sudo для Docker-команд.
Не перегенерировать существующие секреты; HTTPS открыт по запросу владельца,
HTTP публичен для ACME HTTP-01/redirect.
См. [системные требования](server-requirements.md).

## Подготовка

На согласованном Linux/amd64 сервере проверьте Docker Context, Docker Engine,
Compose, наличие `curl`, `jq`, `openssl`, свободные ресурсы, маршруты и сети, DNS, доступность TCP 80/443
для Caddy и исходящий HTTPS. API и PostgreSQL не публикуют порты.
Не используйте Development-домен, тома, архивы или секреты.
На Production не нужны Go, Node.js и сборка образов.

Из корня проверенного checkout эксплуатационной конфигурации:

```bash
(
set -euo pipefail
set +x
umask 077
if [[ ! -e deploy/production/.env ]]; then
  install -m 600 deploy/production/.env.example deploy/production/.env
fi
chmod 600 deploy/production/.env
# Генерация только для нового файла с пустыми секретами:
if grep -qx 'POSTGRES_PASSWORD=' deploy/production/.env &&
   grep -qx 'AUTH_JWT_KEY=' deploy/production/.env; then
  db_password=$(openssl rand -hex 32)
  jwt_key=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')
  [[ "$db_password" =~ ^[0-9a-f]{64}$ ]]
  [[ "$jwt_key" =~ ^[A-Za-z0-9_-]{43}$ ]]
  tmp=$(mktemp deploy/production/.env.XXXXXXXX)
  trap 'rm -f -- "$tmp"' EXIT
  {
    while IFS= read -r line; do
      case "$line" in
        POSTGRES_PASSWORD=) printf 'POSTGRES_PASSWORD=%s\n' "$db_password" ;;
        AUTH_JWT_KEY=) printf 'AUTH_JWT_KEY=%s\n' "$jwt_key" ;;
        *) printf '%s\n' "$line" ;;
      esac
    done < deploy/production/.env
  } > "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" deploy/production/.env
fi
)
```

На новом окружении задайте в закрытом файле домен без схемы и порта.
Не выводите созданные секреты в журналы реализации и не включайте xtrace. Проверьте, что edge-подсеть не
пересекается с маршрутами и сетями Docker, статический адрес Caddy входит
в неё, но не в динамический диапазон. API доверяет proxy только с этого
адреса. На существующем окружении сохраняйте секреты и сетевые настройки:
изменение пароля в файле не меняет пароль уже созданной БД.

Набор образов отделён от секретов: `release-v0.1.0.env` закрепляет три
GHCR-образа из [манифеста выпуска](release.md#итоговая-приёмка-85)
и PostgreSQL 18.7-trixie по registry digest. Не используйте теги,
локальные image ID или сборку вместо registry digest. Не изменяйте
опубликованный манифест или тег. Сохраняйте отдельный файл каждого
нового набора, совместимую Compose-конфигурацию и манифест.

## Первый запуск

В одном операторском сеансе задайте абсолютные пути; используйте ту же
функцию для всех действий ниже. Не передавайте параметры через
экспортированные переменные, которые могут переопределить файлы
окружения. Очистите перечисленные переменные в операторском сеансе перед проверкой
и запуском; при появлении новых переменных обновите список.

```bash
set -euo pipefail
root=$(pwd -P)
settings="$root/deploy/production/.env"
release="$root/deploy/production/release-v0.1.0.env"
config="$root/deploy/production/compose.yaml"
unset FITQUEST_DOMAIN POSTGRES_PASSWORD AUTH_JWT_KEY \
  FITQUEST_EDGE_SUBNET FITQUEST_EDGE_DYNAMIC_RANGE FITQUEST_CADDY_IP LOG_LEVEL \
  FITQUEST_API_IMAGE FITQUEST_MIGRATE_IMAGE FITQUEST_CADDY_IMAGE FITQUEST_POSTGRES_IMAGE \
  FITQUEST_RELEASE_TAG FITQUEST_REVISION COMPOSE_PROJECT_NAME COMPOSE_PROFILES
compose() {
  sudo docker compose -p fitquest-prod --env-file "$settings" \
    --env-file "$release" -f "$config" "$@"
}
sudo docker context show
compose config -q
compose config --images
```

Скачайте опубликованный JSON-манифест в закрытый каталог вне Git,
например через `curl -fL` с адреса release asset, указанного в отчёте 8.5.
Задайте его абсолютный путь в `manifest` и выполните:

```sh
sudo ./scripts/check-production-release.sh --config-only "$settings" "$release" "$manifest" "$config"
compose pull
sudo ./scripts/check-production-release.sh "$settings" "$release" "$manifest" "$config"
```

Перед запуском сверяйте итоговые ссылки по сервисам с манифестом
выпуска и закреплённым PostgreSQL, а загруженные образы — по OCI
version, revision, source, платформе и registry digest (см.
[проверку образов GHCR](release.md#публикация-образов-в-ghcr-85)).
Не выводите полный `compose config` или полный inspect: они содержат
секреты. При любой ошибке проверок прекратите выкладку.

```sh
compose up -d --no-build --pull never --wait --wait-timeout 180
compose ps -a
compose logs migrate
compose run --rm --no-deps --pull never migrate -dir /migrations status
```

PostgreSQL и API должны быть Healthy, Goose — Exited (0), Caddy —
Running. Проверьте реальные ссылки контейнеров командой
`sudo docker inspect --format '{{.Config.Image}}' "$(compose ps -aq api)"`
(повторите для всех сервисов). Сверьте состояние схемы с выбранным
выпуском; для v0.1.0 ожидается версия Goose 4.

С внешней машины с системным доверием TLS:

```sh
domain=fitquest.example.com # замените согласованным доменом
curl -fsSI "http://$domain/"
curl -fsS "https://$domain/" >/dev/null
curl -fsS "https://$domain/livez"
curl -fsS "https://$domain/readyz"
```

Проверьте перенаправление HTTP на HTTPS того же домена, сертификат,
загрузку frontend и JS, готовность API, регистрацию, вход и профиль
отдельного синтетического пользователя. Не отключайте проверку
сертификата. При ошибке остановите Caddy и API и диагностируйте
причину. Публичный доступ и его сроки согласуются с владельцем.

## Обновление

Процедуру выполняет один оператор в согласованное окно обслуживания.
До остановки трафика:

1. Сверьте фактически запущенные четыре digest и Git SHA с предыдущим
   манифестом. Сохраните копии прежних Compose, набора образов и
   манифеста в закрытом каталоге вне checkout. Убедитесь, что предыдущие
   образы доступны локально и не будут удалены.
2. Подготовьте новую конфигурацию и файл образов, проверьте их по
   манифесту, выполните `config -q`, проверку `--config-only`, `pull` и полную
   проверку `check-production-release.sh` для нового набора. Любая
   ошибка до окна означает остановку процедуры, существующий стек
   продолжает работать. Не изменяйте пароль, JWT, имя проекта и тома.
   Обновление PostgreSQL требует отдельной проверки совместимости и
   процедуры; особенно не переключайте major-версию на томе наугад.
3. Верните переменные `config`, `release` и `manifest` к действующему выпуску.

В окно обслуживания:

```sh
compose stop caddy
compose stop api
```

Создайте предрелизную копию согласно
[регламенту резервирования](data-maintenance.md#резервное-копирование) и
[журналу операций аккаунтов](data-maintenance.md#операции-с-аккаунтами)
для `fitquest-prod`. Вместо определения SHA из тега сохраняйте OCI
revision фактического образа API и четыре фактических ссылки образов:
digest не является Git SHA.

```bash
umask 077
backup_root="$HOME/fitquest-backups/fitquest-prod"
mkdir -p "$backup_root"
chmod 700 "$HOME/fitquest-backups" "$backup_root"
backup_dir=$(mktemp -d "$backup_root/$(date -u +%Y%m%dT%H%M%SZ).XXXXXXXX")
compose exec -T postgres pg_dump -U fitquest -d fitquest -Fc > "$backup_dir/fitquest.dump"
compose exec -T postgres pg_restore -l < "$backup_dir/fitquest.dump" >/dev/null
(cd "$backup_dir" && sha256sum fitquest.dump > SHA256SUMS && sha256sum -c SHA256SUMS)
for service in postgres migrate api caddy; do
  container=$(compose ps -aq "$service")
  ref=$(sudo docker inspect --format '{{.Config.Image}}' "$container")
  printf '%s %s\n' "$service" "$ref" >> "$backup_dir/images"
done
api_image=$(sudo docker inspect --format '{{.Image}}' "$(compose ps -aq api)")
sudo docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' \
  "$api_image" > "$backup_dir/revision"
cp "$config" "$backup_dir/compose.yaml"
cp "$release" "$backup_dir/release.env"
cp "$manifest" "$backup_dir/manifest.json"
```

Сверьте SHA и ссылки с действующим выпуском, запомните путь копии.
Не продолжайте при ошибке копирования или проверки.

Для релиза с FQ-203 прежде выполните согласованный [порядок однократной замены каталога](data-maintenance.md#однократная-замена-каталога-fq-203); обычная миграция откажется удалять пользовательские данные без отдельного разрешения.

Установите `config`, `release` и `manifest` на проверенный новый набор. Принудите
повторное применение прямых миграций, удалив только остановленный
одноразовый контейнер Goose (не том):

```sh
compose rm -f migrate
compose up -d --no-build --pull never --wait --wait-timeout 180 api
compose ps -a
compose run --rm --no-deps --pull never migrate -dir /migrations status
compose exec -T api curl -fsS http://127.0.0.1:8080/readyz
```

Сверьте Exited (0) Goose, версию схемы, digest, готовность и контрольные
данные. Лишь после успешной проверки запустите Caddy:
```sh
compose up -d --no-deps --no-build --pull never --wait --wait-timeout 180 caddy
```
Повторите проверки HTTPS и функциональности. При сбое остановите
Caddy и API; не открывайте трафик до диагностики.

## Откат

При сбое после начала обновления остановите Caddy и API, сохранив
PostgreSQL и тома. Зафиксируйте состояние Goose и ошибки без секретов.
Сравните фактическую схему с проверенной предыдущей версией. При
совместимости верните `config` и `release`, а также `manifest` на сохранённые файлы,
с теми же настройками окружения и именем проекта; проверьте все четыре
закреплённых образа через `check-production-release.sh`. Повторите этап запуска API с повторным Goose и
проверками, затем Caddy, как при обновлении. Не выполняйте сборку,
откат миграций или замену PostgreSQL произвольной версией.

При несовместимости схемы держите входящий трафик закрытым.
Согласуйте восстановление предрелизного архива на новом изолированном
экземпляре по [регламенту восстановления](data-maintenance.md#восстановление-бд),
включая журнал операций аккаунтов и отзыв восстановленных сессий.
Возможна потеря изменений после копии — требуется явное согласие владельца.
Исходный том сохраняется. При первой неудачной выкладке, когда предыдущего
выпуска нет, держите сервис закрытым до устранения причины.

Для остановки без удаления данных: `compose down`. Никогда не
используйте `down --volumes` для штатной выкладки или отката.

## Изолированная приёмка 8.6

Проверка выполняется только на синтетических данных и изолированном
Compose-проекте с отдельной свободной подсетью и без опубликованных
портов. HTTPS проверяется явным доверием тестовому CA Caddy.
Это не ACME-проверка Production.

Поскольку опубликован только v0.1.0, проверяется репетиция неудачной
выкладки и возврата к сохранённому набору digest без сборки с
сохранением данных. Межверсионная совместимость будет проверена при
следующем релизе.

Из корня репозитория:

```sh
./scripts/check-production-compose.sh
./scripts/test-production-compose.sh
```

Первый скрипт проверяет конфигурацию и отказы preflight без запуска
контейнеров; он включён в CI `checks`. Второй требует локального
Linux/amd64 Docker Engine, Compose с поддержкой `!reset`, Buildx для
чтения registry manifest, `curl`, `jq`, `openssl`, `python3`,
`ip`, `sha256sum` и доступа к публичным реестрам. Он загружает
проверенные образы, создаёт уникальный тестовый проект, выполняет
проверки и останавливает его без удаления томов. Приватный каталог
артефактов и синтетические тома сохраняются; сценарий указывает их
расположение. При повторном прогоне создаётся новый проект.

## Исторические результаты v0.1.0

Отчёты относятся к проверенным версиям и условиям конкретных прогонов.

### Результаты первой выкладки 8.12

4 декабря 2026 года на `prod-fitquest` вручную запущен проект
`fitquest-prod` без сборки. Перед запуском проверены конфигурация,
манифест и наличие четырёх образов по registry digest. Три образа
приложения имеют версию `0.1.0` и revision
`1961ebff4ee5271c4282f082c349e431a212ae25`; манифест находится в
`~/fitquest-production/state/fitquest-v0.1.0-images.json` и опубликован
как [артефакт выпуска](https://github.com/opusdvs/fitquest/releases/download/v0.1.0/fitquest-v0.1.0-images.json).

| Проверка | Результат |
| --- | --- |
| Запуск и миграции | PostgreSQL и API Healthy, Caddy запущен, Goose Exited (0); применены миграции 1–4, версия схемы 4. |
| Доступность | HTTP перенаправляет на HTTPS; TLS проверен системным хранилищем доверия; frontend, JS, CSS, `/livez` и `/readyz` отвечают успешно. |
| Учётная запись | Регистрация 201, вход 200 с Secure cookie, профиль 200 и UUID совпадает. Синтетический аккаунт заблокирован и удалён; отсутствие аккаунта, credentials, сессий, упражнений и тренировок проверено в БД. |
| Учёт операций | Intent и completed записаны в закрытый журнал `~/fitquest-account-operations/fitquest-prod/operations.jsonl`; инвентарь теста хранится там же отдельно. |

При первой выкладке HTTPS был ограничен операторским контуром. 4 декабря
2026 года по запросу владельца открыт публичный IPv4-доступ к TCP 80 и 443
до завершения 8.13. UFW и постоянный Docker firewall обновлены; IPv6,
SSH и прочие порты остались ограничены. Результаты последующей проверки
приведены в [отчёте 8.13](#результаты-production-приёмки-813).
После изменения правил HTTPS и readiness проверены из Development;
независимая внешняя проверка доступности и закрытых портов не выполнена.

### Результаты Production-приёмки 8.13

4 декабря 2026 года выполнены проверки на `prod.fitquest.buildbyte.ru`.
Владелец подтвердил готовность Production и выполнение пункта 8.13.

| Проверка | Результат |
| --- | --- |
| Сервисы и выпуск | PostgreSQL и API Healthy, Caddy запущен, Goose Exited (0), версия схемы 4. Четыре ссылки образов совпадают с конфигурацией, образы доступны локально и прошли проверку манифеста. OCI revision API: `1961ebff4ee5271c4282f082c349e431a212ae25`. HTTPS и `/readyz` доступны с проверкой TLS. |
| Основной сценарий | `journey.spec.ts`: 2/2 сценария пройдены в Chromium на 1440×900 и 390×844; снимки и проверка горизонтального переполнения также выполнены на 1280×800 и 768×1024. Проверены профиль, личное упражнение, тренировки, история, календарь, выход и изоляция. |
| Очистка | Четыре синтетических аккаунта сверены по инвентарю, заблокированы и удалены. Отсутствие аккаунтов, credentials, сессий, личных упражнений и тренировок проверено в БД. Для восьми операций записаны intent и completed в защищённый журнал; инвентарь хранится рядом отдельно. |
| Логи | `GET /readyz` вернул 200; `request_id` ответа найден в одной записи API с маршрутом, статусом и длительностью. |
| Резервная копия | Архив создан после очистки в `~/fitquest-backups/fitquest-prod/20261204T064759Z.5tNZQJWV`; `pg_restore -l` и SHA-256 успешны. Записаны четыре ссылки образов и revision, сохранены Compose, файл релиза и манифест. Каталог 0700, архив 0600. |
| Откат | Текущие конфигурация, манифест и четыре образа доступны; инструкция отката проверена. Предыдущего production-релиза нет, поэтому межверсионный откат не проверен. Переключение и восстановление не выполнялись. |

Артефакты браузера находятся в закрытом временном каталоге оператора
`/tmp/fitquest-acceptance-813.dGdkIbTx`; они не являются постоянным хранилищем.
При первой попытке резервирования SSH-сеанс завершился после создания архива
до проверки и сохранения метаданных. Каталог
`~/fitquest-backups/fitquest-prod/20261204T064732Z.wHWEwZ7i` помечен
`INCOMPLETE` и не пригоден для восстановления. Проверка оглавления и суммы
успешной копии не заменяет пробное восстановление. Внешнего хранения копий,
автоматических оповещений и подтверждённой целевой ёмкости пока нет.

### Результаты локальной приёмки (3 декабря 2026)

Docker Engine 29.10.1, Compose 5.8.1, context `default`.
Первый прогон и повторный прогон после независимого ревью успешны.
Финальный проект: `fitquest-prod-test-4d03b4923326b4d5`.

| Проверка | Результат |
| --- | --- |
| Статическая проверка | 18 некорректных конфигураций отклонены; проверка работает без доступа к Docker daemon. |
| Источник образов | 4/4 registry digest загружены, три GHCR-образа сверены с манифестом и OCI metadata; PostgreSQL 18.7. |
| Запуск | Goose завершился с кодом 0, схема 4; PostgreSQL и API Healthy; лимиты логов всех сервисов подтверждены. |
| HTTPS | HTTP → HTTPS, frontend, JS, SPA fallback, liveness и readiness доступны с проверкой локального CA; регистрация, вход и профиль синтетического пользователя успешны. |
| Предрелизная копия и сбой | Недоступный digest отклонён до остановки; `pg_dump -Fc`, читаемость архива и SHA256 проверены. Ошибка Goose блокирует API и Caddy. |
| Откат | Реальная смена ссылки PostgreSQL с OCI index на его Linux/amd64 manifest и обратно; восстановлены четыре сохранённые ссылки без сборки, схема и профиль неизменны. Проверен поэтапный запуск API и Caddy. |
| Пересоздание | `down` без удаления томов → запуск; новые ID PostgreSQL/API/Caddy, прежние профиль, схема и отпечаток CA. |
| Изоляция | Оба тестовых проекта остановлены, контейнеров и сетей не осталось, по три именованных тома сохранены. Development продолжает работать; Production не развёрнут. |
| Регрессии | `make check` успешен (73 frontend-теста, известное предупреждение OpenAPI `info-license`); `bash -n`, `git diff --check` успешны. |

Обе независимые оси AI-ревью (стандарты и требования) не выявили
P0/P1. Замечания о проверке локального Docker endpoint, поэтапном
запуске, явном пересоздании контейнеров и документации проверок
устранены; финальный прогон успешен. Артефакты финальной репетиции
хранятся вне Git в закрытом каталоге `/tmp/tmp.Co5UeAtzjn` (синтетические
данные). Проверка между разными версиями приложения пока невозможна:
опубликован только v0.1.0. [CI](https://github.com/opusdvs/fitquest/actions/runs/47164441768): обязательные `checks` и `e2e` успешны; [PR #46](https://github.com/opusdvs/fitquest/pull/46) объединён 3 декабря 2026 года (SHA `8a3bc513f03eab9a933cac968fd59c42c29c2c9b`). Критерии 8.6 выполнены.
