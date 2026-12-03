#!/usr/bin/env bash
# Test release publication without network, a Docker daemon or GHCR credentials.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/bin" "$work/fixture/scripts"
cp "$root/scripts/publish-release-images.sh" "$work/fixture/scripts/"
git -C "$work/fixture" init -q -b main
git -C "$work/fixture" config user.name "FitQuest Test"
git -C "$work/fixture" config user.email test@example.test
git -C "$work/fixture" config commit.gpgsign false
git -C "$work/fixture" config tag.gpgsign false
printf '0.1.0\n' > "$work/fixture/VERSION"
git -C "$work/fixture" add VERSION scripts/publish-release-images.sh
git -C "$work/fixture" commit -qm fixture
git -C "$work/fixture" tag -a v0.1.0 -m fixture
sha=$(git -C "$work/fixture" rev-parse HEAD)
git clone -q --bare "$work/fixture" "$work/remote.git"
git -C "$work/fixture" remote add origin "$work/remote.git"
export PATH="$work/bin:$PATH" GH_REPO=example/fixture TEST_WORK="$work" TEST_SHA="$sha"
export GHCR_USER=fixture GH_TOKEN=fixture.jwt-token.opaque
script="$work/fixture/scripts/publish-release-images.sh"

cat > "$work/bin/gh" <<'PY'
#!/usr/bin/env python3
import hashlib
import json
import os
import pathlib
import sys

work = pathlib.Path(os.environ["TEST_WORK"])
sha = os.environ["TEST_SHA"]
gate = os.environ["TEST_GATE"]
request = sys.argv[2]
repo = "example/fixture"
common = {"head_branch": "main", "head_sha": sha, "status": "completed",
          "conclusion": "success", "run_attempt": 1,
          "repository": {"id": 1, "full_name": repo},
          "head_repository": {"id": 1, "full_name": repo}}
if request == f"repos/{repo}/releases/tags/v0.1.0":
    result = {"tag_name": "v0.1.0", "draft": False, "prerelease": False}
    if gate == "missing-release":
        result["draft"] = True
    if gate.startswith("existing-manifest-"):
        result["assets"] = [{"id": 777, "name": "fitquest-v0.1.0-images.json"}]
elif request == f"repos/{repo}/releases/assets/777":
    if gate == "existing-manifest-match":
        sys.stdout.buffer.write((work / "manifest.json").read_bytes())
    else:
        print("{}")
    sys.exit()
elif request == f"repos/{repo}/actions/runs/123":
    result = dict(common, id=123, path=".github/workflows/release-build.yml",
                  event="workflow_dispatch")
    if gate == "invalid-build-run":
        result["head_branch"] = "feature"
    if gate == "failed-build":
        result["conclusion"] = "failure"
    if gate == "wrong-attempt":
        result["run_attempt"] = 2
elif request == f"repos/{repo}/actions/artifacts/456":
    digest = hashlib.sha256((work / "artifact.zip").read_bytes()).hexdigest()
    result = {"id": 456, "name": f"fitquest-release-images-v0.1.0-{sha}",
              "expired": gate == "expired-artifact", "digest": f"sha256:{digest}",
              "workflow_run": {"id": 999 if gate == "unrelated-artifact" else 123,
                               "head_branch": "main", "head_sha": sha,
                               "repository_id": 1, "head_repository_id": 1}}
    if gate == "wrong-zip-digest":
        result["digest"] = "sha256:" + "0" * 64
elif request == f"repos/{repo}/actions/artifacts/456/zip":
    sys.stdout.buffer.write((work / "artifact.zip").read_bytes())
    sys.exit()
elif request == f"repos/{repo}/actions/runs/789":
    result = dict(common, id=789, path=".github/workflows/ci.yml", event="push")
    if gate == "wrong-ci-sha":
        result["head_sha"] = "0" * 40
elif request == "--paginate" and sys.argv[-1] == f"repos/{repo}/actions/runs/789/jobs?per_page=100":
    result = [{"jobs": [{"name": "checks", "conclusion": "success"},
                        {"name": "e2e", "conclusion": "failure" if gate == "failed-ci" else "success"}]}]
else:
    raise SystemExit(f"Unexpected gh call: {sys.argv}")
print(json.dumps(result))
PY

cat > "$work/bin/docker" <<'PY'
#!/usr/bin/env python3
import hashlib
import json
import os
import pathlib
import sys

