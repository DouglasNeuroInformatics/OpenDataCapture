#!/bin/sh

set -eu

DATABASE_FILE=${GATEWAY_DATABASE_URL#file:}
DATABASE_FILE=${DATABASE_FILE%%\?*}
DATABASE_DIR=$(dirname "$DATABASE_FILE")

# The image starts as root to hand the database to `node`: Docker creates a missing bind mount as root,
# and earlier images wrote the database as root. The gateway faces the public internet, so everything
# after this block runs as `node`.
if [ "$(id -u)" = '0' ]; then
  # Only the directory that holds nothing but the database: elsewhere this could hand over the application.
  if [ "$DATABASE_DIR" = '/app/sqlite' ]; then
    mkdir -p "$DATABASE_DIR"
    for path in "$DATABASE_DIR" "$DATABASE_FILE" "$DATABASE_FILE-journal" "$DATABASE_FILE-wal" "$DATABASE_FILE-shm"; do
      if [ -e "$path" ]; then
        # Storage that refuses the change may still be writable by `node`, which the check below settles.
        chown -h node:node "$path" || true
      fi
    done
  fi
  export HOME=/home/node
  exec setpriv --reuid=node --regid=node --init-groups --no-new-privs "$0" "$@"
fi

# Nothing above fixes the ownership of another location, or of any location when the container is started
# as another user (`docker run --user`, a Kubernetes `runAsUser`), so an unwritable database stops the
# container here rather than on the first write.
if [ ! -w "$DATABASE_DIR" ] || { [ -e "$DATABASE_FILE" ] && [ ! -w "$DATABASE_FILE" ]; }; then
  echo "error: the gateway database '$DATABASE_FILE' is not writable by uid $(id -u). Keep it in a directory of its own, and make that directory and the files in it writable by that user." >&2
  exit 1
fi

# Creates the database on first start and brings an existing one up to the schema this image was
# built with. `db push` refuses a change that would lose data, which stops the container here.
/app/prisma-cli/node_modules/.bin/prisma db push --skip-generate --schema /app/prisma/schema.prisma

exec node ./dist/main.js
