---
name: working-in-worktrees
description: Create, use and remove an isolated Worktrunk (`wt`) worktree of a fork of Open Data Capture, with its own branch, dependencies, ports, `.env`, MongoDB database, gateway database and storage bucket, so it runs beside the primary checkout and other worktrees. Use when the user asks for a worktree, when another skill directs you to create one, or before suggesting one.
---

# Working in Worktrees

Create a worktree only when the user asks for one, another skill directs you to, or the user accepts your
suggestion of one.

## Before the first one

- **Forks only.** `origin` is the user's fork and `upstream` is
  `DouglasNeuroInformatics/OpenDataCapture`. Without both, stop and say so.
- **The primary checkout runs.** Its `.env` exists and its MongoDB and storage settings work, since a
  worktree inherits them (`.agents/docs/playbooks/run-locally.md`, steps 3 to 5).
- **`wt` runs from a checkout that has `.config/wt.toml`.** Worktrunk reads the hooks from the checkout
  the command runs in, so one on an older branch creates and removes worktrees without them.
- **The user has approved the hooks.** Worktrunk runs `.config/wt.toml` only after the user approves its
  commands, and asks again whenever one changes. A session that cannot prompt fails with
  `Cannot prompt for approval in non-interactive environment`. Ask the user to run
  `! wt config approvals add` and review the commands. Never pass `--yes` on their behalf.

## Create

```sh
git fetch upstream main
wt switch --create <branch> --base upstream/main --no-cd
```

The base is freshly fetched `upstream/main` unless the user or the calling skill names another. The branch
is the one they name, or else `<type>/<short-description>` with a Conventional Commits type. For a branch
that already exists, drop `--create` and `--base` (`wt switch <branch> --no-cd`).

The command returns once the `pre-start` hooks finish. They write `.env`, run
`pnpm install --frozen-lockfile` and run `pnpm build:exports`. When a hook fails, the worktree stays with
whatever it has. Fix the cause and rerun the hooks from inside it (`cd <path> && wt hook pre-start`). A
rerun keeps the `.env` already written.

## What it has

- **`.env`.** A fresh one from `.env.template`, with its own secrets. Only the MongoDB and storage settings
  below come from the primary `.env`; its other local overrides, such as `VITE_DEV_BYPASS_AUTH`, do not.
- **Ports.** `API_DEV_SERVER_PORT`, `WEB_DEV_SERVER_PORT`, `GATEWAY_DEV_SERVER_PORT`,
  `PLAYGROUND_DEV_SERVER_PORT` and `OUTREACH_DEV_SERVER_PORT` differ from the primary checkout's and,
  barring a rare hash collision, from other worktrees'. Read them from `.env`; never assume the defaults.
- **MongoDB.** The primary's `MONGO_*` connection settings, and its own database on the same instance,
  `MONGO_DEV_DATABASE_NAME`.
- **Storage.** The primary's `STORAGE_ENABLED`, endpoints, keys and region, and its own `STORAGE_BUCKET`.
  The API creates the bucket when it starts with storage enabled.

Never copy the primary `.env` into a worktree, and never point a worktree's `.env` at another
checkout's database or bucket.

## Work in it

- **Run every command and edit every file in the worktree.**
- **Test runs queue for memory.** Runs in several worktrees overlap while their memory fits, and otherwise
  wait, so a message saying a run is waiting is expected. The wait counts toward a command's timeout.
- **The app starts uninitialized.** To create an admin and, optionally, demo data, run this while
  `pnpm dev` is running there. Setup drops the database first, so the request is sent only while setup is
  incomplete.

  ```sh
  cd <path>
  api="http://localhost:$(grep '^API_DEV_SERVER_PORT=' .env | cut -d= -f2)"
  setupToken=$(grep '^SETUP_TOKEN=' .env | cut -d= -f2)
  password=$(openssl rand -hex 12)
  if [ "$(curl -fsS "$api/v1/setup" | jq .isSetup)" = false ]; then
    curl -fsS "$api/v1/setup" -H 'Content-Type: application/json' -d '{
      "admin": { "firstName": "Dev", "lastName": "Admin", "username": "admin", "password": "'"$password"'" },
      "enableExperimentalFeatures": false,
      "initDemo": true,
      "dummySubjectCount": 10,
      "recordsPerSubject": 10,
      "setupToken": "'"$setupToken"'"
    }' && echo "Sign in as admin with $password"
  else
    echo 'Not sent: setup is already complete here, or the API is not running' >&2
  fi
  ```

## Remove

Remove a worktree only when whoever asked for it requests removal. The branch is kept unless they ask for
it to be deleted too, and an unmerged branch then needs `-D`, which, like `--force`, needs the user's
say-so:

```sh
wt remove <branch> --no-delete-branch
```

Removal deletes the worktree's database and bucket too. Never remove a worktree with
`git worktree remove` or `rm`, since both skip the hook that does this and leave the data behind.

A failed removal leaves the worktree and its data in place. Its causes:

- **Uncommitted changes.** `wt` refuses. Commit them or ask the user; `--force` needs the user's say-so.
- **A name that is not the worktree's own.** The hook deletes only a database and bucket whose names `.env`
  still gives as the worktree's own, and its error names both pairs. Restore the names in `.env`, or ask
  the user to delete the data and remove with `--no-hooks`.
- **Dependencies never installed.** Without the worktree's `node_modules` the cleanup cannot run. The API
  never started there, so it has nothing to delete: remove with `--no-hooks`.
