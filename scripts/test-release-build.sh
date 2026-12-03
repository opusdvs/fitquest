#!/usr/bin/env bash
# Exercise fail-closed release gates without contacting GitHub or Docker.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/bin" "$work/fixture/scripts"
cp "$root/scripts/build-release-images.sh" "$work/fixture/scripts/"
git -C "$work/fixture" init -q -b main
git -C "$work/fixture" config user.name "FitQuest Test"
git -C "$work/fixture" config user.email test@example.test
git -C "$work/fixture" config commit.gpgsign false
git -C "$work/fixture" config tag.gpgsign false
printf '9.9.9\n' > "$work/fixture/VERSION"
git -C "$work/fixture" add VERSION scripts/build-release-images.sh
git -C "$work/fixture" commit -qm fixture
git -C "$work/fixture" tag -a v0.1.0 -m fixture
sha=$(git -C "$work/fixture" rev-parse HEAD)
git clone -q --bare "$work/fixture" "$work/remote.git"
git -C "$work/fixture" remote add origin "$work/remote.git"

cat > "$work/bin/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$*" in
  'api repos/example/fixture/releases/tags/v0.1.0')
    [[ ${TEST_GATE:?} != missing-release ]] || exit 1
    printf '{"tag_name":"v0.1.0","draft":false,"prerelease":false}\n'
    ;;
  *actions/workflows/ci.yml/runs*)
    [[ ${TEST_GATE:?} != missing-ci ]] || exit 0
    echo 123
    ;;
  *actions/runs/123/jobs*)
    if [[ ${TEST_GATE:?} == failed-ci ]]; then
      printf '[{"jobs":[{"name":"checks","conclusion":"success"},{"name":"e2e","conclusion":"failure"}]}]\n'
    else
      printf '[{"jobs":[{"name":"checks","conclusion":"success"},{"name":"e2e","conclusion":"success"}]}]\n'
    fi
    ;;
  *) exit 1 ;;
esac
MOCK
cat > "$work/bin/docker" <<'MOCK'
#!/usr/bin/env bash
printf 'Docker must not be called by negative release checks\n' >&2
touch "$TEST_DOCKER_CALLED"
exit 1
MOCK
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH" GH_REPO=example/fixture TEST_DOCKER_CALLED="$work/docker-called"
script="$work/fixture/scripts/build-release-images.sh"

expect_failure() {
  local name=$1 tag=$2 expected_sha=$3 expected_message=$4
  export TEST_GATE=$name
  if "$script" "$tag" "$expected_sha" "$work/output" > "$work/log" 2>&1; then
    printf 'FAIL: %s unexpectedly succeeded\n' "$name" >&2
    exit 1
  fi
  if [[ -n $expected_message ]] && ! grep -Fq "$expected_message" "$work/log"; then
    cat "$work/log" >&2
    printf 'FAIL: %s failed for an unexpected reason\n' "$name" >&2
    exit 1
  fi
  [[ ! -e "$work/output" && ! -e "$TEST_DOCKER_CALLED" ]]
  printf 'PASS: %s\n' "$name"
}

expect_failure invalid-tag 'v0.1' "$sha" 'Invalid release tag'
expect_failure invalid-sha v0.1.0 short 'Expected a full lowercase commit SHA'
expect_failure missing-release v0.1.0 "$sha" ''
expect_failure wrong-sha v0.1.0 0000000000000000000000000000000000000000 'Remote tag does not match expected SHA'
expect_failure missing-ci v0.1.0 "$sha" 'No successful checks and e2e CI run'
expect_failure failed-ci v0.1.0 "$sha" 'No successful checks and e2e CI run'
expect_failure version-mismatch v0.1.0 "$sha" 'VERSION at release SHA does not match tag'
