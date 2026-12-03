#!/usr/bin/env bash
# Read-only release preflight. The operator pulls the selected images separately.
set -euo pipefail

die() { printf '%s\n' "$*" >&2; exit 1; }

config_only=false
if [[ ${1:-} == --config-only ]]; then
  config_only=true
  shift
fi
[[ $# == 3 || $# == 4 ]] || die "Usage: $0 [--config-only] <environment-file> <release-env-file> <release-manifest.json> [compose-file]"
env_file=$(realpath "$1")
release_file=$(realpath "$2")
manifest=$(realpath "$3")
root=$(cd "$(dirname "$0")/.." && pwd)
compose_file=$(realpath "${4:-$root/deploy/production/compose.yaml}")

# Shell variables have precedence over explicit --env-file arguments.
# Reject them here rather than validating one configuration and deploying another.
for variable in FITQUEST_DOMAIN POSTGRES_PASSWORD AUTH_JWT_KEY FITQUEST_EDGE_SUBNET \
  FITQUEST_EDGE_DYNAMIC_RANGE FITQUEST_CADDY_IP LOG_LEVEL FITQUEST_RELEASE_TAG FITQUEST_REVISION \
  FITQUEST_API_IMAGE FITQUEST_MIGRATE_IMAGE FITQUEST_CADDY_IMAGE FITQUEST_POSTGRES_IMAGE \
  COMPOSE_PROJECT_NAME COMPOSE_PROFILES; do
  [[ ! -v $variable ]] || die "Unset $variable before using the production environment files"
done
[[ -r $env_file && -r $release_file && -r $manifest && -r $compose_file ]] || die "Missing environment or manifest file"

# Do not emit the rendered configuration (it contains database and JWT secrets).
config=$(docker compose -p fitquest-prod --env-file "$env_file" --env-file "$release_file" \
  -f "$compose_file" config --format json 2>/dev/null) || die "Cannot render production Compose configuration"
if ! jq -e --slurpfile manifests "$manifest" '
  ($manifests[0]) as $m |
  .services as $services |
  ($manifests | length) == 1 and
  ($m.tag | test("^v[0-9]+\\.[0-9]+\\.[0-9]+$")) and
  $m.version == ($m.tag | ltrimstr("v")) and
  ($m.sha | test("^[0-9a-f]{40}$")) and
  $m.repository == "opusdvs/fitquest" and $m.platform == "linux/amd64" and
  ($m.images | length) == 3 and
  ([$m.images[].service] | sort) == ["api", "caddy", "migrate"] and
  .name == "fitquest-prod" and
  (.services | keys) == ["api", "caddy", "migrate", "postgres"] and
  all(.services[]; .platform == "linux/amd64" and (has("build") | not)) and
  (.services.postgres.image | test("^postgres@sha256:[0-9a-f]{64}$")) and
  all($m.images[];
    . as $image |
    .repository == ("ghcr.io/opusdvs/fitquest-" + .service) and .tag == $m.tag and
    (.digest | test("^sha256:[0-9a-f]{64}$")) and
    (.image_id | test("^sha256:[0-9a-f]{64}$")) and
    .ref == (.repository + "@" + .digest) and
    $services[$image.service].image == $image.ref and
    $services[$image.service].labels["org.fitquest.release.tag"] == $m.tag and
    $services[$image.service].labels["org.fitquest.release.revision"] == $m.sha)
' <<< "$config" >/dev/null 2>&1; then
  die "Production configuration does not match the release manifest or use pinned images"
fi
if [[ $config_only == true ]]; then
  printf '%s\n' "Production release configuration verified"
  exit 0
fi

docker context show
# Docker with the containerd image store may expose the manifest digest as Id.
# The immutable GHCR refs were separately verified against config digests in 8.5.
while IFS=$'\t' read -r ref digest id; do
  docker image inspect "$ref" | jq -e --arg ref "$ref" --arg id "$id" --arg digest "$digest" \
    --arg version "$(jq -r .version "$manifest")" --arg revision "$(jq -r .sha "$manifest")" '
    .[0] | .Os == "linux" and .Architecture == "amd64" and
    (.RepoDigests | index($ref) != null) and
    (.Id == $id or (.Id == $digest and .Descriptor.digest == $digest)) and
    .Config.Labels["org.opencontainers.image.version"] == $version and
    .Config.Labels["org.opencontainers.image.revision"] == $revision and
    .Config.Labels["org.opencontainers.image.source"] == "https://github.com/opusdvs/fitquest"
  ' >/dev/null || die "Missing or incorrect release image: $ref"
done < <(jq -r '.images[] | [.ref, .digest, .image_id] | @tsv' "$manifest")
postgres=$(jq -r .services.postgres.image <<< "$config")
docker image inspect "$postgres" | jq -e --arg ref "$postgres" '
  .[0] | .Os == "linux" and .Architecture == "amd64" and
  (.RepoDigests | index($ref) != null) and
  (.Config.Env | index("PG_MAJOR=18") != null) and
  any(.Config.Env[]; startswith("PG_VERSION=18.7-"))
' >/dev/null || die "Missing or incorrect PostgreSQL 18.7 image: $postgres"
printf '%s\n' "Production release verified: 4/4 pinned images available for linux/amd64"
