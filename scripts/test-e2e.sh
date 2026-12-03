#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
manual=false
if [ "${1:-}" = "--manual" ]; then
  shift
  if [ "$#" -ne 0 ]; then
    printf 'Режим --manual не принимает аргументы Playwright.\n' >&2
    exit 2
  fi
  manual=true
fi
if [ -n "${FITQUEST_E2E_ARTIFACTS_DIR:-}" ]; then
  mkdir -p "$FITQUEST_E2E_ARTIFACTS_DIR"
  run=$(mktemp -d "$FITQUEST_E2E_ARTIFACTS_DIR/run.XXXXXX")
else
  run=$(mktemp -d)
fi
project=fitquest-test-$(basename "$run" | tr '[:upper:]' '[:lower:]' | tr -cd '[:alnum:]')
api_pid=
web_pid=
export POSTGRES_DB=fitquest_test POSTGRES_USER=fitquest_test POSTGRES_PASSWORD=fitquest_test_only POSTGRES_PORT=0

compose() {
  docker compose --env-file /dev/null -p "$project" -f deploy/compose/compose.yaml "$@"
}

cleanup() {
  for pid in "$web_pid" "$api_pid"; do
    if [ -n "$pid" ]; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
  compose down --volumes >&2 || true
  if [ -f "$run/fitquest" ]; then
    rm "$run/fitquest"
  fi
  printf 'Артефакты браузерной проверки: %s\n' "$run"
}

wait_for_http() {
  pid=$1
  url=$2
  log=$3
  for attempt in $(seq 1 30); do
    if curl --silent --fail --max-time 1 --output /dev/null "$url"; then
      return
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
      break
    fi
    sleep 1
  done
  cat "$log" >&2
  printf 'Тестовый сервис не готов: %s\n' "$url" >&2
  exit 1
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
docker context show

# Получаем два разных свободных loopback-порта. Vite проверяет занятие порта при старте.
ports=$(node --input-type=module -e '
  import { createServer } from "node:net";
  import { once } from "node:events";
  const servers = [createServer(), createServer()];
  await Promise.all(servers.map(async (server) => {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
  }));
  console.log(servers.map((server) => server.address().port).join(" "));
  servers.forEach((server) => server.close());
')
api_port=${ports% *}
web_port=${ports#* }
api_origin=http://127.0.0.1:$api_port
web_origin=http://127.0.0.1:$web_port

compose up -d --wait --wait-timeout 120
address=$(compose port postgres 5432)
dsn="postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${address}/${POSTGRES_DB}?sslmode=disable"
go -C apps/api tool goose -dir db/migrations postgres "$dsn" up
go -C apps/api build -mod=readonly -o "$run/fitquest" ./cmd/fitquest
jwt_key=$(node -p 'require("node:crypto").randomBytes(32).toString("base64url")')

FITQUEST_ENV=test DATABASE_URL="$dsn" PUBLIC_ORIGIN="$web_origin" AUTH_JWT_KEY="$jwt_key" \
  HTTP_ADDR="127.0.0.1:$api_port" TRUSTED_PROXY_CIDRS='' \
  "$run/fitquest" >"$run/api.log" 2>&1 &
api_pid=$!
wait_for_http "$api_pid" "$api_origin/readyz" "$run/api.log"

(
  cd apps/web
  FITQUEST_API_TARGET="$api_origin" exec node node_modules/vite/bin/vite.js \
    --host 127.0.0.1 --port "$web_port" --strictPort
) >"$run/web.log" 2>&1 &
web_pid=$!
wait_for_http "$web_pid" "$web_origin/" "$run/web.log"

if [ "$manual" = true ]; then
  printf 'Изолированный стенд: %s\n' "$web_origin"
  printf 'SSH: ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:%s:127.0.0.1:%s <user>@<server>\n' "$web_port" "$web_port"
  printf 'Откройте URL на клиенте после подключения туннеля. Ctrl+C завершает стенд.\n'
  while kill -0 "$api_pid" 2>/dev/null && kill -0 "$web_pid" 2>/dev/null; do
    sleep 2
  done
  printf 'Тестовый сервис завершился.\n' >&2
  exit 1
fi

FITQUEST_E2E_BASE_URL="$web_origin" FITQUEST_E2E_OUTPUT="$run/playwright" PLAYWRIGHT_HTML_OUTPUT_DIR="$run/report" \
  pnpm --dir apps/web exec playwright test --config playwright.config.ts "$@"
