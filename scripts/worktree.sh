#!/usr/bin/env bash
#
# Gives a worktree its own development environment, and deletes that environment's data when the worktree
# is removed. The hooks in .config/wt.toml run it; .agents/skills/working-in-worktrees/SKILL.md says what
# the environment holds.
#
#   worktree.sh create <primary-checkout> <branch> <first-port>
#   worktree.sh remove <branch>

set -euo pipefail
IFS=$'\n\t'

[ "${BASH_VERSINFO:-0}" -ge 5 ] || (echo "Error: Bash >= 5.0 is required for this script" >&2 && exit 1)

projectRoot="$(cd "$(dirname "${BASH_SOURCE[0]}")" && cd .. && pwd)"
envFile="$projectRoot/.env"

# Copied from the primary checkout, so every worktree reaches the same MongoDB and storage service
inheritedKeys=(
  MONGO_URI MONGO_REPLICA_SET MONGO_RETRY_WRITES MONGO_WRITE_CONCERN MONGO_DIRECT_CONNECTION
  STORAGE_ENABLED STORAGE_ENDPOINT STORAGE_PUBLIC_ENDPOINT STORAGE_ACCESS_KEY STORAGE_SECRET_KEY STORAGE_REGION
)

usage() {
  echo "Usage: $0 create <primary-checkout> <branch> <first-port> | remove <branch>" >&2
  exit 1
}

# Sets $database and $bucket, the names of branch $1's data. No ordinary checkout's names contain -wt-, the
# hash keeps apart branches whose slugs match, and a bucket name holds at most 63 characters.
name_data() {
  local slug hash
  slug=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -cs 'a-z0-9' '-' | cut -c1-35)
  hash=$(printf '%s' "$1" | git hash-object --stdin | cut -c1-6)
  database="data-capture-wt-${slug%-}-$hash"
  bucket="open-data-capture-wt-${slug%-}-$hash"
}

# Prints the value env file $1 gives key $2, or nothing when it has no line for it
read_env() {
  grep -m1 "^$2=" "$1" | cut -d= -f2- || true
}

create() {
  local primaryEnvFile="$1/.env" branch=$2 firstPort=$3
  # A second run would mint a fresh SECRET_KEY and HASH_PEPPER, locking out the users already in the database
  if [ -f "$envFile" ]; then
    echo "Keeping the existing $envFile"
    return
  fi
  if [ ! -f "$primaryEnvFile" ]; then
    echo "Error: $primaryEnvFile does not exist; run pnpm generate:env in the primary checkout first" >&2
    exit 1
  fi

  name_data "$branch"
  local -A values=(
    [API_BASE_URL]="http://localhost:$firstPort"
    [API_DEV_SERVER_PORT]=$firstPort
    [WEB_DEV_SERVER_PORT]=$((firstPort + 1))
    [GATEWAY_DEV_SERVER_PORT]=$((firstPort + 2))
    [PLAYGROUND_DEV_SERVER_PORT]=$((firstPort + 3))
    [OUTREACH_DEV_SERVER_PORT]=$((firstPort + 4))
    [MONGO_DEV_DATABASE_NAME]=$database
    [STORAGE_BUCKET]=$bucket
  )
  local key
  for key in "${inheritedKeys[@]}"; do
    values[$key]=$(read_env "$primaryEnvFile" "$key")
  done

  # Fresh secrets and gateway key, and a gateway database inside this worktree
  "$projectRoot/scripts/generate-env.sh" >/dev/null
  local line output=''
  while IFS= read -r line; do
    if [[ $line =~ ^([A-Z0-9_]+)= ]] && [[ -v values[${BASH_REMATCH[1]}] ]]; then
      key=${BASH_REMATCH[1]}
      line="$key=${values[$key]}"
      unset "values[$key]"
    fi
    output+="$line"$'\n'
  done <"$envFile"
  if [ "${#values[@]}" -ne 0 ]; then
    rm "$envFile"
    echo "Error: .env.template has no line for ${!values[*]}" >&2
    exit 1
  fi
  printf '%s' "$output" >"$envFile"
  echo "Wrote $envFile: web on http://localhost:$((firstPort + 1)), API on port $firstPort, database $database"
}

remove() {
  if [ ! -f "$envFile" ]; then
    echo "No $envFile, so the app never ran here and there is no data to delete"
    return
  fi
  name_data "$1"
  local configuredDatabase configuredBucket
  configuredDatabase=$(read_env "$envFile" MONGO_DEV_DATABASE_NAME)
  configuredBucket=$(read_env "$envFile" STORAGE_BUCKET)
  if [ "$configuredDatabase" != "$database" ] || [ "$configuredBucket" != "$bucket" ]; then
    echo "Error: $envFile names database '$configuredDatabase' and bucket '$configuredBucket', not this" \
      "worktree's own '$database' and '$bucket', so nothing was deleted. Restore those names in .env, or" \
      "delete this worktree's data yourself and remove it with --no-hooks." >&2
    exit 1
  fi
  node --env-file="$envFile" "$projectRoot/apps/api/scripts/drop-worktree-data.ts"
}

case "${1:-}" in
  create)
    [ "$#" -eq 4 ] || usage
    create "$2" "$3" "$4"
    ;;
  remove)
    [ "$#" -eq 2 ] || usage
    remove "$2"
    ;;
  *)
    usage
    ;;
esac
