#!/usr/bin/env bash
# Integration rehearsal against published digests. Never operates on Development or Production.
set -euo pipefail
umask 077
die() { printf '%s\n' "$*" >&2; exit 1; }
[[ $# -le 1 ]] || die "Usage: $0 [downloaded-v0.1.0-manifest.json]"
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
for tool in docker jq curl openssl python3 ip sha256sum; do
  command -v "$tool" >/dev/null || die "Missing required tool: $tool"
done
unset FITQUEST_DOMAIN POSTGRES_PASSWORD AUTH_JWT_KEY FITQUEST_EDGE_SUBNET \
  FITQUEST_EDGE_DYNAMIC_RANGE FITQUEST_CADDY_IP LOG_LEVEL FITQUEST_RELEASE_TAG FITQUEST_REVISION \
  FITQUEST_API_IMAGE FITQUEST_MIGRATE_IMAGE FITQUEST_CADDY_IMAGE FITQUEST_POSTGRES_IMAGE \
  COMPOSE_PROJECT_NAME COMPOSE_PROFILES

[[ -z ${DOCKER_HOST:-} && -z ${DOCKER_CONTEXT:-} ]] || die "Unset DOCKER_HOST and DOCKER_CONTEXT before the local rehearsal"
context=$(docker context show)
printf 'Docker context: %s\n' "$context"
endpoint=$(docker context inspect "$context" --format '{{.Endpoints.docker.Host}}')
[[ $endpoint == unix:///* ]] || die "Rehearsal needs a local Unix Docker endpoint"
docker compose version
docker buildx version
[[ $(docker info --format '{{.OSType}}/{{.Architecture}}') == linux/x86_64 ]] || die "Expected Linux x86_64 Docker engine"
work=$(mktemp -d)
project="fitquest-prod-test-$(openssl rand -hex 8)"
printf 'Isolated project: %s; private artifacts: %s\n' "$project" "$work"
cp deploy/production/compose.yaml "$work/compose.yaml"
cp deploy/production/release-v0.1.0.env "$work/saved-release.env"
active_release="$work/saved-release.env"
manifest="$work/manifest.json"
if [[ $# == 1 ]]; then
  cp "$1" "$manifest"
else
  curl -fsSL --max-time 30 'https://github.com/opusdvs/fitquest/releases/download/v0.1.0/fitquest-v0.1.0-images.json' > "$manifest"
fi
printf '%s  %s\n' e9c6adb4fc1a3333c3a85af77d0d52cb1396268413d00e58c05b2582768794b9 "$manifest" | sha256sum -c -

# Preserve the same static trusted proxy layout on a free subnet.
edge_settings=$(python3 - <<'PY'
import ipaddress
import json
import subprocess

def command(*args):
    return subprocess.check_output(args, text=True)

occupied = []
for route in json.loads(command("ip", "-j", "-4", "route", "show", "table", "all")):
    dst = route.get("dst")
    if dst and dst != "default":
        occupied.append(ipaddress.ip_network(dst, strict=False))
ids = command("docker", "network", "ls", "-q").split()
if ids:
    for network in json.loads(command("docker", "network", "inspect", *ids)):
        for entry in network["IPAM"]["Config"] or []:
            if entry.get("Subnet"):
                occupied.append(ipaddress.ip_network(entry["Subnet"], strict=False))
for pool in ("172.30.0.0/16", "172.29.0.0/16", "172.28.0.0/16"):
    for net in ipaddress.ip_network(pool).subnets(new_prefix=28):
        if not any(net.version == other.version and net.overlaps(other) for other in occupied):
            print(net, list(net.subnets(new_prefix=29))[1], net[2])
            raise SystemExit(0)
raise SystemExit("No free test subnet found")
PY
)
read -r subnet dynamic_range caddy_ip <<< "$edge_settings"
cat > "$work/operator.env" <<ENV
FITQUEST_DOMAIN=localhost
POSTGRES_PASSWORD=$(openssl rand -hex 32)
AUTH_JWT_KEY=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')
FITQUEST_EDGE_SUBNET=$subnet
FITQUEST_EDGE_DYNAMIC_RANGE=$dynamic_range
FITQUEST_CADDY_IP=$caddy_ip
LOG_LEVEL=INFO
ENV
cat > "$work/isolated.yaml" <<'YAML'
services:
  caddy:
    ports: !reset []
YAML
extra=()
compose() {
  docker compose -p "$project" --env-file "$work/operator.env" --env-file "$active_release" \
    -f "$work/compose.yaml" -f "$work/isolated.yaml" "${extra[@]}" "$@"
}
preflight() {
  "$root/scripts/check-production-release.sh" "$work/operator.env" "$active_release" "$manifest" "$work/compose.yaml"
}
started=false
cleanup() {
  status=$?
  trap - EXIT
  if [[ $started == true ]]; then
    # Stop only this isolated project; retain named volumes and protected artifacts.
    active_release="$work/saved-release.env"
    extra=()
    compose down >&2 || status=1
    printf '%s\n' "Project stopped; synthetic volumes and private artifacts retained: $work" >&2
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
label="label=com.docker.compose.project=$project"
[[ -z $(docker ps -aq --filter "$label") && -z $(docker volume ls -q --filter "$label") && \
  -z $(docker network ls -q --filter "$label") ]] || die "Test project already exists"
compose config -q
compose config --format json | jq -e '
  all(.services[]; ((.ports // []) | length) == 0 and (has("build") | not)) and
  .networks.database.internal == true
' >/dev/null || die "Test stack would expose ports, build an image or expose the database"
"$root/scripts/check-production-release.sh" --config-only "$work/operator.env" "$active_release" "$manifest" "$work/compose.yaml"
compose pull --policy always
preflight

up() {
  # Repeat migrations explicitly, then open ingress only after a healthy API.
  compose rm -f migrate || return 1
  compose up -d --no-build --pull never --wait --wait-timeout 180 api || return 1
  [[ $(docker inspect --format '{{.State.Status}}:{{.State.ExitCode}}' "$(compose ps -aq migrate)") == exited:0 ]] || return 1
  compose exec -T api curl --fail --silent --max-time 5 http://127.0.0.1:8080/readyz >/dev/null || return 1
  compose up -d --no-deps --no-build --pull never --wait --wait-timeout 180 caddy
}
check_refs() {
  local service expected container
  for service in postgres migrate api caddy; do
    expected=$(compose config --format json | jq -er --arg service "$service" '.services[$service].image')
    container=$(compose ps -aq "$service")
    [[ $(docker inspect --format '{{.Config.Image}}' "$container") == "$expected" ]] || die "Wrong running reference for $service"
    docker inspect --format '{{json .HostConfig.LogConfig}}' "$container" |
      jq -e '.Type == "json-file" and .Config["max-file"] == "3" and .Config["max-size"] == "10m"' >/dev/null
  done
  [[ $(docker inspect --format '{{.State.Status}}:{{.State.ExitCode}}' "$(compose ps -aq migrate)") == exited:0 ]] || die "Migrations did not complete"
  [[ $(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -aq postgres)") == healthy ]] || die "PostgreSQL not healthy"
  [[ $(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -aq api)") == healthy ]] || die "API not healthy"
  [[ $(compose exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U fitquest -d fitquest -c 'SHOW server_version_num') == 180007 ]] || die "Unexpected PostgreSQL version"
  [[ $(compose exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U fitquest -d fitquest \
    -c 'SELECT version_id FROM goose_db_version WHERE is_applied ORDER BY id DESC LIMIT 1') == 4 ]] || die "Unexpected Goose schema"
}
ca=/tmp/fitquest-production-rehearsal-ca.crt
fetch_ca() {
  local attempt
  for attempt in {1..30}; do
    if compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$work/root.crt" >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
  [[ -s $work/root.crt ]] || die "Missing rehearsal CA"
  chmod 644 "$work/root.crt"
  compose cp "$work/root.crt" "api:$ca" >/dev/null
}
https() {
  local expected=$1 path=$2 status
  shift 2
  status=$(compose exec -T api curl --silent --show-error --max-time 10 --cacert "$ca" \
    --resolve "localhost:443:$caddy_ip" --output /tmp/fitquest-rehearsal-response \
    --write-out '%{http_code}' "$@" "https://localhost$path") || return 1
  [[ $status == "$expected" ]] || { printf 'Unexpected HTTP status %s for %s\n' "$status" "$path" >&2; return 1; }
  compose exec -T api cat /tmp/fitquest-rehearsal-response
}
check_https() {
  local html asset attempt
  fetch_ca
  for attempt in {1..30}; do
    if https 200 /livez >/dev/null 2>&1; then break; fi
    sleep 1
  done
  https 200 /livez >/dev/null
  https 200 /readyz >/dev/null
  html=$(https 200 /)
  [[ $html == *'<html'* ]] || die "Frontend HTML missing"
  asset=$(grep -oE '/assets/[A-Za-z0-9._/-]+\.js' <<< "$html" | sed -n '1p')
  [[ -n $asset ]] || die "No frontend asset"
  [[ -n $(https 200 "$asset") ]] || die "Empty frontend asset"
  [[ $(https 200 /calendar) == "$html" ]] || die "SPA fallback failed"
  compose exec -T api curl --silent --show-error --max-time 5 --resolve "localhost:80:$caddy_ip" \
    --output /dev/null --write-out '%{http_code} %{redirect_url}' http://localhost/ |
    grep -Fx '308 https://localhost/' >/dev/null
}
account_email="rehearsal@example.test"
account_password=$(openssl rand -hex 24)
credentials=$(jq -n --arg email "$account_email" --arg password "$account_password" '{email:$email,password:$password}')
account_profile() {
  local token
  token=$(https 200 /api/v1/auth/login -H 'Origin: https://localhost' -H 'Content-Type: application/json' \
    --data "$credentials" | jq -er .accessToken)
  https 200 /api/v1/profile -H "Authorization: Bearer $token" | jq -cS .
}

started=true
up
check_refs
check_https
https 201 /api/v1/auth/register -H 'Origin: https://localhost' -H 'Content-Type: application/json' \
  --data "$credentials" >/dev/null
profile=$(account_profile)
jq -e --arg email "$account_email" '.email == $email and .timeZone == "UTC"' <<< "$profile" >/dev/null
ca_hash=$(sha256sum "$work/root.crt" | awk '{print $1}')
printf '%s\n' "Initial stack: four digests, PostgreSQL 18.7, Goose 4, trusted HTTPS, synthetic profile and log limits verified"

# Candidate ref unavailable: reject before stopping or altering the running stack.
caddy_before=$(compose ps -q caddy)
sed 's#^FITQUEST_POSTGRES_IMAGE=.*#FITQUEST_POSTGRES_IMAGE=postgres@sha256:0000000000000000000000000000000000000000000000000000000000000000#' \
  "$work/saved-release.env" > "$work/unavailable-release.env"
active_release="$work/unavailable-release.env"
if compose pull --policy always postgres > "$work/unavailable.log" 2>&1; then
  die "Unexpected successful pull of unavailable digest"
fi
active_release="$work/saved-release.env"
[[ $(compose ps -q caddy) == "$caddy_before" ]] || die "Unavailable digest affected live candidate stack"
https 200 /readyz >/dev/null
printf '%s\n' "Unavailable candidate digest rejected before downtime"

# Prepare a real reference transition using an amd64 child of the exact saved
# PostgreSQL OCI index. This is not a second application release.
child=sha256:32f5fdbf4d27ebe0d4552313126a593400f40b21bff207e43617b2305838bce3
index=$(compose config --format json | jq -er .services.postgres.image)
docker buildx imagetools inspect --raw "$index" | jq -e --arg child "$child" \
  'any(.manifests[]; .digest == $child and .platform.os == "linux" and .platform.architecture == "amd64")' >/dev/null
sed "s#^FITQUEST_POSTGRES_IMAGE=.*#FITQUEST_POSTGRES_IMAGE=postgres@$child#" "$work/saved-release.env" > "$work/candidate-release.env"
active_release="$work/candidate-release.env"
compose pull --policy always postgres
preflight

# The backup is made with writes stopped, using the retained baseline.
active_release="$work/saved-release.env"
compose stop caddy api
compose exec -T postgres pg_dump -U fitquest -d fitquest -Fc > "$work/fitquest.dump"
compose exec -T postgres pg_restore -l < "$work/fitquest.dump" >/dev/null
(cd "$work" && sha256sum fitquest.dump > SHA256SUMS && sha256sum -c SHA256SUMS)
active_release="$work/candidate-release.env"
up
check_refs
check_https
[[ $(account_profile) == "$profile" ]] || die "Profile changed on candidate"
printf '%s\n' "Candidate PostgreSQL child manifest selected; saved pg_dump verified; profile unchanged"

# Simulate a failed migration after stopping ingress and the API. Do not alter
# the migration files or the database; only the one-shot command is invalid.
compose stop caddy api
cat > "$work/failure.yaml" <<'YAML'
services:
  migrate:
    command: ["-dir", "/nonexistent-rehearsal-migrations", "up"]
YAML
extra=(-f "$work/failure.yaml")
if up > "$work/migration-failure.log" 2>&1; then
  die "Expected migration failure was not detected"
fi
[[ $(docker inspect --format '{{.State.ExitCode}}' "$(compose ps -aq migrate)") != 0 ]] || die "Migration exited successfully unexpectedly"
for service in api caddy; do
  [[ -z $(compose ps -q "$service") ]] || die "Failed migration did not block $service"
done
printf '%s\n' "Migration failure blocked API and Caddy"

# Reapply saved Compose and release refs; no rebuild or automatic down migration.
extra=()
active_release="$work/saved-release.env"
preflight
up
check_refs
check_https
[[ $(account_profile) == "$profile" ]] || die "Profile lost after rollback"
[[ $(sha256sum "$work/root.crt" | awk '{print $1}') == "$ca_hash" ]] || die "Caddy CA volume lost"
printf '%s\n' "Saved four digests restored; PostgreSQL index reference, schema, synthetic profile and Caddy CA unchanged"
# Prove data and TLS storage survive replacement of containers, not just a restart.
declare -A old_ids
for service in postgres api caddy; do old_ids[$service]=$(compose ps -q "$service"); done
compose down
up
for service in postgres api caddy; do
  [[ $(compose ps -q "$service") != "${old_ids[$service]}" ]] || die "Container $service was not recreated"
done
check_refs
check_https
[[ $(account_profile) == "$profile" ]] || die "Profile lost after container recreation"
[[ $(sha256sum "$work/root.crt" | awk '{print $1}') == "$ca_hash" ]] || die "Caddy CA lost after container recreation"
printf '%s\n' "Container recreation confirmed: new PostgreSQL, API and Caddy IDs; profile, schema and trusted CA unchanged"
printf '%s\n' "Rehearsal passed: reference transition and rollback without any build; only one published application release exists."
