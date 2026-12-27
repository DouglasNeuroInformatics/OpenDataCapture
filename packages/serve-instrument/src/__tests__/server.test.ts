import type { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// A real watcher would keep firing against a deleted temp directory after each test, so `fs.watch`
// is stubbed. It is a named ESM export, which vitest cannot `spyOn` directly ("Module namespace is
// not configurable"), so it is replaced at the module level instead. Each entry in `watchers` keeps the
// watched directory and the callback it registered, so a test can trigger one instrument's rebuild
// deliberately; its `close()` mock, so a test can assert `Server.stop()` disposes the handles rather
// than leaking them; and the returned emitter, so a test can raise the `'error'` a real watcher emits.
// A directory's last entry is its open watcher: the first request for an instrument replaces the one
// opened at startup.
const { watchers } = vi.hoisted(() => ({
  watchers: [] as {
    callback: (eventType: 'change' | 'rename', filename: string) => void;
    close: ReturnType<typeof vi.fn>;
    target: string;
    watcher: EventEmitter;
  }[]
}));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  const { EventEmitter } = await import('node:events');
  return {
    ...actual,
    watch: (target: string, _options: unknown, callback: (typeof watchers)[number]['callback']) => {
      const close = vi.fn();
      const watcher = Object.assign(new EventEmitter(), { close });
      watchers.push({ callback, close, target, watcher });
      return watcher;
    }
  };
});

// `bundle` is wrapped, not replaced: every test still runs the real bundler, and one test can make it
// reject with a non-Error value, which no real instrument source provokes.
vi.mock('@opendatacapture/instrument-bundler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@opendatacapture/instrument-bundler')>();
  return { ...actual, bundle: vi.fn(actual.bundle) };
});

import { bundle } from '@opendatacapture/instrument-bundler';
import { decodeBase64ToUnicode } from '@opendatacapture/runtime-internal';
import { MANIFEST_FILENAME } from '@opendatacapture/runtime-meta';

import { Server } from '../server';

// `renderPage` reads its client bundle from a built `client.js` next to the compiled `server.js`,
// which does not exist under this (unbuilt, TS-run-directly) test environment. Every other
// `fs.promises.readFile` call — the real instrument sources `InstrumentLoader` reads off disk —
// is left to hit the real filesystem, so this is a real bundling/serving cycle end to end.
const originalReadFile = fs.promises.readFile.bind(fs.promises);

function stubClientBundle() {
  vi.spyOn(fs.promises, 'readFile').mockImplementation(((filepath: any, ...rest: any[]) => {
    if (typeof filepath === 'string' && filepath.endsWith('client.js')) {
      return Promise.resolve('/* stub client bundle */');
    }
    return originalReadFile(filepath, ...(rest as [any]));
  }) as typeof fs.promises.readFile);
}

// `Server.start` never rejects on `EADDRINUSE` (the error is emitted, not passed to the listen
// callback), so a port that happens to be taken hangs the test until it times out. Asking the OS
// for a free port avoids the collisions a random pick from a fixed range runs into on shared CI.
function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

let tmpDir: string;
let port: number;

const tmpDirs: string[] = [];

const FORM_SOURCE = `export default {
  content: {},
  details: { title: 'Stub Form' },
  kind: 'FORM',
  language: 'en',
  measures: {}
};`;

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function withServer(mode: 'all' | 'single', run: () => Promise<void>, verbose = false) {
  const server = await Server.create({ mode, port, target: tmpDir, verbose });
  await server.start();
  try {
    await run();
  } finally {
    await server.stop();
  }
}

function spyOnLogs(method: 'error' | 'log') {
  const spy = vi.spyOn(console, method).mockImplementation(() => undefined);
  return {
    some: (pattern: RegExp) => spy.mock.calls.some(([message]) => typeof message === 'string' && pattern.test(message))
  };
}

