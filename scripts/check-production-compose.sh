#!/usr/bin/env bash
# Offline configuration and release preflight regression checks; no Docker daemon needed.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
unset FITQUEST_DOMAIN POSTGRES_PASSWORD AUTH_JWT_KEY FITQUEST_EDGE_SUBNET \
  FITQUEST_EDGE_DYNAMIC_RANGE FITQUEST_CADDY_IP LOG_LEVEL FITQUEST_RELEASE_TAG FITQUEST_REVISION \
  FITQUEST_API_IMAGE FITQUEST_MIGRATE_IMAGE FITQUEST_CADDY_IMAGE FITQUEST_POSTGRES_IMAGE \
  COMPOSE_PROJECT_NAME COMPOSE_PROFILES
release=deploy/production/release-v0.1.0.env
env_file="$work/environment"
cp deploy/production/.env.example "$env_file"
sed -i 's/^POSTGRES_PASSWORD=$/POSTGRES_PASSWORD=fixture-password/; s/^AUTH_JWT_KEY=$/AUTH_JWT_KEY=fixture-jwt-key/' "$env_file"

compose() {
  docker compose --env-file "$env_file" --env-file "${1:-$release}" \
    -f deploy/production/compose.yaml config --format json
}

# Expected values come from the verified v0.1.0 manifest, not from the Compose file.
jq -n '
  {
    repository: "opusdvs/fitquest", platform: "linux/amd64", tag: "v0.1.0", version: "0.1.0",
    sha: "1961ebff4ee5271c4282f082c349e431a212ae25",
    images: [
      {service: "api", digest: "sha256:3ee8747341a7c3f00bab082fbe8e4d0876bd13b50f3cde01353c546d710b8627"},
      {service: "migrate", digest: "sha256:e3fa6bb0db4f581d615dbc208b28638b750481cca4f58abfd33e589054b6d0ab"},
      {service: "caddy", digest: "sha256:7673ae1f4d75d4c251257567690d090965012b9b82aa4c308a0ca2c12b419649"}
    ] | map(. + {repository: ("ghcr.io/opusdvs/fitquest-" + .service), tag: "v0.1.0",
      image_id: ("sha256:" + ("0" * 64))} | . + {ref: (.repository + "@" + .digest)})
  }
' > "$work/manifest.json"

