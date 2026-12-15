#!/usr/bin/env bash

set -euo pipefail
IFS=$'\n\t'

[ "${BASH_VERSINFO:-0}" -ge 5 ] || (echo "Error: Bash >= 5.0 is required for this script" >&2 && exit 1)

if [ "$#" -ne 1 ] || ([ "$1" != "development" ] && [ "$1" != "test" ]); then
  echo "Usage: $0 {development|test}" >&2 && exit 1
fi

projectRoot="$(cd "$(dirname "${BASH_SOURCE[0]}")" && cd .. && pwd)"
database="data-capture-$1"
# The development server uses MONGO_DEV_DATABASE_NAME when .env sets it, as a worktree's does
if [ "$1" = development ] && [ -f "$projectRoot/.env" ]; then
  devDatabaseName=$(grep -m1 '^MONGO_DEV_DATABASE_NAME=' "$projectRoot/.env" | cut -d= -f2- || true)
  database=${devDatabaseName:-$database}
fi

mongosh "$database" --eval 'db.dropDatabase()'