work = pathlib.Path(os.environ["TEST_WORK"])
gate = os.environ["TEST_GATE"]
sha = os.environ["TEST_SHA"]
args = sys.argv[1:]
state_path = work / "docker-state.json"
state = json.loads(state_path.read_text())
services = ("api", "migrate", "caddy")
ids = {service: "sha256:" + str(i + 1) * 64 for i, service in enumerate(services)}
digests = {
    service: "sha256:" + hashlib.sha256(json.dumps({
        "schemaVersion": 2, "mediaType": "application/vnd.oci.image.manifest.v1+json",
        "config": {"digest": ids[service]}, "layers": []
    }).encode()).hexdigest() for service in services
}
repositories = {service: f"ghcr.io/example/fixture-{service}" for service in services}
images = {service: f"fitquest-release-{service}:v0.1.0-{sha}-test" for service in services}
with (work / "docker-log").open("a") as log:
    log.write(" ".join(args) + "\n")

def service_for(ref):
    return next(service for service in services
                if ref == images[service] or ref.startswith(repositories[service] + ":")
                or ref.startswith(repositories[service] + "@"))

def result(service, ref, *, loaded=False):
    actual_id = ids[service]
    if (gate == "wrong-loaded-id" and loaded and service == "caddy"
        or gate == "conflict" and not loaded and service == "caddy"
        or gate == "wrong-pulled-id" and not loaded and service == "api"):
        actual_id = "sha256:" + "9" * 64
    labels = {"org.opencontainers.image.version": "0.1.0",
              "org.opencontainers.image.revision": sha,
              "org.opencontainers.image.source": "https://github.com/example/fixture"}
    if gate == "wrong-label" and loaded and service == "caddy":
        labels["org.opencontainers.image.revision"] = "wrong"
    repo_digests = [] if loaded or gate == "wrong-pulled-digest" else [ref]
    return [{"Id": actual_id, "Os": "linux", "Architecture": "amd64",
             "RepoDigests": repo_digests, "Config": {"Labels": labels}}]

if args == ["context", "show"]:
    print("test")
elif args[0] == "info":
    print("linux/x86_64")
elif args[:2] == ["image", "inspect"]:
    ref = args[2]
    service = service_for(ref)
    if ref == images[service] and service in state["loaded"]:
        print(json.dumps(result(service, ref, loaded=True)))
    elif "@" in ref and ref in state["pulled"]:
        print(json.dumps(result(service, ref)))
    else:
        sys.exit(1)
elif args[0] == "load":
    service = pathlib.Path(args[-1]).name.removeprefix("fitquest-").removesuffix(".tar.gz")
    state["loaded"].append(service)
elif args[0] == "tag":
    assert service_for(args[1]) == service_for(args[2])
elif args[0] == "push":
    service = service_for(args[1])
    if service in state["remote"]:
        raise SystemExit("Test observed an attempt to overwrite an existing tag")
    if gate == "push-failure" and service == "caddy":
        sys.exit(1)
    state["remote"].append(service)
elif args[0] == "pull":
    ref = args[-1]
    service = service_for(ref)
    assert ref == repositories[service] + "@" + digests[service]
    assert service in state["remote"]
    state["pulled"].append(ref)
else:
    raise SystemExit(f"Unexpected Docker call: {args}")
state_path.write_text(json.dumps(state))
PY
cat > "$work/bin/curl" <<'PY'
#!/usr/bin/env python3
import hashlib
import json
import os
import pathlib
import sys

work = pathlib.Path(os.environ["TEST_WORK"])
gate = os.environ["TEST_GATE"]
args = sys.argv[1:]
state = json.loads((work / "docker-state.json").read_text())
config = sys.stdin.read()
if args[-1] == "https://ghcr.io/token":
    import base64
    auth = base64.b64encode(b"fixture:fixture.jwt-token.opaque").decode()
    assert config == f'header = "Authorization: Basic {auth}"\n'
    scope = next(arg for arg in args if arg.startswith("scope=repository:"))
    service = scope.split(":")[1].rsplit("-", 1)[1]
    assert scope.endswith(":pull,push")
    if gate == "registry-auth-failure" and service == "caddy":
        sys.exit(22)
    print(json.dumps({"token": "fixture-token"}))
    sys.exit()
assert config == 'header = "Authorization: Bearer fixture-token"\n'
service = args[-1].split("/manifests/")[0].rsplit("-", 1)[1]
if gate == "registry-network-error" and service == "caddy":
    sys.exit(7)
body = pathlib.Path(args[args.index("--output") + 1])
headers = pathlib.Path(args[args.index("--dump-header") + 1])
if gate == "registry-denied" and service == "caddy":
    body.write_text(json.dumps({"errors": [{"code": "DENIED"}]}))
    headers.write_text("")
    print("403", end="")
