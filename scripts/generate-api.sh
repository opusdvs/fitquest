#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"

if [ "${1:-}" = "--check" ]; then
    output=$(mktemp -d)
    trap 'rm -rf "$output"' EXIT
else
    output=$root
fi

go_output=apps/api/internal/api
ts_output=packages/api-client/src
docs_output=apps/api/internal/docs/assets
contract=contracts/openapi/fitquest.yaml

mkdir -p "$output/$go_output" "$output/$ts_output" "$output/$docs_output"
go -C apps/api tool oapi-codegen -config oapi-codegen.yaml -o "$output/$go_output/generated.go" "../../$contract"
pnpm --filter @fitquest/api-client exec openapi-typescript "../../$contract" -o "$output/$ts_output/schema.ts"

cp "$contract" "$output/$docs_output/fitquest.yaml"
for asset in swagger-ui.css swagger-ui-bundle.js favicon-32x32.png LICENSE; do
    cp "node_modules/swagger-ui-dist/$asset" "$output/$docs_output/$asset"
done

if [ "$output" != "$root" ]; then
    diff -q "$go_output/generated.go" "$output/$go_output/generated.go"
    diff -q "$ts_output/schema.ts" "$output/$ts_output/schema.ts"
    diff -qr "$docs_output" "$output/$docs_output"
fi
