#!/bin/sh

set -eu

DATABASE_FILE=${GATEWAY_DATABASE_URL#file:}
DATABASE_DIR=$(dirname "$DATABASE_FILE")

# The image starts as root to hand the database directory to `node`: Docker creates a missing bind mount
# as root, and earlier images wrote the database as root. The gateway faces the public internet, so
# everything after this block runs as `node`.
if [ "$(id -u)" = '0' ]; then
  mkdir -p "$DATABASE_DIR"
  # Storage that refuses the change may still be writable by `node`, which the check below settles.
  find "$DATABASE_DIR" \! -user node -exec chown node:node '{}' + || true
  export HOME=/home/node
  exec setpriv --reuid=node --regid=node --init-groups --no-new-privs "$0" "$@"
fi

# A container started as another user (`docker run --user`, a Kubernetes `runAsUser`) cannot fix the
# ownership, so it stops here rather than on the first write to the database.
if [ ! -w "$DATABASE_DIR" ] || { [ -e "$DATABASE_FILE" ] && [ ! -w "$DATABASE_FILE" ]; }; then
  echo "error: the gateway database '$DATABASE_FILE' is not writable by uid $(id -u). Make '$DATABASE_DIR' and the files in it writable by that user." >&2
  exit 1
fi

# Creates the database on first start and brings an existing one up to the schema this image was
# built with. `db push` refuses a change that would lose data, which stops the container here.
/app/prisma-cli/node_modules/.bin/prisma db push --skip-generate --schema /app/prisma/schema.prisma

exec node ./dist/main.js
