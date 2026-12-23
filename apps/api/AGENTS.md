# apps/api

The NestJS backend. Built on `@douglasneuroinformatics/libnest`, which replaces enough of standard
NestJS that stock Nest tutorials will mislead you. Fastify, MongoDB via Prisma, Zod for validation,
CASL for permissions.

Read the root `AGENTS.md` first for the rules that apply everywhere.

> This service holds clinical data segregated by group. The two rules under
> [Permissions](#permissions) are the ones worth being slow and careful about — everything else in
> this file is recoverable.

## How it differs from stock NestJS

There is **no `nest-cli.json`, no `AppModule` class, and no `NestFactory.create`**. `src/main.ts`
default-exports `AppFactory.create({...})`, and the `libnest` CLI (`libnest dev` / `libnest build`)
drives it. `libnest.config.ts` is the real entry configuration.

| Stock NestJS                      | Here                                                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `@nestjs/config`                  | libnest `ConfigService`, typed from `$Env` — `.get(key)` is fully inferred                                  |
| a `PrismaService` you write       | `@InjectModel('Group') private readonly groupModel: Model<'Group'>`                                         |
| `class-validator` DTOs            | Zod, via a schema-typed `@Body()` parameter and a global `ValidationPipe`                                   |
| you register global pipes/filters | `AppFactory` registers the exception filter, validation pipe, throttler, config, crypto and logging modules |

`libnest.config.ts` also carries the `declare module` augmentation that types `ConfigService`,
`Model<'X'>` and `@CurrentUser()`. Deleting or renaming those interfaces silently degrades every
call site to `any`.

libnest publishes its TypeScript source — read
`node_modules/@douglasneuroinformatics/libnest/src` rather than guessing at a signature.

## Adding a feature module

**Read `src/groups/` end to end first.** It is the canonical shape:

```
src/<feature>/
  <feature>.module.ts       @Module({ controllers, exports: [Service], providers: [Service] })
  <feature>.controller.ts   @Controller(path); @RouteAccess on every handler
  <feature>.service.ts      @Injectable; @InjectModel(...) per model
  __tests__/<feature>.service.test.ts
```

There is no repository layer and no `entity/` folder — `Model<'X'>` _is_ the repository.

**A single-segment route can be shadowed by a `:param` route on the same verb.** `perfectionist/sort-classes`
is an oxlint error, so `oxlint --fix` orders controller handlers alphabetically — a handler you wrote
above `@Get(':id')` does not stay there. Anything that sorts below it, such as a hypothetical
`@Get('summary')` in `users.controller.ts`, is matched by `:id` instead, and the failure is a
confusing 404 or cast error rather than a lint or type failure. Give such a route two segments so
matching cannot depend on declaration order at all — `@Get('/check-username/:username')` is safe for
exactly that reason.

**A new module must be added to the `imports` array in `src/main.ts`** or its routes will not exist.
Modules can be imported conditionally with `{ module: XModule, when: 'SOME_BOOLEAN_ENV_KEY' }`.

Full checklist: `.agents/docs/playbooks/add-api-endpoint.md`.

## Permissions

Two independent things must both be right. The guard checks the _subject type_; only the service can
check _which rows_.

**1. Every handler needs `@RouteAccess`.** A handler without one throws
`InternalServerErrorException` at request time — so the failure mode is a 500, not an accidentally
public route. This is oxlint-enforced. Know what you are choosing:

| Value                               | Means                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| `@RouteAccess('public')`            | No authentication at all. Only three routes use this; adding a fourth is a security decision. |
| `@RouteAccess([])`                  | `[].every(...)` is `true` — **any authenticated user**. Easy to write by accident.            |
| `@RouteAccess({ action, subject })` | `ability.can(action, subject)` on the subject _type_ only.                                    |
| `@RouteAccess([{ … }, { … }])`      | `.every(...)` — all must pass.                                                                |
| `@RouteAccess(ADMIN_ONLY)`          | `manage all`. The only declaration no narrower grant or conditional rule can satisfy.         |

Every declaration above except `'public'` is checked against a login token only. The reduced token
`GET /v1/auth/create-instrument-token` mints is refused on any route without
`@AcceptsInstrumentToken()`, whatever that token's permissions satisfy. Add it only to a route the
playground's upload needs, and never to the minting route itself.

**2. Every service query must be scoped.** Take `{ ability }: EntityOperationOptions = {}` as the
last parameter, have the controller forward `@CurrentUser('ability')`, and put `accessibleQuery` in
the `where`:

```ts
async findById(id: string, { ability }: EntityOperationOptions = {}) {
  const group = await this.groupModel.findFirst({
    where: { AND: [accessibleQuery(ability, 'read', 'Group')], id }
  });
  ...
}
```

A service that needs the whole user takes `currentUser: RequestUser` instead and reads `.ability`
off it, and its controller forwards `@CurrentUser()` — `src/instruments/instruments.service.ts` and
`src/instrument-records/files/files.service.ts` do.

`accessibleQuery(undefined, ...)` returns `{}` — **an omitted or undefined ability means no
restriction**, which reads clinical data across every group. Nothing catches this: not `tsc`, not
oxlint, not a passing test suite. It is the single highest-severity mistake available in this
codebase, so verify the `where` clause of any query you add or edit.

The defined case has the opposite failure mode: **an ability holding no rule at all for the queried
subject makes `accessibleQuery` throw CASL's `ForbiddenError`**, which is not an `HttpException`
and so surfaces as a 500. This is reachable whenever a route's guard names one subject but the
service queries another — a STANDARD user passes `read Instrument` yet holds no `read` rule on
`InstrumentRecord`. That behaviour is deliberate and stays; where such a caller is legitimate,
short-circuit before the query with `ability.can(action, subject)` and return the empty result —
see `findInstrumentIdsBySubject` in `src/instruments/instruments.service.ts`.

Granting a new `action`/`subject` pair means editing `src/auth/ability.factory.ts` and adding tests
for **both** the allow and the deny case — see `src/auth/__tests__/ability.factory.test.ts`.

`createForPayload` returns early, before the `basePermissionLevel` switch and before
`additionalPermissions`, for a user whose token carries `mustResetPassword` — their only rule is
`read User` conditioned on their own id, which is what `updateSelfById` is gated on. That is how
"must reset before using the app" is enforced: as a permission set rather than as a guard holding an
allowlist of exempt routes, so a route added later is refused without anyone remembering to refuse
it. Note the two halves above apply in full: routes naming another subject 403 at the guard, while
the four routes gated on `read User` still **pass** the guard — a conditional rule satisfies a
subject-type check — and are confined instead by `accessibleQuery` applying the condition.

CASL subjects are derived automatically from the Prisma `TypeMap`, so every model is a subject
without you doing anything. But the subjects a user can be _granted_ through `additionalPermissions`
come from **two hand-maintained lists that must agree with each other**: `enum AppSubject` in
`prisma/schema.prisma` and `$AppSubjectName` in `packages/schemas/src/core/core.ts`. Both currently
list the same eight models plus `all`. Five models — `AuditLog`, `InstrumentRecordFile`,
`InstrumentRepoSyncLog`, `PermissionSet` and `SetupState` — appear in neither, so no user can be
granted a permission naming them; they are reachable only through rules the ability factory writes
itself. `PermissionSet` must stay that way: a grant on it would let its holder edit a set they hold.
Adding a model that users should be able to hold a permission on means editing both lists.

A granted permission may be confined to one group. `AuthRule.groupId` names it (`null`, which is
what every rule written before the field existed reads back as, means every group), and
`GROUP_SCOPED_CONDITIONS` in `src/auth/ability.factory.ts` turns it into that model's group
condition. That table is typed over `$GroupScopableSubjectName` (`packages/schemas/src/core/core.ts`:
`$AppSubjectName` minus `all` and `Instrument`), so a scopable subject with no entry does not
compile. Only `PUT /v1/users/:id/permissions` writes the field — it is deliberately absent from
`$UpdateUserData` — and, like every route that writes a user, it is `ADMIN_ONLY` rather than gated
on a `User` action; the route inventory in the architecture doc below says why.
`UsersService.updatePermissions` accepts a scoped grant only for a group the user belongs to, and
`updateById` drops the grants scoped to a group the user is removed from.

A user may instead hold a **permission set** (`src/permission-sets/`): an admin-defined, named list
of rules, linked through `User.permissionSetId`, whose rules `createForPayload` applies alongside the
base level. It takes them as a **required** second parameter, so the one caller,
`AuthService.signLoginToken`, cannot drop them; login and token renewal reach it with the set read
through `UsersService.findByUsername`'s and `findTokenHolder`'s include, and it never puts the set on
the token payload. A rule's scope is relative — `HOLDER_GROUPS` is the holder's groups at
sign-in, through the same `GROUP_SCOPED_CONDITIONS` — so a set names no group. A set and custom
`additionalPermissions` are mutually exclusive: `PUT /v1/users/:id/permissions` takes
`{ kind: 'permissionSet' }` or `{ kind: 'custom' }` and each write empties the other. An `ADMIN` never
holds a set — `POST /v1/users` and the permissions route refuse one, and `updateById` disconnects it
on promotion — and deleting a set clears every holder through `onDelete: SetNull`. Every
`/v1/permission-sets` route is `ADMIN_ONLY`, because editing a set is a grant to each holder.

A group is never deleted, only **archived**: `PATCH /v1/groups/:id/archive` and `/unarchive` are
`ADMIN_ONLY`, and `$UpdateGroupData` omits `archivedAt`, so a group manager's update cannot set it.
Short of `SetupService` dropping the whole database, nothing in this app deletes a group, so every
`groupId` keeps naming a real row. What an archived group stops granting is decided at sign-in and at
each token renewal, in `AuthService.signLoginToken` — see the architecture doc below.

Background: `.agents/docs/architecture/auth-and-permissions.md`.

## Validation

The global `ValidationPipe` runs on **request bodies only**. A body is typed as its schema:
`@Body() data: $CreateGroupData`, where `packages/schemas` exports the schema as a type and a const
under the same name. **It must be imported as a value.** `import type` erases the runtime binding
and the pipe throws when the route is called.

That one identifier is also the API reference. libnest generates `/spec.json` from the Zod schema in
each parameter's decorator metadata, so a body typed as anything else — a class, an interface — is
documented as an empty schema. libnest's `@ValidationSchema` DTO classes still validate but are
deprecated for exactly that reason; `test/suites/01-boot.suite.ts` fails on any undocumented body.
`ApiOperation` comes from libnest, not `@nestjs/swagger` (which this app does not depend on), and an
operation's tag is its controller's class name minus `Controller`.

**Params and query strings are not validated automatically.** Use `new ParseSchemaPipe({ schema })`
or `ValidObjectIdPipe` explicitly — see `src/audit/audit.controller.ts` and
`src/instrument-records/instrument-records.controller.ts`.

## Prisma / database

Provider is **MongoDB, so there are no migrations**. Nothing is checked in after a schema change
beyond `schema.prisma` itself, and **nothing in this app runs `prisma db push`**. This workspace
defines no `db:push` script; the only workspace that owns one is `apps/gateway`, whose datasource is
SQLite. The Dockerfile only builds.

**Indexes are created at startup instead**, by `ensureDatabaseIndexes` in `src/core/prisma.ts`,
which the client factory awaits after `$connect()`. MongoDB creates a collection on first insert
with only its `_id_` index, so without that step a deployed instance scans whole collections and
enforces none of the schema's unique constraints. Adding an index means editing **both**
`schema.prisma` and `DATABASE_INDEXES`, which
`src/core/__tests__/prisma.test.ts` asserts agree — `db push` drops any index the schema
does not declare, and a runtime-only index would not survive one.

**Removing an index, or changing its fields or uniqueness, means listing its old name in
`RETIRED_DATABASE_INDEXES`** in the same file. Either changes the name `buildIndexName` gives it,
and `ensureDatabaseIndexes` drops only the names it is given, so the old index lives on in every
deployed database while CI and the e2e suite, which start from an empty one, pass regardless.

`datasource db { url = env("_") }` in `apps/api/prisma/schema.prisma` is **deliberate**; the real
connection string is built at runtime in `src/core/prisma.ts`. Do not "fix" it.

When `NODE_ENV=test`, `src/core/prisma.ts` starts an in-memory replica set
(`mongodb-memory-server`), which is how `pnpm dev:test` and the Playwright suite get a database
without external Mongo. Local development does need a real replica set —
`.agents/docs/playbooks/run-locally.md` starts and initiates one.

Every model has `@@map("<Name>Model")`. libnest's Prisma extension adds `model.exists(where)` and a
computed `__modelName` field, which is what CASL subject detection reads.

`enum Language` is a third hand-maintained list that must agree with `packages/schemas`, alongside
`AppSubject` above: its values are the language codes themselves, so `LANGUAGES` in
`packages/schemas/src/core/core.ts` and this enum have to stay in step. The type check fails in
`src/setup/setup.service.ts` when they differ. It does not notice a language missing from
`type LocalizedString`, which fails only when a document is written;
`test/suites/11-interface-languages.suite.ts` covers that.

## Configuration

All environment variables are declared in `$Env` (`src/core/schemas/env.schema.ts`) and read through
`ConfigService`. **Reading `process.env` directly is an oxlint error** — the one exception is
`src/core/decorators/throttle-login-request.decorator.ts`, where decorator arguments are evaluated
before the DI container exists.

Env values are strings, so use the `$BooleanLike` / `$NumberLike` / `$UrlLike` coercion helpers from
libjs, not `z.boolean()`. Cross-field requirements go in the `.transform` at the bottom of `$Env`. A
missing or invalid variable is a hard startup crash, by design.

Adding a variable touches several files that must agree — follow
`.agents/docs/playbooks/add-env-var.md` step by step.

**`request.ip` is the client's address only because two files agree.** `fastifyOptions.trustProxy` in
`src/main.ts` trusts the bundled Caddy and the one address Caddy recorded, and leaves whether that
address is a front proxy to `trusted_proxies` in the root `Caddyfile`
(`TRUSTED_PROXIES` in `.env.template`). The throttler keys every limit on `request.ip`, so swapping in a
stock `trustProxy` value either keys every client on the front proxy or lets a client forge its key —
and fastify 5 treats a numeric hop count as trusting nothing. `test/suites/06-login-throttling.suite.ts`
is what fails.

## Tests

`pnpm exec vitest --project api` runs two kinds of test, both in the `api` project.

**Unit tests** — `src/**/__tests__/*.test.ts`, the bulk of the suite — mock the Prisma layer.
`src/groups/__tests__/groups.service.test.ts` is the canonical example. Build a testing module with
`MockFactory.createForModelToken(getModelToken('Group'))` from
`@douglasneuroinformatics/libnest/testing`, type mocks as `MockedInstance<Model<'Group'>>`, and
assert Prisma arguments with `model.create.mock.lastCall?.[0]` and `toMatchObject`. A fresh module is
compiled per test, so there is no shared mock state to reset.

**Integration tests** — `test/**/*.test.ts` — boot the real application against a real database.
`test/app.test.ts` is the only entry point: it imports every file in `test/suites/` in filename
order and runs it, so a numeric prefix is how a suite declares it must run after another. A suite is
a `defineSuite(name, function () { ... })` default export (`test/helpers.ts`) whose body reaches the
booted app as `this.app` and drives it with fastify's `app.inject`.

`test/helpers.ts` boots `appContainer.createApplicationInstance()` — the instance `src/main.ts`
exports, so the suite exercises the real wiring, URI versioning (routes live under `/v1`) and docs
rather than a module list assembled for tests. The fixture is file-scoped: one boot and one database
per file. Three consequences worth knowing:

- **`NODE_ENV` is `test` under vitest**, which is the whole database story — `PrismaModuleOptionsFactory`
  starts a `mongodb-memory-server` replica set instead of dialing `MONGO_URI`, and `app.close()`
  stops it via `onApplicationShutdown`. Nothing in the test sets a connection string.
- **`__RELEASE__` must be stubbed.** `libnest build` replaces it with a literal, so under vitest the
  identifier is undefined and any route reading it (`GET /v1/setup`) throws a `ReferenceError`.
  `test/helpers.ts` stubs it once for every suite; a unit spec touching that path stubs its own.
- **Paths in `/spec.json` carry the `/v1` prefix**, exactly as the live routes do.
- **`GatewaySynchronizer` owns a timer for the lifetime of the suite.** It schedules each pass with
  `setTimeout` only once the previous pass has finished, stores the handle, and clears it in
  `onApplicationShutdown`, where it also awaits the in-flight pass — so `app.close()` leaves nothing
  that can fire `sync()` after the replica set is stopped. That await is bounded: a pass is abandoned
  after five minutes, so a stalled gateway call cannot hang `app.close()` either. Keep it that way
  rather than disabling `GATEWAY_ENABLED` for tests, which would drop `GatewayModule`'s `forwardRef`
  circular dependency out of exactly the wiring these tests exist to check.

Provider overrides are deliberately not offered — nothing needs one yet. Adding them means
`Test.createTestingModule({ imports: [appContainer.module] })`, which also means reproducing
`configureApp`; export it from libnest rather than copying it here.

The `apps/api/vitest.config.ts` `libnest` plugin is required — it applies the SWC decorator
transforms, without which `@Injectable`/`@Body` metadata does not exist at runtime. The config
confines SWC to files under `apps/api` and leaves workspace packages to Vite's Oxc transform, as in
every other project; its `oxc.exclude` keeps Oxc off `apps/api` itself. Letting SWC transform them
too makes the merged coverage report count each of their functions twice.

Ignore `apps/api/.vscode/test/*` — it is stale, never runs, and references modules that no longer
exist.

## Build

`libnest build` bundles to a single `dist/app.js` via esbuild. The `build.onComplete` hook in
`libnest.config.ts` copies `@opendatacapture/runtime-v1/dist` and the export worker into `dist/`.
**Any other non-bundled runtime asset must be copied there too, or it will not exist in production.**

`nativeDependencies: ['esbuild']` in `libnest.config.ts` makes the build emit the esbuild native
binary to `dist/` and set `ESBUILD_BINARY_PATH` via the JS banner, so the Dockerfile needs no manual
binary staging. The binary is resolved from the application's dependency graph, not libnest's, so the
JS/binary pair always matches even when the two resolve different esbuild versions.

`#runtime/v1/*` is a Node subpath import declared in `apps/api/package.json` and mirrored in
`apps/api/tsconfig.json` — two files that must agree. See
`.agents/docs/architecture/runtime-and-vendor.md`.