elif gate == "ambiguous-missing" and service == "caddy":
    body.write_text(json.dumps({"errors": [{"code": "DENIED"}]}))
    headers.write_text("")
    print("404", end="")
elif service not in state["remote"]:
    body.write_text(json.dumps({"errors": [{"code": "MANIFEST_UNKNOWN"}]}))
    headers.write_text("")
    print("404", end="")
else:
    i = ("api", "migrate", "caddy").index(service)
    payload = json.dumps({
        "schemaVersion": 2, "mediaType": "application/vnd.oci.image.manifest.v1+json",
        "config": {"digest": "sha256:" + str(i + 1) * 64}, "layers": []
    }).encode()
    body.write_bytes(payload)
    digest = hashlib.sha256(payload).hexdigest()
    if gate == "wrong-registry-digest" and service == "caddy":
        digest = "0" * 64
    headers.write_text(f"Docker-Content-Digest: sha256:{digest}\n")
    print("200", end="")
PY
chmod +x "$work/bin/gh" "$work/bin/docker" "$work/bin/curl"

make_artifact() {
  python3 - <<'PY'
import hashlib
import io
import json
import os
import pathlib
import tarfile
import zipfile

work = pathlib.Path(os.environ["TEST_WORK"])
gate = os.environ["TEST_GATE"]
sha = os.environ["TEST_SHA"]
services = ("api", "migrate", "caddy")
files = {}
images = []
for i, service in enumerate(services):
    image = f"fitquest-release-{service}:v0.1.0-{sha}-test"
    archive = f"fitquest-{service}.tar.gz"
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:gz") as tar:
        tags = [image, "unexpected:tag"] if gate == "unexpected-image-tag" and service == "caddy" else [image]
        content = json.dumps([{"RepoTags": tags}]).encode()
        member = tarfile.TarInfo("manifest.json")
        member.size = len(content)
        tar.addfile(member, io.BytesIO(content))
    files[archive] = data.getvalue()
    images.append({"service": service, "image": image, "archive": archive,
                   "image_id": "sha256:" + str(i + 1) * 64})
info = {"tag": "v0.1.0", "version": "0.1.0", "sha": sha, "repository": "example/fixture",
        "platform": "linux/amd64", "ci_run_id": "789", "workflow_run_id": "123",
        "workflow_run_attempt": "1", "images": images}
if gate == "wrong-build-metadata":
    info["version"] = "9.9.9"
if gate == "duplicate-service":
    images[-1]["service"] = "api"
files["build-info.json"] = json.dumps(info).encode()
files["SHA256SUMS"] = "".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n"
                              for name, data in files.items()).encode()
if gate == "bad-checksum":
    files["fitquest-caddy.tar.gz"] += b"changed"
if gate == "unexpected-checksum-path":
    files["SHA256SUMS"] += b"0" * 64 + b"  ../../unknown\n"
if gate == "unexpected-artifact-file":
    files["other"] = b"unexpected"
with zipfile.ZipFile(work / "artifact.zip", "w") as artifact:
    for name, data in files.items():
        artifact.writestr(name, data)
PY
}

setup() {
  export TEST_GATE=$1
  make_artifact
  rm -rf -- "$work/output"
  : > "$work/docker-log"
  local remote='[]'
  case "$TEST_GATE" in
    conflict|wrong-registry-digest) remote='["caddy"]' ;;
    repeat|existing-manifest-match|existing-manifest-conflict) remote='["api","migrate","caddy"]' ;;
    partial|existing-manifest-missing-tag) remote='["api"]' ;;
  esac
  printf '{"remote":%s,"loaded":[],"pulled":[]}\n' "$remote" > "$work/docker-state.json"
}

expect_failure() {
  local name=$1 message=$2
  setup "$name"
  if "$script" v0.1.0 "$sha" 123 456 "$work/output" > "$work/log" 2>&1; then
    printf 'FAIL: %s unexpectedly succeeded\n' "$name" >&2
    exit 1
  fi
  if ! grep -Fq "$message" "$work/log"; then
    cat "$work/log" >&2
    printf 'FAIL: %s failed for an unexpected reason\n' "$name" >&2
    exit 1
  fi
  [[ ! -e "$work/output" ]]
  case "$name" in
    wrong-pulled-id|wrong-pulled-digest|push-failure) ;; # Post-push failures may leave partial images, never a manifest.
    *)
      if grep -q '^push ' "$work/docker-log"; then
        printf 'FAIL: %s attempted publication before completing preflight\n' "$name" >&2
        exit 1
      fi
      ;;
  esac
  printf 'PASS: %s\n' "$name"
}