/** Holds the next read of an instrument source, once it has the content, until `release` is called. */
function holdNextSourceRead() {
  const held = Promise.withResolvers<void>();
  const hasRead = Promise.withResolvers<void>();
  vi.mocked(fs.promises.readFile).mockImplementationOnce(async (...args: Parameters<typeof originalReadFile>) => {
    const content = await originalReadFile(...args);
    hasRead.resolve();
    await held.promise;
    return content;
  });
  return { hasRead: hasRead.promise, release: held.resolve };
}

function findOpenWatcher(directory: string) {
  return watchers.findLast(({ target }) => target === directory)!;
}

function extractEncodedBundle(html: string) {
  const encodedBundle = /"encodedBundle":"([^"]+)"/.exec(html)?.[1];
  if (!encodedBundle) {
    throw new Error('The page carries no encoded bundle');
  }
  return decodeBase64ToUnicode(encodedBundle);
}

describe('Server', () => {
  beforeAll(() => {
    vi.stubGlobal('__TAILWIND_STYLES__', btoa('body{}'));
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    for (const dir of tmpDirs) {
      fs.rmSync(dir, { force: true, recursive: true });
    }
  });

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-instrument-server-'));
    tmpDirs.push(tmpDir);
    port = await getFreePort();
    stubClientBundle();
    watchers.length = 0;
    vi.mocked(bundle).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('single mode', () => {
    it('should serve the compiled instrument at the root path', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const server = await Server.create({ mode: 'single', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const res = await fetch(`http://localhost:${port}/`);
        expect(res.status).toBe(200);
        const html = await res.text();
        expect(html).toContain('Open Data Capture');
        expect(html).toContain('id="root"');
      } finally {
        await server.stop();
      }
    });

    it('should rebuild the bundle when the watched directory reports a change', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const server = await Server.create({ mode: 'single', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        // Populate the initial bundle first, then simulate the file watcher firing.
        await fetch(`http://localhost:${port}/`);
        findOpenWatcher(tmpDir).callback('change', 'index.ts');
        await vi.waitFor(() => {
          expect(
            logSpy.mock.calls.some(([message]) => typeof message === 'string' && message.includes('rebuilding'))
          ).toBe(true);
        });
      } finally {
        logSpy.mockRestore();
        await server.stop();
      }
    });

    it('should close the file watcher on stop, so a stopped server leaks no watch handle', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const server = await Server.create({ mode: 'single', port, target: tmpDir, verbose: false });
      await server.start();
      expect(watchers).toHaveLength(1);
      await server.stop();
      expect(watchers[0]!.close).toHaveBeenCalledOnce();
    });

    it('should reject a non-GET request with 405', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const server = await Server.create({ mode: 'single', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const res = await fetch(`http://localhost:${port}/`, { method: 'POST' });
        expect(res.status).toBe(405);
      } finally {
        await server.stop();
      }
    });

    it('should 404 an unknown path', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const server = await Server.create({ mode: 'single', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const res = await fetch(`http://localhost:${port}/nowhere`);
        expect(res.status).toBe(404);
      } finally {
        await server.stop();
      }
    });

    it('should 404 an unresolvable runtime asset', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const server = await Server.create({ mode: 'single', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const res = await fetch(`http://localhost:${port}/runtime/v1/does-not-exist.js`);
        expect(res.status).toBe(404);
      } finally {
        await server.stop();
      }
    });

    it('should reuse the compiled bundle on a repeat request, so serving a page does not rebuild it', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      await withServer('single', async () => {
        await fetch(`http://localhost:${port}/`);
        await fetch(`http://localhost:${port}/`);
      });
      expect(bundle).toHaveBeenCalledOnce();
    });

    it('should inline an imported image as a data URL, so binary assets survive bundling', async () => {
      fs.writeFileSync(path.join(tmpDir, 'logo.png'), Buffer.from(PNG_BASE64, 'base64'));
      fs.writeFileSync(
        path.join(tmpDir, 'index.ts'),
        FORM_SOURCE.replace('export default {', "import logo from './logo.png';\nexport default {\n  logo,")
      );
      await withServer('single', async () => {
        const res = await fetch(`http://localhost:${port}/`);
        expect(extractEncodedBundle(await res.text())).toContain(`data:image/png;base64,${PNG_BASE64}`);
      });
    });

    it('should log how long the build took in verbose mode', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const logs = spyOnLogs('log');
      await withServer(
        'single',
        async () => {
          await fetch(`http://localhost:${port}/`);
        },
        true
      );
      expect(logs.some(/Bundle ready \(\d+ms\)/)).toBe(true);
    });

    it('should report 503 and log the failure when the instrument does not compile', async () => {
      const errors = spyOnLogs('error');
      await withServer('single', async () => {
        const res = await fetch(`http://localhost:${port}/`);
        expect(res.status).toBe(503);
      });
      expect(errors.some(/Failed to compile instrument/)).toBe(true);
    });

    it('should log a non-Error bundler rejection as-is, so an odd failure is still reported', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      vi.mocked(bundle).mockRejectedValueOnce('plain failure');
      const errors = spyOnLogs('error');
      await withServer('single', async () => {
        await fetch(`http://localhost:${port}/`);
      });
      expect(errors.some(/plain failure/)).toBe(true);
    });

    it('should serve the runtime manifest, so instruments can resolve runtime imports', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      await withServer('single', async () => {
        const res = await fetch(`http://localhost:${port}/runtime/v1/${MANIFEST_FILENAME}`);
        expect(res.headers.get('content-type')).toBe('application/json');
        expect(await res.json()).toMatchObject({ sources: expect.any(Array) });
      });
    });

    it('should answer 500 and keep serving when handling a request fails, rather than crashing', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const errors = spyOnLogs('error');
      await withServer('single', async () => {
        expect((await fetch(`http://localhost:${port}/`)).status).toBe(200);
        vi.mocked(fs.promises.readFile).mockRejectedValueOnce(new Error('client bundle unreadable'));
        expect((await fetch(`http://localhost:${port}/`)).status).toBe(500);
        expect((await fetch(`http://localhost:${port}/`)).status).toBe(200);
      });
      expect(errors.some(/client bundle unreadable/)).toBe(true);
      expect(errors.some(/Failed to handle GET \//)).toBe(true);
    });

    it('should log a watcher error and rebuild on the next request, rather than crashing', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const errors = spyOnLogs('error');
      await withServer('single', async () => {
        await fetch(`http://localhost:${port}/`);
        expect(bundle).toHaveBeenCalledOnce();
        findOpenWatcher(tmpDir).watcher.emit('error', new Error('EPERM: operation not permitted, watch'));
        expect(errors.some(/Stopped watching instrument for changes/)).toBe(true);
        expect((await fetch(`http://localhost:${port}/`)).status).toBe(200);
        expect(bundle).toHaveBeenCalledTimes(2);
      });
    });

    it('should serve the newest edit when the build before it finishes last', async () => {
      const filepath = path.join(tmpDir, 'index.ts');
      fs.writeFileSync(filepath, FORM_SOURCE);
      const logs = spyOnLogs('log');
      await withServer('single', async () => {
        const { hasRead, release } = holdNextSourceRead();
        const waiting = fetch(`http://localhost:${port}/`);
        await hasRead;
        fs.writeFileSync(filepath, FORM_SOURCE.replace('Stub Form', 'Edited Form'));
        findOpenWatcher(tmpDir).callback('change', 'index.ts');
        await vi.waitFor(() => {
          expect(logs.some(/Bundle ready/)).toBe(true);
        });
        release();
        expect(extractEncodedBundle(await (await waiting).text())).toContain('Edited Form');
        const next = await fetch(`http://localhost:${port}/`);
        expect(extractEncodedBundle(await next.text())).toContain('Edited Form');
      });
    });

    it('should keep a request waiting for the newest edit when the build before it finishes first', async () => {
      const filepath = path.join(tmpDir, 'index.ts');
      fs.writeFileSync(filepath, FORM_SOURCE);
      await withServer('single', async () => {
        const older = holdNextSourceRead();
        const waiting = fetch(`http://localhost:${port}/`);
        await older.hasRead;
        fs.writeFileSync(filepath, FORM_SOURCE.replace('Stub Form', 'Edited Form'));
        const newer = holdNextSourceRead();
        findOpenWatcher(tmpDir).callback('change', 'index.ts');
        await newer.hasRead;
        older.release();
        await vi.waitFor(() => {
          expect(bundle).toHaveBeenCalledOnce();
        });
        newer.release();
        expect(extractEncodedBundle(await (await waiting).text())).toContain('Edited Form');
      });
    });

    it('should not cache a build that was still running when its watcher failed, as later edits would go unseen', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      spyOnLogs('error');
      await withServer('single', async () => {
        const { hasRead, release } = holdNextSourceRead();
        const waiting = fetch(`http://localhost:${port}/`);
        await hasRead;
        findOpenWatcher(tmpDir).watcher.emit('error', new Error('EPERM: operation not permitted, watch'));
        release();
        await waiting;
        expect((await fetch(`http://localhost:${port}/`)).status).toBe(200);
        expect(bundle).toHaveBeenCalledTimes(2);
      });
    });

    it('should reject a second stop, since the http server is no longer running', async () => {
      fs.writeFileSync(path.join(tmpDir, 'index.ts'), FORM_SOURCE);
      const server = await Server.create({ mode: 'single', port, target: tmpDir, verbose: false });
      await server.start();
      await server.stop();
      await expect(server.stop()).rejects.toThrow('Server is not running');
    });
  });

  describe('all mode', () => {
    it('should list discovered instruments on the index page and serve each one', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms', 'happiness'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'forms', 'happiness', 'index.ts'), FORM_SOURCE);
      const server = await Server.create({ mode: 'all', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const indexRes = await fetch(`http://localhost:${port}/`);
        expect(indexRes.status).toBe(200);
        expect(await indexRes.text()).toContain('happiness');

        const instrumentRes = await fetch(`http://localhost:${port}/forms/happiness`);
        expect(instrumentRes.status).toBe(200);
        const instrumentHtml = await instrumentRes.text();
        expect(instrumentHtml).toContain('>forms<');
        expect(instrumentHtml).toContain('>happiness<');
      } finally {
        await server.stop();
      }
    });

    it("should close every discovered instrument's file watcher on stop", async () => {
      for (const name of ['happiness', 'sadness']) {
        fs.mkdirSync(path.join(tmpDir, 'forms', name), { recursive: true });
        fs.writeFileSync(path.join(tmpDir, 'forms', name, 'index.ts'), FORM_SOURCE);
      }
      const server = await Server.create({ mode: 'all', port, target: tmpDir, verbose: false });
      await server.start();
      expect(watchers).toHaveLength(2);
      await server.stop();
      for (const { close } of watchers) {
        expect(close).toHaveBeenCalledOnce();
      }
    });

    it('should 404 an instrument that was never discovered', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms'), { recursive: true });
      const server = await Server.create({ mode: 'all', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const res = await fetch(`http://localhost:${port}/forms/missing`);
        expect(res.status).toBe(404);
      } finally {
        await server.stop();
      }
    });

    it('should reject a non-GET request with 405', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms'), { recursive: true });
      const server = await Server.create({ mode: 'all', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const res = await fetch(`http://localhost:${port}/`, { method: 'POST' });
        expect(res.status).toBe(405);
      } finally {
        await server.stop();
      }
    });

    it('should 404 a path matching neither the index, an instrument, nor a runtime asset', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms'), { recursive: true });
      const server = await Server.create({ mode: 'all', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const res = await fetch(`http://localhost:${port}/nowhere`);
        expect(res.status).toBe(404);
      } finally {
        await server.stop();
      }
    });

    it('should 404 an unresolvable runtime asset', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms'), { recursive: true });
      const server = await Server.create({ mode: 'all', port, target: tmpDir, verbose: false });
      await server.start();
      try {
        const res = await fetch(`http://localhost:${port}/runtime/v1/does-not-exist.js`);
        expect(res.status).toBe(404);
      } finally {
        await server.stop();
      }
    });

    it('should ignore a loose file under a kind directory, so only instrument directories are listed', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms', 'happiness'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'forms', 'happiness', 'index.ts'), FORM_SOURCE);
      fs.writeFileSync(path.join(tmpDir, 'forms', 'NOTES.md'), '# notes');
      await withServer('all', async () => {
        const html = await (await fetch(`http://localhost:${port}/`)).text();
        expect(html).toContain('/forms/happiness');
        expect(html).not.toContain('NOTES');
      });
    });

    it('should 404 an instrument that fails to compile and log its key', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms', 'broken'), { recursive: true });
      const errors = spyOnLogs('error');
      await withServer('all', async () => {
        const res = await fetch(`http://localhost:${port}/forms/broken`);
        expect(res.status).toBe(404);
        expect(await res.text()).toContain('Failed to Compile (See Console)');
      });
      expect(errors.some(/Failed to compile forms\/broken/)).toBe(true);
    });

    it('should log each request with its status in verbose mode', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms'), { recursive: true });
      const logs = spyOnLogs('log');
      await withServer(
        'all',
        async () => {
          await fetch(`http://localhost:${port}/nowhere`);
          await vi.waitFor(() => {
            expect(logs.some(/GET \/nowhere 404/)).toBe(true);
          });
        },
        true
      );
    });

    it('should serve the runtime manifest, so instruments can resolve runtime imports', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms'), { recursive: true });
      await withServer('all', async () => {
        const res = await fetch(`http://localhost:${port}/runtime/v1/${MANIFEST_FILENAME}`);
        expect(res.headers.get('content-type')).toBe('application/json');
        expect(await res.json()).toMatchObject({ sources: expect.any(Array) });
      });
    });

    it('should keep serving other instruments after an instrument directory is deleted, so a rebuild failure does not kill the server', async () => {
      for (const name of ['FOO', 'BAR']) {
        fs.mkdirSync(path.join(tmpDir, 'forms', name), { recursive: true });
        fs.writeFileSync(path.join(tmpDir, 'forms', name, 'index.ts'), FORM_SOURCE);
      }
      const errors = spyOnLogs('error');
      await withServer('all', async () => {
        expect((await fetch(`http://localhost:${port}/forms/FOO`)).status).toBe(200);
        expect((await fetch(`http://localhost:${port}/forms/BAR`)).status).toBe(200);
        const barDir = path.join(tmpDir, 'forms', 'BAR');
        fs.rmSync(barDir, { force: true, recursive: true });
        findOpenWatcher(barDir).callback('rename', 'index.ts');
        await vi.waitFor(() => {
          expect(errors.some(/Failed to compile forms\/BAR/)).toBe(true);
        });
        expect((await fetch(`http://localhost:${port}/forms/FOO`)).status).toBe(200);
        expect((await fetch(`http://localhost:${port}/forms/BAR`)).status).toBe(404);
      });
    });

    it('should 404 a deleted instrument although a build that read it before finishes last', async () => {
      const directory = path.join(tmpDir, 'forms', 'happiness');
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, 'index.ts'), FORM_SOURCE);
      const errors = spyOnLogs('error');
      await withServer('all', async () => {
        const { hasRead, release } = holdNextSourceRead();
        const waiting = fetch(`http://localhost:${port}/forms/happiness`);
        await hasRead;
        fs.rmSync(directory, { recursive: true });
        findOpenWatcher(directory).callback('rename', 'index.ts');
        await vi.waitFor(() => {
          expect(errors.some(/Failed to compile forms\/happiness/)).toBe(true);
        });
        release();
        await waiting;
        expect((await fetch(`http://localhost:${port}/forms/happiness`)).status).toBe(404);
      });
    });

    it('should watch a directory again once it is recreated, so later edits are not ignored', async () => {
      const directory = path.join(tmpDir, 'forms', 'happiness');
      const writeInstrument = () => {
        fs.mkdirSync(directory, { recursive: true });
        fs.writeFileSync(path.join(directory, 'index.ts'), FORM_SOURCE);
      };
      writeInstrument();
      const errors = spyOnLogs('error');
      await withServer('all', async () => {
        await fetch(`http://localhost:${port}/forms/happiness`);
        const deletedWatcher = findOpenWatcher(directory);
        fs.rmSync(directory, { recursive: true });
        deletedWatcher.callback('rename', 'index.ts');
        await vi.waitFor(() => {
          expect(errors.some(/Failed to compile forms\/happiness/)).toBe(true);
        });
        writeInstrument();
        expect((await fetch(`http://localhost:${port}/forms/happiness`)).status).toBe(200);
        expect(deletedWatcher.close).toHaveBeenCalledOnce();
        expect(findOpenWatcher(directory).close).not.toHaveBeenCalled();
      });
    });

    it('should watch the new directory when an instrument is replaced by another at the same path', async () => {
      const directory = path.join(tmpDir, 'forms', 'happiness');
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, 'index.ts'), FORM_SOURCE);
      await withServer('all', async () => {
        await fetch(`http://localhost:${port}/forms/happiness`);
        const replacedWatcher = findOpenWatcher(directory);
        // Linux names the directory itself in the event for its deletion or renaming.
        replacedWatcher.callback('rename', 'happiness');
        expect((await fetch(`http://localhost:${port}/forms/happiness`)).status).toBe(200);
        expect(replacedWatcher.close).toHaveBeenCalledOnce();
        expect(findOpenWatcher(directory).close).not.toHaveBeenCalled();
      });
    });

    it.each([
      { name: 'the index page', pathname: '/' },
      { name: 'an instrument page', pathname: '/forms/happiness' }
    ])('should answer 500 and keep serving when rendering $name fails, rather than crashing', async ({ pathname }) => {
      fs.mkdirSync(path.join(tmpDir, 'forms', 'happiness'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'forms', 'happiness', 'index.ts'), FORM_SOURCE);
      const errors = spyOnLogs('error');
      await withServer('all', async () => {
        // The first request caches the instrument's bundle, so the next file read is the client bundle's.
        expect((await fetch(`http://localhost:${port}${pathname}`)).status).toBe(200);
        vi.mocked(fs.promises.readFile).mockRejectedValueOnce(new Error('client bundle unreadable'));
        expect((await fetch(`http://localhost:${port}${pathname}`)).status).toBe(500);
        expect((await fetch(`http://localhost:${port}${pathname}`)).status).toBe(200);
      });
      expect(errors.some(/client bundle unreadable/)).toBe(true);
    });

    it('should keep serving after a URL with a malformed percent-escape, rather than crashing', async () => {
      fs.mkdirSync(path.join(tmpDir, 'forms'), { recursive: true });
      const errors = spyOnLogs('error');
      await withServer('all', async () => {
        expect((await fetch(`http://localhost:${port}/forms/%E0%A4%A`)).status).toBe(500);
        expect((await fetch(`http://localhost:${port}/`)).status).toBe(200);
      });
      expect(errors.some(/Failed to handle GET \/forms\/%E0%A4%A/)).toBe(true);
    });
  });
});
