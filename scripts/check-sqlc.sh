#!/bin/sh
set -eu
original=$(mktemp -d)
trap 'rm -rf "$original"' EXIT
cp -R apps/api/internal/db "$original/db"
# Generate in a temporary copy so the working tree is never modified.
cp -R apps/api "$original/api"
(cd "$original/api" && go tool sqlc generate)
diff -ru "$original/db" "$original/api/internal/db"
