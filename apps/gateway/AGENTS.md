# apps/gateway

The patient-facing app that serves one remote assignment per page. Express 5 + React 19, server
rendered. `apps/api` is its only programmatic client — `apps/api/src/gateway/gateway.service.ts`
creates, fetches and deletes assignments here over HTTP, and the patient is given a link to
`/assignments/:id`. `/` renders a landing page telling anyone who arrives without that link to open
it; `RootProps` is a union on `kind` so both pages share `Root`'s shell.

**Traffic only ever flows API → gateway.** This app holds no address or credential for the API, so
it cannot ask for anything: whatever it needs to know about the instance it serves has to be pushed.
`PUT /api/setup-state` is that push, and `GatewaySynchronizer` in `apps/api` sends it on every pass
(every `GATEWAY_REFRESH_INTERVAL`, unconditionally) rather than only when the state changes. That is
what makes this app's copy safe to keep in memory: whatever it missed — the change itself, or its
whole copy across a restart — it is told again within one interval, so the window on
`DEFAULT_ACTIVE_LANGUAGES` is bounded without either side tracking what the other holds.

Read the root `AGENTS.md` first for the rules that apply everywhere.

**There is no client-side router, no TanStack Query and no Zustand.** Express routing
(`src/routers/*.router.ts`) is the only routing.

## SSR traps

**Nothing reachable from `src/Root.tsx` may touch `window` or `document` at module scope.**
`renderToString` evaluates the whole import graph in Node. Put browser work in `useEffect`. The one
existing exception, `@cap.js/widget` (imported by `src/components/Cap.tsx`), survives only because
Node defines a global `navigator` and the package returns early on `typeof window === 'undefined'`.

**Everything in `RootProps` is public and must be latin1-safe.** `src/server/server.base.ts`
serializes it with `btoa(JSON.stringify(props))` into `{{ ROOT_PROPS_OUTLET }}`, and
`src/entry-client.tsx` reads it back off `window.__ROOT_PROPS__`. So:

- `btoa` throws on any code point above U+00FF. A curly quote anywhere in the instrument bundle
  becomes a 500 from `rootLoader`, not a render error.
- The per-assignment bearer token is in there deliberately. Do not add anything a patient must not
  see.

`index.html` is patched by **string replacement**, not a template engine — the markers
`{{ ROOT_PROPS_OUTLET }}` and `{{ ROOT_SSR_OUTLET }}` must survive verbatim.

## Server

`src/server/index.ts` picks `DevelopmentServer` or `ProductionServer` off `import.meta.env.DEV`;
both extend `BaseServer`, which owns the middleware order:

| Mount       | Handler                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------- |
| `/api/auth` | `capRouter` — mounted **before** the API key check, so the widget reaches it unauthenticated |
| `/api`      | `apiKeyMiddleware`, then `apiRouter`                                                         |
| `/`         | `rootLoader` (installs `res.locals.loadRoot`), then `rootRouter`                             |

Reordering those lines is a security change. Wrap every async handler in `ah()`
(`src/utils/async-handler.ts`); an unwrapped rejection never reaches `errorHandlerMiddleware`.
Throw `HttpException(status, message)`. An unknown path gets Express's built-in 404.

Auth is not the web app's JWT. Two credentials, both sent as `Authorization: Bearer …`:
`config.apiKey` (`GATEWAY_API_KEY`, used by `apps/api`), and a per-assignment token
`sha256(apiKey + assignmentId)` from `src/utils/auth.ts` that authorizes only
`PATCH /api/assignments/:id`. That PATCH additionally requires the assignment id to be in the
in-memory set in `src/lib/assignment-verification.ts`, which the Cap.js proof-of-work flow
populates. The set is deliberately not persisted; a restart just makes the patient re-verify.

`src/config.ts` parses `process.env` through a Zod schema once at import time. New gateway env vars
go there — see `.agents/docs/playbooks/add-env-var.md`.

## Database

Its own SQLite database, entirely separate from the API's MongoDB: `prisma/schema.prisma`, one model
(`RemoteAssignmentModel`), generated to `node_modules/@prisma/generated-client` and wrapped in
`src/lib/prisma.ts` with a computed `getPublicKey()`.

**SQLite has no array or JSON column type**, so a non-scalar is serialized into a `String` and parsed
back on read — `targetStringified`, validated with `$InstrumentBundleContainer` in
`src/routers/root.router.ts`.

Everything else this app knows is in memory, and deliberately: the assignment verification set
(`src/lib/assignment-verification.ts`) and the instance's setup state (`src/lib/setup-state.ts`).
Neither is a record of something that happened here — one is a short-lived gate, the other a copy of
state `apps/api` owns — so persisting either would only add a second copy that can disagree.

`GATEWAY_DATABASE_URL` is an absolute `file:` URL written by `pnpm generate:env`. Turbo runs
`db:push` before `dev`, `dev:test` and `test:e2e` (`apps/gateway/turbo.json`). `build` and `pnpm lint`
need only the generated client, so neither reads `GATEWAY_DATABASE_URL`.

**A deployed gateway applies this schema on every start.** `scripts/run.sh` runs `prisma db push`
before the server, with a Prisma CLI the `Dockerfile` installs at the version the lockfile resolved.
That creates the database on an empty volume and brings an existing one up to the image's schema,
so a new column must be optional or have a default. `db push` refuses a change that would lose
data, and the container then fails to start: removing or retyping a column needs a plan for the
rows already on deployed volumes.