check=./scripts/check-production-release.sh
"$check" --config-only "$env_file" "$release" "$work/manifest.json"
compose | jq -e '
  .name == "fitquest-prod" and
  .services.postgres.image == "postgres@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328" and
  (.networks | keys) == ["database", "edge"] and
  .networks.database.internal == true and
  .networks.database.name == "fitquest-prod_database" and .networks.edge.name == "fitquest-prod_edge" and
  all(.networks[]; (.external // false) == false) and
  (.services.postgres.networks | keys) == ["database"] and
  (.services.migrate.networks | keys) == ["database"] and
  (.services.api.networks | keys) == ["database", "edge"] and
  (.services.caddy.networks | keys) == ["edge"] and
  .services.api.environment.TRUSTED_PROXY_CIDRS == (.services.caddy.networks.edge.ipv4_address + "/32") and
  .services.api.environment.PUBLIC_ORIGIN == ("https://" + .services.caddy.environment.FITQUEST_DOMAIN) and
  .services.api.environment.FITQUEST_ENV == "production" and
  all([.services.postgres, .services.migrate, .services.api][]; ((.ports // []) | length) == 0) and
  (.services.caddy.ports | map([.target, .published, .protocol]) | sort) == [[80,"80","tcp"],[443,"443","tcp"]] and
  .services.api.depends_on.migrate.condition == "service_completed_successfully" and
  .services.api.depends_on.postgres.condition == "service_healthy" and
  .services.migrate.depends_on.postgres.condition == "service_healthy" and
  .services.caddy.depends_on.api.condition == "service_healthy" and
  (.services.postgres.healthcheck.test | index("pg_isready") != null) and
  (.services.api.healthcheck.test | index("http://127.0.0.1:8080/readyz") != null) and
  .services.migrate.restart == "no" and
  all([.services.postgres, .services.api, .services.caddy][]; .restart == "unless-stopped") and
  all(.services[]; .logging.driver == "json-file" and .logging.options == {"max-file": "3", "max-size": "10m"}) and
  .services.postgres.command == ["postgres", "-c", "log_error_verbosity=terse", "-c", "log_parameter_max_length=0",
    "-c", "log_parameter_max_length_on_error=0", "-c", "log_min_error_statement=panic"] and
  (.volumes | keys) == ["caddy_config", "caddy_data", "postgres_data"] and
  all(.volumes | to_entries[]; (.value.external // false) == false and .value.name == ("fitquest-prod_" + .key)) and
  (.services.postgres.volumes | map([.type, .source, .target])) == [["volume","postgres_data","/var/lib/postgresql"]] and
  (.services.caddy.volumes | map([.type, .source, .target]) | sort) == [["volume","caddy_config","/config"],["volume","caddy_data","/data"]]
' >/dev/null
printf '%s\n' "Production Compose invariants verified"

rejected=0
reject() {
  if "$@" > "$work/rejected.log" 2>&1; then
    printf '%s\n' "Invalid release configuration was accepted" >&2
    exit 1
  fi
  rejected=$((rejected + 1))
}
for var in FITQUEST_API_IMAGE FITQUEST_MIGRATE_IMAGE FITQUEST_CADDY_IMAGE FITQUEST_POSTGRES_IMAGE FITQUEST_RELEASE_TAG FITQUEST_REVISION; do
  sed "/^$var=/d" "$release" > "$work/invalid.env"
  reject "$check" --config-only "$env_file" "$work/invalid.env" "$work/manifest.json"
done
for var in POSTGRES_PASSWORD AUTH_JWT_KEY FITQUEST_DOMAIN FITQUEST_CADDY_IP FITQUEST_EDGE_SUBNET FITQUEST_EDGE_DYNAMIC_RANGE; do
  sed "/^$var=/d" "$env_file" > "$work/invalid-operator.env"
  reject "$check" --config-only "$work/invalid-operator.env" "$release" "$work/manifest.json"
done
sed 's#^FITQUEST_API_IMAGE=.*#FITQUEST_API_IMAGE=ghcr.io/opusdvs/fitquest-api:v0.1.0#' "$release" > "$work/invalid.env"
reject "$check" --config-only "$env_file" "$work/invalid.env" "$work/manifest.json"
sed 's#^FITQUEST_POSTGRES_IMAGE=.*#FITQUEST_POSTGRES_IMAGE=postgres:18.7-trixie#' "$release" > "$work/invalid.env"
reject "$check" --config-only "$env_file" "$work/invalid.env" "$work/manifest.json"
sed 's#^FITQUEST_API_IMAGE=.*#FITQUEST_API_IMAGE=ghcr.io/opusdvs/fitquest-api@sha256:0000000000000000000000000000000000000000000000000000000000000000#' "$release" > "$work/invalid.env"
reject "$check" --config-only "$env_file" "$work/invalid.env" "$work/manifest.json"
sed 's#^FITQUEST_REVISION=.*#FITQUEST_REVISION=0000000000000000000000000000000000000000#' "$release" > "$work/invalid.env"
reject "$check" --config-only "$env_file" "$work/invalid.env" "$work/manifest.json"
jq '.images[0].service = "migrate"' "$work/manifest.json" > "$work/invalid-manifest.json"
reject "$check" --config-only "$env_file" "$release" "$work/invalid-manifest.json"
reject env FITQUEST_API_IMAGE=overridden "$check" --config-only "$env_file" "$release" "$work/manifest.json"
printf '%s\n' "$rejected invalid release configurations rejected"