expect_invalid_input() {
  local name=$1 message=$2
  shift 2
  setup "$name"
  if "$script" "$@" "$work/output" > "$work/log" 2>&1; then
    printf 'FAIL: %s unexpectedly succeeded\n' "$name" >&2
    exit 1
  fi
  grep -Fq "$message" "$work/log"
  [[ ! -e "$work/output" && ! -s "$work/docker-log" ]]
  printf 'PASS: %s\n' "$name"
}
expect_invalid_input invalid-tag 'Invalid release tag' v0.1 "$sha" 123 456
expect_invalid_input invalid-sha 'Expected a full lowercase commit SHA' v0.1.0 short 123 456
expect_invalid_input invalid-run-id 'Expected numeric run and artifact IDs' v0.1.0 "$sha" bad 456

expect_failure missing-release 'No published stable release'
expect_failure invalid-build-run 'Invalid or unsuccessful release build run'
expect_failure failed-build 'Invalid or unsuccessful release build run'
expect_failure expired-artifact 'Invalid, expired or unrelated release artifact'
expect_failure unrelated-artifact 'Invalid, expired or unrelated release artifact'
expect_failure wrong-zip-digest 'Artifact ZIP digest mismatch'
expect_failure unexpected-artifact-file 'Unexpected artifact files'
expect_failure unexpected-checksum-path 'Unexpected checksum entries'
expect_failure bad-checksum 'FAILED'
expect_failure wrong-attempt 'Build metadata mismatch'
expect_failure wrong-build-metadata 'Build metadata mismatch'
expect_failure duplicate-service 'Build metadata mismatch'
expect_failure wrong-ci-sha 'Invalid source CI run'
expect_failure failed-ci 'No successful checks and e2e CI jobs'
expect_failure unexpected-image-tag 'Unexpected saved image tags'
expect_failure wrong-loaded-id 'Image ID or metadata mismatch'
expect_failure wrong-label 'Image ID or metadata mismatch'
expect_failure registry-auth-failure 'Cannot obtain registry token'
expect_failure registry-network-error 'Cannot establish remote tag state'
expect_failure registry-denied 'Cannot establish remote tag state'
expect_failure ambiguous-missing 'Ambiguous missing registry tag'
expect_failure wrong-registry-digest 'Registry digest does not match manifest'
expect_failure existing-manifest-conflict 'Existing release manifest differs'
expect_failure existing-manifest-missing-tag 'Existing release manifest references a missing tag'
expect_failure conflict 'Image ID or metadata mismatch'
expect_failure wrong-pulled-id 'Image ID or metadata mismatch'
expect_failure wrong-pulled-digest 'Pulled registry digest mismatch'
# The mock push failure deliberately emits no diagnostic; the script must still fail.
expect_failure push-failure 'Verified ghcr.io/example/fixture-migrate@sha256:'

expect_success() {
  local name=$1 expected_pushes=$2
  setup "$name"
  if ! "$script" v0.1.0 "$sha" 123 456 "$work/output" > "$work/log" 2>&1; then
    cat "$work/log" >&2
    printf 'FAIL: %s unexpectedly failed\n' "$name" >&2
    exit 1
  fi
  [[ $(grep -c '^push ' "$work/docker-log" || true) == "$expected_pushes" ]]
  jq -e --arg sha "$sha" '
    .tag == "v0.1.0" and .version == "0.1.0" and .sha == $sha and .repository == "example/fixture" and
    .platform == "linux/amd64" and .ci_run_id == "789" and .workflow_run_id == "123" and
    .workflow_run_attempt == "1" and .artifact_id == "456" and (.images | length) == 3 and
    all(.images[]; .ref == (.repository + "@" + .digest) and .tag == "v0.1.0" and
      (.digest | test("^sha256:[0-9a-f]{64}$")) and .digest != .image_id)
  ' "$work/output/fitquest-v0.1.0-images.json" >/dev/null
  printf 'PASS: %s\n' "$name"
}
expect_success fresh 3
cp "$work/output/fitquest-v0.1.0-images.json" "$work/manifest.json"
expect_success repeat 0
cmp "$work/manifest.json" "$work/output/fitquest-v0.1.0-images.json"
expect_success partial 2
cmp "$work/manifest.json" "$work/output/fitquest-v0.1.0-images.json"

expect_success existing-manifest-match 0
cmp "$work/manifest.json" "$work/output/fitquest-v0.1.0-images.json"
