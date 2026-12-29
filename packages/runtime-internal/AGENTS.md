# packages/runtime-internal

Four small helpers (`evaluateInstrument`, `encodeUnicodeToBase64`, `decodeBase64ToUnicode`,
`removeSubjectIdScope`) plus the interactive-task trio `src/interactive/{iframe.html,bootstrap.js,worker.js}`.
Private, and **there is no build step** — `exports` points straight at `src/`, with a hand-written
`src/types.d.ts` beside plain `src/index.js`. Consumed by `instrument-bundler`,
`instrument-interpreter`, `serve-instrument`, `subject-utils`, and included in
`runtime/v1/runtime.config.js` so it is also served under `/runtime/v1/...`.

## Traps

**`evaluateInstrument` is `new Function()`.** Its JSDoc in `src/types.d.ts` carries an all-caps
trusted-input-only warning; that warning is the API contract. Do not widen the set of callers without
being certain the bundle came from a trusted author.

**The three `interactive/*` entries in `package.json` `exports` are bare strings on purpose.** A bare
string means `runtime-bundler` copies the file byte-for-byte; a conditional object would bundle it and
inject ESM chunk imports, which a classic `<script>` (`iframe.html` loads `bootstrap.js` that way) and
a service worker (`worker.js`) cannot execute. The three files also reference each other by relative
path, which only survives verbatim copying. See "The two kinds of export" in
`packages/runtime-bundler/AGENTS.md`.

**Nothing checks `src/types.d.ts` against `src/index.js`.** The `.js` annotates each export with
`/** @type {typeof import('./types.d.ts').fn} */`, so a signature change means editing both files.

The served path `/runtime/v1/@opendatacapture/runtime-internal/interactive` is hard-coded twice: as the
iframe `src` in `packages/react-core/src/components/InteractiveContent/InteractiveContent.tsx`, and as
the prefix `worker.js` strips off incoming request pathnames. Moving the package renames that URL.

**`worker.js` serves any `data:` URL.** It hands the string to `fetch` and stores
`new Response(blob)`, so the MIME type comes from the data URL itself and decoding follows the Fetch
spec (lenient percent-decoding, `;base64`). Adding an asset extension to `instrument-bundler` needs no
change here. A value that is not a `data:` URL is stored as a 500 response, so that one request
fails instead of falling through to the server.

**The browser can stop `worker.js` between events, even mid-task, so nothing in module scope may have to
outlive the event that set it.** It starts again, with that scope empty, for the next request. The assets
live in Cache Storage, in one cache per iframe.

## Tests

`pnpm exec vitest --project runtime-internal`, in `src/__tests__/index.test.ts` — covers
`evaluateInstrument`, `encodeUnicodeToBase64`, `decodeBase64ToUnicode` and `removeSubjectIdScope`.
`src/interactive/__tests__/` covers `bootstrap.js` and `worker.js` against stubbed browser globals
(`navigator.serviceWorker`, `self`, `caches`), since they only ever run inside a real iframe or
service worker. Their copy-verbatim guarantee is covered upstream, by the `classic-script` fixture in
`packages/runtime-bundler/test/e2e.test.ts`.
