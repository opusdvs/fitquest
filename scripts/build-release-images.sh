#!/usr/bin/env bash
set -euo pipefail

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

[[ $# == 3 ]] || die "Usage: $0 vX.Y.Z <expected SHA> <new output directory>"
tag=$1
sha=$2
output=$3
[[ $tag =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || die "Invalid release tag"
[[ $sha =~ ^[0-9a-f]{40}$ ]] || die "Expected a full lowercase commit SHA"
[[ ! -e $output ]] || die "Output path already exists: $output"
output=$(realpath -m "$output")
version=${tag#v}

cd "$(dirname "$0")/.."
for tool in git gh jq docker openssl python3 gzip sha256sum ip; do
  command -v "$tool" >/dev/null || die "Missing required tool: $tool"
done

repo=${GH_REPO:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}
[[ $repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "Invalid GitHub repository"
release=$(gh api "repos/$repo/releases/tags/$tag")
jq -e --arg tag "$tag" '.tag_name == $tag and .draft == false and .prerelease == false' \
  <<< "$release" >/dev/null || die "No published stable release for $tag"

# Resolve the remote tag (annotated or lightweight) rather than trusting a local tag.
# Independently require the explicit, previously verified SHA.
remote_tag=$(git ls-remote origin "refs/tags/$tag" "refs/tags/$tag^{}")
tag_sha=$(awk -v ref="refs/tags/$tag" '
  $2 == ref { direct = $1 }
  $2 == ref "^{}" { peeled = $1 }
  END { print peeled ? peeled : direct }
' <<< "$remote_tag")
[[ $tag_sha == "$sha" ]] || die "Remote tag does not match expected SHA"
local_sha=$(git rev-parse "refs/tags/$tag^{commit}")
[[ $local_sha == "$sha" ]] || die "Local tag does not match expected SHA"
main_sha=$(git ls-remote origin refs/heads/main | awk '{print $1}')
[[ $main_sha =~ ^[0-9a-f]{40}$ ]] || die "Cannot resolve origin/main"
git merge-base --is-ancestor "$sha" "$main_sha" || die "Release is not in origin/main history (fetch main if needed)"

# The CI run must be for a push to main of the exact release SHA.
ci_runs=$(gh api --paginate --method GET "repos/$repo/actions/workflows/ci.yml/runs" \
  -f branch=main -f event=push -f head_sha="$sha" -f status=success -f per_page=100 \
  --jq '.workflow_runs[] | select(.conclusion == "success") | .id')
ci_run=
for candidate in $ci_runs; do
  jobs=$(gh api --paginate --slurp "repos/$repo/actions/runs/$candidate/jobs?per_page=100")
  if jq -e '
    [.[].jobs[]] |
    any(.[]; .name == "checks" and .conclusion == "success") and
    any(.[]; .name == "e2e" and .conclusion == "success")
  ' <<< "$jobs" >/dev/null; then
    ci_run=$candidate
    break
  fi
done
[[ -n $ci_run ]] || die "No successful checks and e2e CI run for the release SHA"
printf 'Release %s, source SHA %s, CI run %s\n' "$tag" "$sha" "$ci_run"

# Never build from the workflow checkout or copy ignored/untracked files.
# Each run has unique image tags to avoid overwriting development images.
run=$(mktemp -d)
suffix=$(basename "$run" | tr '[:upper:]' '[:lower:]' | tr -cd '[:alnum:]')
project="fitquest-release-$suffix"
source="$run/source"
mkdir "$source"
started=false
cleanup() {
  status=$?
  trap - EXIT
  if [[ $started == true ]]; then
    if (( status != 0 )); then
      compose ps -a >&2 || true
      compose logs --no-color --tail=60 >&2 || true
    fi
    compose down --volumes >&2 || status=1
  fi
  rm -rf -- "$run"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
git archive "$sha" | tar -xf - -C "$source"
[[ $(< "$source/VERSION") == "$version" ]] || die "VERSION at release SHA does not match tag"

docker context show
docker compose version
[[ $(docker info --format '{{.OSType}}/{{.Architecture}}') == linux/x86_64 ]] || die "Expected a Linux x86_64 Docker engine"

# Choose a free /28 to preserve the static trusted-proxy IP used in the tagged stack.
# Inspect host routes and Docker network subnets to avoid colliding with the development stack.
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
            subnet = entry.get("Subnet")
            if subnet:
                occupied.append(ipaddress.ip_network(subnet, strict=False))
for pool in ("172.30.0.0/16", "172.29.0.0/16", "172.28.0.0/16"):
    for net in ipaddress.ip_network(pool).subnets(new_prefix=28):
        if not any(net.version == other.version and net.overlaps(other) for other in occupied):
            print(net, list(net.subnets(new_prefix=29))[1], net[2])
            raise SystemExit(0)
raise SystemExit("No free release test subnet found")
PY
)
read -r FITQUEST_EDGE_SUBNET FITQUEST_EDGE_DYNAMIC_RANGE FITQUEST_CADDY_IP <<< "$edge_settings"
export FITQUEST_EDGE_SUBNET FITQUEST_EDGE_DYNAMIC_RANGE FITQUEST_CADDY_IP
export FITQUEST_DOMAIN=localhost FITQUEST_REVISION="$sha" LOG_LEVEL=INFO
export POSTGRES_PASSWORD
POSTGRES_PASSWORD=$(openssl rand -hex 24)
export AUTH_JWT_KEY
AUTH_JWT_KEY=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')

image_tag="$tag-$sha-$suffix"
export RELEASE_API_IMAGE="fitquest-release-api:$image_tag"
export RELEASE_MIGRATE_IMAGE="fitquest-release-migrate:$image_tag"
export RELEASE_CADDY_IMAGE="fitquest-release-caddy:$image_tag"
images=("$RELEASE_API_IMAGE" "$RELEASE_MIGRATE_IMAGE" "$RELEASE_CADDY_IMAGE")

for image in "${images[@]}"; do
  if docker image inspect "$image" >/dev/null 2>&1; then
    die "Release test image tag already exists: $image"
  fi
done

labels=(
  --label "org.opencontainers.image.version=$version"
  --label "org.opencontainers.image.revision=$sha"
  --label "org.opencontainers.image.source=https://github.com/$repo"
)
docker build --platform linux/amd64 "${labels[@]}" --target api \
  -f "$source/deploy/server/api.Dockerfile" -t "$RELEASE_API_IMAGE" "$source"
docker build --platform linux/amd64 "${labels[@]}" --target migrate \
  -f "$source/deploy/server/api.Dockerfile" -t "$RELEASE_MIGRATE_IMAGE" "$source"
docker build --platform linux/amd64 "${labels[@]}" \
  -f "$source/deploy/server/caddy.Dockerfile" -t "$RELEASE_CADDY_IMAGE" "$source"

for image in "${images[@]}"; do
  docker image inspect "$image" | jq -e --arg sha "$sha" --arg version "$version" \
    --arg source "https://github.com/$repo" '
      .[0] | .Os == "linux" and .Architecture == "amd64" and
      .Config.Labels["org.opencontainers.image.revision"] == $sha and
      .Config.Labels["org.opencontainers.image.version"] == $version and
      .Config.Labels["org.opencontainers.image.source"] == $source
    ' >/dev/null || die "Image metadata mismatch: $image"
done

# Test the unchanged deployment configuration with only ephemeral image refs and no
# published ports. The override is workflow tooling, not part of the build context.
override="$run/smoke.yaml"
cat > "$override" <<'YAML'
services:
  api:
    image: ${RELEASE_API_IMAGE:?}
    pull_policy: never
  migrate:
    image: ${RELEASE_MIGRATE_IMAGE:?}
    pull_policy: never
  caddy:
    image: ${RELEASE_CADDY_IMAGE:?}
    pull_policy: never
    ports: !reset []
YAML

compose() {
  docker compose --env-file /dev/null -p "$project" \
    -f "$source/deploy/server/compose.yaml" -f "$override" "$@"
}

compose config -q
if ! compose config --format json | jq -e '
  all(.services[]; (.ports // [] | length) == 0) and
  .networks.database.internal == true
' >/dev/null; then
  die "Release smoke stack must not publish ports or expose the database"
fi
project_label="label=com.docker.compose.project=$project"
existing_containers=$(docker ps -aq --filter "$project_label")
existing_volumes=$(docker volume ls -q --filter "$project_label")
existing_networks=$(docker network ls -q --filter "$project_label")
[[ -z $existing_containers && -z $existing_volumes && -z $existing_networks ]] ||
  die "Test project already exists"
started=true
compose up --no-build --wait --wait-timeout 180
migration=$(compose ps -aq migrate)
[[ $(docker inspect --format '{{.State.Status}}:{{.State.ExitCode}}' "$migration") == exited:0 ]] || die "Migrations did not finish successfully"
compose run --rm --no-deps migrate -dir /migrations status
migration_version=$(find "$source/apps/api/db/migrations" -maxdepth 1 -name '*.sql' -printf '%f\n' | sort | tail -1)
migration_version=${migration_version%%_*}
[[ $migration_version =~ ^[0-9]+$ ]] || die "Cannot determine expected migration version"
actual_version=$(compose exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U fitquest -d fitquest \
  -c 'SELECT version_id FROM goose_db_version WHERE is_applied ORDER BY id DESC LIMIT 1')
[[ $actual_version == "$((10#$migration_version))" ]] || die "Unexpected migrated schema version"
printf 'Goose schema version: %s\n' "$actual_version"

# Use the local Caddy CA, not insecure TLS. No host ports are needed; curl lives
# in the API image and reaches the Caddy container over the stack's edge network.
ca=/tmp/fitquest-release-ca.crt
for attempt in {1..30}; do
  if compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$run/root.crt" 2>/dev/null; then
    break
  fi
  sleep 1
done
[[ -s $run/root.crt ]] || die "Caddy did not create a local root certificate"
chmod 644 "$run/root.crt"
compose cp "$run/root.crt" "api:$ca"
https() {
  local path=$1 type=${2:-} result
  local response=/tmp/fitquest-release-response
  result=$(compose exec -T api curl --fail --silent --show-error --max-time 5 \
    --cacert "$ca" --resolve "localhost:443:$FITQUEST_CADDY_IP" \
    --output "$response" --write-out '%{http_code} %{content_type}' "https://localhost$path") || return 1
  [[ $result == "200 "* ]] || { printf 'Unexpected response for %s: %s\n' "$path" "$result" >&2; return 1; }
  if [[ -n $type && ! ${result#200 } =~ $type ]]; then
    printf 'Unexpected content type for %s: %s\n' "$path" "$result" >&2
    return 1
  fi
  compose exec -T api cat "$response"
}
for attempt in {1..30}; do
  if https /livez >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
https /livez >/dev/null
https /readyz >/dev/null
html=$(https / "^text/html(;.*)?$")
[[ $html == *'<html'* ]] || die "Frontend index.html is missing"
asset=$(grep -oE '/assets/[A-Za-z0-9._/-]+\.js' <<< "$html" | sed -n '1p')
[[ -n $asset ]] || die "Frontend JavaScript asset not referenced"
https "$asset" "^(text/javascript|application/javascript)(;.*)?$" > "$run/asset.js"
[[ -s $run/asset.js ]] || die "Empty frontend JavaScript asset"
[[ $(https /calendar "^text/html(;.*)?$") == "$html" ]] || die "SPA fallback failed"
printf 'HTTPS 200: frontend, JavaScript asset, SPA fallback, liveness and readiness verified\n'

# Store exactly the images that passed smoke. Local Docker image IDs are not
# GHCR registry digests (the latter belong to the publication step).
artifacts="$run/artifacts"
mkdir "$artifacts"
services=(api migrate caddy)
for i in "${!images[@]}"; do
  docker save "${images[$i]}" | gzip -1 > "$artifacts/fitquest-${services[$i]}.tar.gz"
done
image_info=$(
  for i in "${!images[@]}"; do
    jq -n --arg service "${services[$i]}" --arg image "${images[$i]}" \
      --arg id "$(docker image inspect "${images[$i]}" --format '{{.Id}}')" \
      --arg archive "fitquest-${services[$i]}.tar.gz" \
      '{service: $service, image: $image, image_id: $id, archive: $archive}'
  done | jq -s .
)
jq -n --arg tag "$tag" --arg version "$version" --arg sha "$sha" \
  --arg repository "$repo" --arg ci_run "$ci_run" \
  --arg workflow_run "${GITHUB_RUN_ID:-local}" \
  --arg workflow_attempt "${GITHUB_RUN_ATTEMPT:-local}" \
  --argjson images "$image_info" \
  '{tag: $tag, version: $version, sha: $sha, repository: $repository,
    platform: "linux/amd64", ci_run_id: $ci_run, workflow_run_id: $workflow_run,
    workflow_run_attempt: $workflow_attempt, images: $images}' > "$artifacts/build-info.json"
(
  cd "$artifacts"
  sha256sum fitquest-api.tar.gz fitquest-migrate.tar.gz fitquest-caddy.tar.gz build-info.json > SHA256SUMS
  sha256sum -c SHA256SUMS
)
# Tear down only this run's synthetic stack before verifying archive reloads.
compose down --volumes
started=false

# Remove only tags created by this run (never by image ID or with force).
# Loading onto absent tags proves that the archives restore the tested images.
for i in "${!images[@]}"; do
  expected_id=$(jq -r --arg service "${services[$i]}" \
    '.images[] | select(.service == $service) | .image_id' "$artifacts/build-info.json")
  docker image rm "${images[$i]}"
  if docker image inspect "${images[$i]}" >/dev/null 2>&1; then
    die "Temporary image tag still exists before archive load"
  fi
  docker load --input "$artifacts/fitquest-${services[$i]}.tar.gz"
  [[ $(docker image inspect "${images[$i]}" --format '{{.Id}}') == "$expected_id" ]] ||
    die "Loaded image ID differs from the tested image ID"
done

mkdir "$output"
cp "$artifacts/"* "$output/"
printf 'Verified release images: %s\n' "$output"