**The production image starts as root on purpose, and `scripts/run.sh` drops to `node`.** Compose
bind-mounts `./sqlite`, which Docker creates as root on a new install, and earlier images wrote
`gateway.db` in it as root, so a `USER node` in the `Dockerfile` would leave the server unable to
write. While still root, `run.sh` gives `/app/sqlite` and the database files in it to `node`, then
re-executes itself through `setpriv`, so `prisma db push` and the server both run as `node`. A
`GATEWAY_DATABASE_URL` pointing anywhere else changes no ownership, because `file:/app/gateway.db`
would hand over the application itself; the container stops unless `node` can already write there.
`docker compose exec gateway id` still prints root; read the server's uid with
`docker compose exec gateway grep ^Uid /proc/1/status`.

## Build and dev

`pnpm build` is three passes into `dist/`: Vite client build (`dist/client`), Vite SSR build
(`dist/server/entry-server.js`), then `scripts/build.ts` esbuilding `src/main.ts` to a single
`dist/main.js`, with `@douglasneuroinformatics/esbuild-plugin-prisma` copying the query engine into
`dist/prisma/client`. `@opendatacapture/vite-plugin-runtime` emits `dist/runtime/<version>` during
the client build, which `ProductionServer` serves via `sirv` at `/runtime` — see
`.agents/docs/architecture/runtime-and-vendor.md`.

`pnpm dev` runs `scripts/dev.ts` once and then `node dist/main.js`. **The esbuild watcher is
disposed immediately** (the script says so on stdout), and `DevelopmentServer` loads SSR from
`/dist/entry-server.js`, the esbuild output. So a change to server code _or_ to `Root.tsx` needs
`pnpm dev` restarted; only assets served through the Vite middleware refresh, which means the
hydrated tree can disagree with the SSR'd HTML until you do.

## Conventions specific to here

- `@/` aliases `src/`, declared in both `vite.config.ts` and `tsconfig.json`.
- Ambient declarations live in `src/typings/` and `src/vite-env.d.ts`: `res.locals.loadRoot`,
  `window.__ROOT_PROPS__`, the `cap-widget` JSX element, `__RELEASE__`.
- The oxlint blocks for `apps/web` and `packages/react-core` (no default exports, no bare `clsx`,
  `jsx-no-literals`) **do not cover this app**, and default exports are in use. Translation is still
  required, and there are no translation resource files — `src/services/i18n.ts` initializes with
  `{}`, so every string is inline `t({ en, es, fr })`. Every interface language needs an entry;
  `requireCompleteTranslations` in that service makes a missing one a type error caught by
  `pnpm lint`.
- Shared UI comes from `packages/react-core` (`InstrumentRenderer`, `Branding`). Put anything both
  apps need there, not here.
- Validation messages are localized by `src/services/zod.ts`, a thin call to react-core's
  `localizeZodErrors`. **`entry-client.tsx` is the only place it may be called** — its `'runtime'`
  target dynamically imports `/runtime/v1/zod@3.x/…`, a browser URL that does not resolve in node,
  and nothing is validated during SSR anyway. The copy lives in
  `packages/react-core/src/utils/zodErrorMap.ts`; do not add a message table here.
- Instrument bundles arrive already built and are validated with `$InstrumentBundleContainer` in
  `src/routers/root.router.ts`. Background: `.agents/docs/architecture/instrument-pipeline.md`.

## Tests

`pnpm exec vitest --project gateway` runs the unit tests in `src/**/__tests__/`, in vitest's node
environment. They cover request schemas, helpers such as `resolveLanguage`, and the HTML that
`render` from `src/entry-server.tsx` produces for each `RootProps` variant. That last one also
fails at import if anything reachable from `Root.tsx` touches `window` at module scope (see SSR
traps). `src/lib/setup-state.ts` keeps its state at module level, so a test of the defaults before
the first push needs `vi.resetModules()` and a dynamic import.

A component test (`Root.tsx`, `src/components/*`) that needs a DOM opts in per file with a
`// @vitest-environment happy-dom` docblock on its first line and renders with
`@testing-library/react`; the project default stays node so the SSR tests keep proving `Root.tsx`
imports without `window`. Import `@/services/i18n` first, or `useTranslation` throws `Cannot access
getter 'resolvedLanguage' … before initialization` (`Root.tsx` imports it; a lone component does
not). Under happy-dom `@cap.js/widget` no longer returns early and fetches from `cdn.jsdelivr.net`,
so a test rendering `Cap.tsx` needs `vi.mock('@cap.js/widget', () => ({}))`.

The router tests in `src/routers/__tests__/` mount each router on a throwaway Express app listening
on port 0 and call it over real HTTP with `fetch`. The api and cap routers get the real
`errorHandlerMiddleware` after them; the root router gets a middleware that stubs
`res.locals.loadRoot`. They mock `@/lib/prisma`, `@/logger`, `@/lib/cap` and `@/config` with
`vi.mock`. Nothing here hydrates in a browser, so hydration and the two-origin Cap flow are left to
the end-to-end specs.

Most of the coverage is `testing/src/specs/gateway-assignment.spec.ts`, which drives the real
two-origin flow through the Cap widget; `testing/src/specs/gateway-landing.spec.ts` covers `/` keeping its language through hydration. See
`.agents/docs/architecture/testing-strategy.md`.
