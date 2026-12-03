#!/usr/bin/env bash
set -euo pipefail

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

[[ $# == 5 ]] || die "Usage: $0 vX.Y.Z <expected SHA> <build run ID> <artifact ID> <new output directory>"
tag=$1
sha=$2
build_run_id=$3
artifact_id=$4
output=$5
[[ $tag =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || die "Invalid release tag"
[[ $sha =~ ^[0-9a-f]{40}$ ]] || die "Expected a full lowercase commit SHA"
[[ $build_run_id =~ ^[1-9][0-9]*$ && $artifact_id =~ ^[1-9][0-9]*$ ]] || die "Expected numeric run and artifact IDs"
[[ ! -e $output && ! -L $output ]] || die "Output path already exists: $output"
output=$(realpath -m "$output")
version=${tag#v}
repo=${GH_REPO:?Set GH_REPO to the repository owning the verified build}
[[ $repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "Invalid GitHub repository"
registry="ghcr.io/${repo,,}"
ghcr_user=${GHCR_USER:?Set GHCR_USER to the authenticated GitHub actor}
[[ $ghcr_user =~ ^[A-Za-z0-9-]+(\[bot\])?$ && -n ${GH_TOKEN:-} ]] ||
  die "Expected GitHub actor and token for registry preflight"
services=(api migrate caddy)

cd "$(dirname "$0")/.."
for tool in git gh jq docker python3 sha256sum curl base64; do
  command -v "$tool" >/dev/null || die "Missing required tool: $tool"
done

release=$(gh api "repos/$repo/releases/tags/$tag")
jq -e --arg tag "$tag" '.tag_name == $tag and .draft == false and .prerelease == false' \
  <<< "$release" >/dev/null || die "No published stable release for $tag"
asset_name="fitquest-$tag-images.json"
existing_asset=$(jq -er --arg name "$asset_name" '
  [(.assets // [])[] | select(.name == $name)] |
  if length == 0 then "missing"
  elif length == 1 and (.[0].id | tostring | test("^[1-9][0-9]*$")) then .[0].id
  else error("Unexpected release manifest assets") end
' <<< "$release") || die "Cannot establish release manifest state"
remote_tag=$(git ls-remote origin "refs/tags/$tag" "refs/tags/$tag^{}")
tag_sha=$(awk -v ref="refs/tags/$tag" '
  $2 == ref { direct = $1 }
  $2 == ref "^{}" { peeled = $1 }
  END { print peeled ? peeled : direct }
' <<< "$remote_tag")
[[ $tag_sha == "$sha" ]] || die "Remote tag does not match expected SHA"
[[ $(git rev-parse "refs/tags/$tag^{commit}") == "$sha" ]] || die "Local tag does not match expected SHA"
main_sha=$(git ls-remote origin refs/heads/main | awk '{print $1}')
[[ $main_sha =~ ^[0-9a-f]{40}$ ]] || die "Cannot resolve origin/main"
git merge-base --is-ancestor "$sha" "$main_sha" || die "Release is not in origin/main history"
[[ $(git show "$sha:VERSION") == "$version" ]] || die "VERSION at release SHA does not match tag"

build_run=$(gh api "repos/$repo/actions/runs/$build_run_id")
jq -e --arg id "$build_run_id" --arg repo "$repo" '
  (.id | tostring) == $id and
  .path == ".github/workflows/release-build.yml" and
  .event == "workflow_dispatch" and .head_branch == "main" and
  .status == "completed" and .conclusion == "success" and
  .repository.full_name == $repo and .head_repository.full_name == $repo and
  .repository.id == .head_repository.id and (.repository.id | type == "number") and
  (.run_attempt | tostring | test("^[1-9][0-9]*$")) and
  (.head_sha | test("^[0-9a-f]{40}$"))
' <<< "$build_run" >/dev/null || die "Invalid or unsuccessful release build run"
build_sha=$(jq -r .head_sha <<< "$build_run")
git merge-base --is-ancestor "$build_sha" "$main_sha" || die "Build workflow SHA is not in origin/main history"
git merge-base --is-ancestor "$sha" "$build_sha" || die "Build workflow predates the release SHA"
build_attempt=$(jq -r .run_attempt <<< "$build_run")
repo_id=$(jq -r .repository.id <<< "$build_run")

artifact=$(gh api "repos/$repo/actions/artifacts/$artifact_id")
artifact_name="fitquest-release-images-$tag-$sha"
jq -e --arg id "$artifact_id" --arg name "$artifact_name" \
  --arg run "$build_run_id" --arg head "$build_sha" --arg repo_id "$repo_id" '
  (.id | tostring) == $id and .name == $name and .expired == false and
  (.digest | test("^sha256:[0-9a-f]{64}$")) and
  (.workflow_run.id | tostring) == $run and .workflow_run.head_branch == "main" and
  .workflow_run.head_sha == $head and
  (.workflow_run.repository_id | tostring) == $repo_id and
  (.workflow_run.head_repository_id | tostring) == $repo_id
' <<< "$artifact" >/dev/null || die "Invalid, expired or unrelated release artifact"

run=$(mktemp -d)
trap 'rm -rf -- "$run"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
gh api "repos/$repo/actions/artifacts/$artifact_id/zip" > "$run/artifact.zip"
archive_digest=$(sha256sum "$run/artifact.zip")
[[ "sha256:${archive_digest%% *}" == "$(jq -r .digest <<< "$artifact")" ]] ||
  die "Artifact ZIP digest mismatch"

artifacts="$run/artifacts"
# Extract only the known root files and reject duplicate entries or alternate paths.
python3 - "$run/artifact.zip" "$artifacts" <<'PY'
import pathlib
import shutil
import sys
import zipfile

expected = {"fitquest-api.tar.gz", "fitquest-migrate.tar.gz",
            "fitquest-caddy.tar.gz", "build-info.json", "SHA256SUMS"}
with zipfile.ZipFile(sys.argv[1]) as archive:
    names = archive.namelist()
    if len(names) != len(expected) or set(names) != expected:
        raise SystemExit("Unexpected artifact files")
    target = pathlib.Path(sys.argv[2])
    target.mkdir()
    for name in names:
        with archive.open(name) as source, (target / name).open("wb") as output:
            shutil.copyfileobj(source, output)
PY
(
  cd "$artifacts"
  # Check the allowlist before sha256sum reads any filenames.
  python3 - <<'PY'
import pathlib
import re

expected = {"fitquest-api.tar.gz", "fitquest-migrate.tar.gz",
            "fitquest-caddy.tar.gz", "build-info.json"}
lines = pathlib.Path("SHA256SUMS").read_text().splitlines()
entries = [re.fullmatch(r"[0-9a-f]{64}  ([a-z0-9.-]+)", line) for line in lines]
if (len(entries) != len(expected) or not all(entries)
        or {entry[1] for entry in entries} != expected):
    raise SystemExit("Unexpected checksum entries")
PY
  sha256sum --strict -c SHA256SUMS
)
info="$artifacts/build-info.json"
jq -e --arg tag "$tag" --arg version "$version" --arg sha "$sha" \
  --arg repo "$repo" --arg run "$build_run_id" --arg attempt "$build_attempt" '
  .tag == $tag and .version == $version and .sha == $sha and .repository == $repo and
  .platform == "linux/amd64" and .workflow_run_id == $run and .workflow_run_attempt == $attempt and
  (.ci_run_id | test("^[1-9][0-9]*$")) and
  (.images | type == "array" and length == 3) and
  ([.images[].service] | sort) == ["api", "caddy", "migrate"] and
  ([.images[].image_id] | unique | length) == 3 and
  all(.images[];
    .archive == ("fitquest-" + .service + ".tar.gz") and
    (.image_id | test("^sha256:[0-9a-f]{64}$")) and
    (.service as $service | .image |
      startswith("fitquest-release-" + $service + ":" + $tag + "-" + $sha + "-") and
      test("^[a-z0-9.-]+:[a-z0-9.-]+$"))
  )
' "$info" >/dev/null || die "Build metadata mismatch"

ci_run_id=$(jq -r .ci_run_id "$info")
ci_run=$(gh api "repos/$repo/actions/runs/$ci_run_id")
jq -e --arg id "$ci_run_id" --arg repo "$repo" --arg sha "$sha" '
  (.id | tostring) == $id and
  .path == ".github/workflows/ci.yml" and .event == "push" and
  .head_branch == "main" and .head_sha == $sha and
  .status == "completed" and .conclusion == "success" and
  .repository.full_name == $repo and .head_repository.full_name == $repo
' <<< "$ci_run" >/dev/null || die "Invalid source CI run"
jobs=$(gh api --paginate --slurp "repos/$repo/actions/runs/$ci_run_id/jobs?per_page=100")
jq -e '
  [.[].jobs[]] |
  any(.[]; .name == "checks" and .conclusion == "success") and
  any(.[]; .name == "e2e" and .conclusion == "success")
' <<< "$jobs" >/dev/null || die "No successful checks and e2e CI jobs"

docker context show
[[ $(docker info --format '{{.OSType}}/{{.Architecture}}') == linux/x86_64 ]] ||
  die "Expected a Linux x86_64 Docker engine"

verify_image() {
  local image=$1 id=$2
  docker image inspect "$image" | jq -e --arg id "$id" --arg version "$version" \
    --arg sha "$sha" --arg source "https://github.com/$repo" '
    length == 1 and (.[0] | .Id == $id and .Os == "linux" and .Architecture == "amd64" and
      .Config.Labels["org.opencontainers.image.version"] == $version and
      .Config.Labels["org.opencontainers.image.revision"] == $sha and
      .Config.Labels["org.opencontainers.image.source"] == $source)
  ' >/dev/null || die "Image ID or metadata mismatch: $image"
}

# Use the registry API with pull,push scope, including for a new package.
# A pull-only token request can fail for a not-yet-created GHCR package.
# Keep credentials out of curl command arguments and distinguish an explicit
# registry 404 from authorization or network failures.
remote_digest() {
  local image=$1 namespace=${1#ghcr.io/} token_response token status digest calculated basic_auth
  namespace=${namespace%:*}
  # Encode the opaque credential rather than assuming a GitHub token format.
  basic_auth=$(printf '%s:%s' "$ghcr_user" "$GH_TOKEN" | base64 -w0)
  token_response=$(
    printf 'header = "Authorization: Basic %s"\n' "$basic_auth" |
      curl -q --config - --silent --show-error --fail --max-time 30 --get \
        --data-urlencode 'service=ghcr.io' \
        --data-urlencode "scope=repository:$namespace:pull,push" https://ghcr.io/token
  ) || die "Cannot obtain registry token: $image"
  token=$(jq -er '.token // .access_token | select(type == "string")' <<< "$token_response") ||
    die "Missing registry token: $image"
  [[ $token =~ ^[A-Za-z0-9._~+/-]+=*$ ]] || die "Invalid registry token: $image"
  status=$(
    printf 'header = "Authorization: Bearer %s"\n' "$token" |
      curl -q --config - --silent --show-error --max-time 30 \
        --header 'Accept: application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' \
        --output "$run/registry-body.json" --dump-header "$run/registry-headers" \
        --write-out '%{http_code}' "https://ghcr.io/v2/$namespace/manifests/${image##*:}"
  ) || die "Cannot establish remote tag state: $image"

  case "$status" in
    404)
      jq -e '
        .errors | type == "array" and length > 0 and
        all(.[]; .code == "MANIFEST_UNKNOWN" or .code == "NAME_UNKNOWN")
      ' "$run/registry-body.json" >/dev/null ||
        die "Ambiguous missing registry tag: $image"
      printf 'missing\n'
      ;;
    200)
      digest=$(awk 'tolower($1) == "docker-content-digest:" { print $2 }' "$run/registry-headers" | tr -d '\r')
      [[ $digest =~ ^sha256:[0-9a-f]{64}$ ]] || die "Invalid registry digest header: $image"
      calculated=$(sha256sum "$run/registry-body.json")
      [[ $digest == "sha256:${calculated%% *}" ]] || die "Registry digest does not match manifest: $image"
      jq -e '
        .schemaVersion == 2 and (
          .mediaType == "application/vnd.oci.image.manifest.v1+json" or
          .mediaType == "application/vnd.docker.distribution.manifest.v2+json" or
          ((.mediaType == "application/vnd.oci.image.index.v1+json" or
            .mediaType == "application/vnd.docker.distribution.manifest.list.v2+json") and
            (.manifests | length == 1) and
            (.manifests[0].platform == null or
              (.manifests[0].platform.os == "linux" and .manifests[0].platform.architecture == "amd64")))
        )
      ' "$run/registry-body.json" >/dev/null || die "Unexpected remote manifest: $image"
      printf '%s\n' "$digest"
      ;;
    *) die "Cannot establish remote tag state: $image (HTTP $status)" ;;
  esac
}

verify_pull() {
  local repository=$1 digest=$2 id=$3
  local ref="$repository@$digest"
  docker pull --platform linux/amd64 "$ref"
  verify_image "$ref" "$id"
  docker image inspect "$ref" | jq -e --arg ref "$ref" '
    .[0].RepoDigests | index($ref) != null
  ' >/dev/null || die "Pulled registry digest mismatch: $ref"
}

declare -A images ids repositories planned_digests
for service in "${services[@]}"; do
  images[$service]=$(jq -r --arg service "$service" '.images[] | select(.service == $service) | .image' "$info")
  ids[$service]=$(jq -r --arg service "$service" '.images[] | select(.service == $service) | .image_id' "$info")
  repositories[$service]="$registry-$service"
  # Docker save's compatibility manifest must contain only the expected tag.
  python3 - "$artifacts/fitquest-$service.tar.gz" "${images[$service]}" <<'PY'
import json
import sys
import tarfile

with tarfile.open(sys.argv[1], "r:gz") as archive:
    manifests = [member for member in archive if member.name == "manifest.json"]
    if len(manifests) != 1 or not manifests[0].isfile():
        raise SystemExit("Unexpected saved image manifest")
    metadata = json.load(archive.extractfile(manifests[0]))
    if len(metadata) != 1 or metadata[0]["RepoTags"] != [sys.argv[2]]:
        raise SystemExit("Unexpected saved image tags")
PY
  if docker image inspect "${images[$service]}" >/dev/null 2>&1; then
    die "Local source image tag already exists: ${images[$service]}"
  fi
done

# Complete preflight for ALL images before pushing any tag.
for service in "${services[@]}"; do
  docker load --input "$artifacts/fitquest-$service.tar.gz"
  verify_image "${images[$service]}" "${ids[$service]}"
done
for service in "${services[@]}"; do
  repository=${repositories[$service]}
  digest=$(remote_digest "$repository:$tag")
  if [[ $digest != missing ]]; then
    # Never replace an existing release tag with a different image.
    verify_pull "$repository" "$digest" "${ids[$service]}"
  fi
  planned_digests[$service]=$digest
done

write_manifest() {
  local published_images service
  published_images=$(
    for service in "${services[@]}"; do
      jq -n --arg service "$service" --arg repository "${repositories[$service]}" \
        --arg tag "$tag" --arg digest "${planned_digests[$service]}" --arg id "${ids[$service]}" '
        {service: $service, repository: $repository, tag: $tag, digest: $digest,
          ref: ($repository + "@" + $digest), image_id: $id}
      '
    done | jq -s .
  )
  jq --arg artifact "$artifact_id" --argjson images "$published_images" '
    {tag, version, sha, repository, platform, ci_run_id, workflow_run_id, workflow_run_attempt,
      artifact_id: $artifact, images: $images}
  ' "$info" > "$1"
}

# An existing release manifest is authoritative for this release. Never
# publish new versions of its images if any ref or build metadata differs.
if [[ $existing_asset != missing ]]; then
  for service in "${services[@]}"; do
    [[ ${planned_digests[$service]} != missing ]] ||
      die "Existing release manifest references a missing tag"
  done
  gh api "repos/$repo/releases/assets/$existing_asset" \
    --header 'Accept: application/octet-stream' > "$run/existing-manifest.json"
  write_manifest "$run/preflight-manifest.json"
  cmp -s "$run/preflight-manifest.json" "$run/existing-manifest.json" ||
    die "Existing release manifest differs from verified images or build"
fi

for service in "${services[@]}"; do
  repository=${repositories[$service]}
  tagged="$repository:$tag"
  digest=${planned_digests[$service]}
  [[ $(remote_digest "$tagged") == "$digest" ]] || die "Registry tag changed after preflight: $tagged"
  if [[ $digest == missing ]]; then
    docker tag "${images[$service]}" "$tagged"
    docker push "$tagged"
    digest=$(remote_digest "$tagged")
    [[ $digest != missing ]] || die "Published tag is missing: $tagged"
    planned_digests[$service]=$digest
  fi
  verify_pull "$repository" "$digest" "${ids[$service]}"
  printf 'Verified %s@%s\n' "$repository" "$digest"
done

# A manifest is ready only when all three immutable references resolve correctly.
for service in "${services[@]}"; do
  tagged="${repositories[$service]}:$tag"
  [[ $(remote_digest "$tagged") == "${planned_digests[$service]}" ]] ||
    die "Registry tag changed during publication: $tagged"
done
write_manifest "$run/manifest.json"
mkdir "$output"
mv "$run/manifest.json" "$output/fitquest-$tag-images.json"
printf 'Verified release manifest: %s/fitquest-%s-images.json\n' "$output" "$tag"
