import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (event: unknown) => void;

type MessageEventOptions = {
  data?: unknown;
  iframeId?: string;
};

type FetchEventOptions = {
  clientId?: string;
  method?: string;
  mode?: string;
};

const ASSET_PATH_PREFIX = '/runtime/v1/@opendatacapture/runtime-internal/interactive';

const listeners = new Map<string, Listener>();

const openClients = new Map<string, { id: string; url: string }>();

const worker = {
  addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  clients: {
    claim: vi.fn(() => Promise.resolve()),
    get: (id: string) => Promise.resolve(openClients.get(id)),
    matchAll: vi.fn(() => Promise.resolve([...openClients.values()]))
  },
  skipWaiting: vi.fn()
};

/** The parts of the browser's `CacheStorage` that the worker uses, which Node does not provide */
class FakeCacheStorage {
  put = vi.fn((_pathname: string, _response: Response) => Promise.resolve());

  readonly #caches = new Map<string, Map<string, Response>>();

  delete(cacheName: string) {
    return Promise.resolve(this.#caches.delete(cacheName));
  }

  keys() {
    return Promise.resolve([...this.#caches.keys()]);
  }

  match(pathname: string, { cacheName }: { cacheName?: string }) {
    const searched = cacheName === undefined ? [...this.#caches.values()] : [this.#caches.get(cacheName)];
    return Promise.resolve(
      searched
        .find((cache) => cache?.has(pathname))
        ?.get(pathname)
        ?.clone()
    );
  }

  open(cacheName: string) {
    const cache = this.#caches.get(cacheName) ?? new Map<string, Response>();
    this.#caches.set(cacheName, cache);
    return Promise.resolve({
      put: async (pathname: string, response: Response) => {
        await this.put(pathname, response);
        cache.set(pathname, response);
      }
    });
  }
}

let cacheStorage: FakeCacheStorage;

function dispatch(type: string, event: unknown) {
  const listener = listeners.get(type);
  if (!listener) {
    throw new Error(`No listener registered for '${type}'`);
  }
  listener(event);
}

function openIframe(id: string) {
  openClients.set(id, { id, url: `http://localhost${ASSET_PATH_PREFIX}/iframe.html` });
}

/** Dispatches a message event and returns what it posts back on the port, along with when its work ends. */
function sendMessage({ data, iframeId = 'iframe' }: MessageEventOptions) {
  const postMessage = vi.fn();
  const waitUntil = vi.fn<(work: Promise<unknown>) => void>();
  dispatch('message', { data, ports: [{ postMessage }], source: { id: iframeId }, waitUntil });
  return { finished: waitUntil.mock.lastCall?.[0], postMessage };
}

async function loadStaticAssets(staticAssets: { [key: string]: string }, iframeId?: string) {
  const { finished, postMessage } = sendMessage({ data: { staticAssets, type: 'STATIC_ASSETS' }, iframeId });
  await finished;
  return postMessage;
}

function dispatchFetch(
  pathname: string,
  { clientId = 'iframe', method = 'GET', mode = 'cors' }: FetchEventOptions = {}
) {
  const respondWith = vi.fn<(response: Promise<Response>) => void>();
  dispatch('fetch', { clientId, request: { method, mode, url: `http://localhost${pathname}` }, respondWith });
  return respondWith;
}

function fetchAsset(pathname: string, options?: FetchEventOptions) {
  return dispatchFetch(pathname, options).mock.lastCall?.[0];
}

/** Stands in for the server, which the worker reaches with the request itself; a data URL is still decoded. */
function stubServer() {
  const decodeDataUrl = globalThis.fetch;
  const server = vi.fn((_request: { url: string }) => Promise.resolve(new Response('from the server')));
  vi.stubGlobal('fetch', (input: string | { url: string }) => {
    return typeof input === 'string' ? decodeDataUrl(input) : server(input);
  });
  return server;
}

describe('worker', () => {
  beforeEach(async () => {
    listeners.clear();
    openClients.clear();
    openIframe('iframe');
    cacheStorage = new FakeCacheStorage();
    vi.resetModules();
    vi.stubGlobal('self', worker);
    vi.stubGlobal('caches', cacheStorage);
    await import('../worker.js');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('lifecycle', () => {
    it('should skip waiting on install, so a new worker takes over without a reload', () => {
      dispatch('install', {});
      expect(worker.skipWaiting).toHaveBeenCalledOnce();
    });

    it('should claim all clients on activate, so the current page is controlled immediately', () => {
      const waitUntil = vi.fn();
      dispatch('activate', { waitUntil });
      expect(worker.clients.claim).toHaveBeenCalledOnce();
      expect(waitUntil).toHaveBeenCalledWith(worker.clients.claim.mock.results[0]?.value);
    });
  });

  describe('message', () => {
    it('should acknowledge received static assets on the transferred port', async () => {
      const postMessage = await loadStaticAssets({});
      expect(postMessage).toHaveBeenCalledExactlyOnceWith({ isDurable: true, type: 'STATIC_ASSETS_READY' });
    });

    it('should acknowledge only after every asset is stored, so the instrument never renders ahead of them', async () => {
      const write = Promise.withResolvers<void>();
      cacheStorage.put.mockReturnValueOnce(write.promise);
      const { finished, postMessage } = sendMessage({
        data: { staticAssets: { '/a.txt': 'data:text/plain,a' }, type: 'STATIC_ASSETS' }
      });
      await vi.waitFor(() => expect(cacheStorage.put).toHaveBeenCalled());
      expect(postMessage).not.toHaveBeenCalled();
      write.resolve();
      await finished;
      expect(postMessage).toHaveBeenCalledExactlyOnceWith({ isDurable: true, type: 'STATIC_ASSETS_READY' });
    });

    it('should report on the port when the assets cannot be stored, so the iframe does not wait forever', async () => {
      cacheStorage.put.mockRejectedValueOnce(new Error('Quota exceeded'));
      const postMessage = await loadStaticAssets({ '/a.txt': 'data:text/plain,a' });
      expect(postMessage).toHaveBeenCalledExactlyOnceWith({
        message: 'Error: Quota exceeded',
        type: 'STATIC_ASSETS_ERROR'
      });
    });

    it('should delete the assets of iframes that are gone, so they do not accumulate on the device', async () => {
      await caches.open('unrelated');
      await loadStaticAssets({ '/a.txt': 'data:text/plain,a' });
      openClients.delete('iframe');
      openIframe('other-iframe');
      await loadStaticAssets({ '/b.txt': 'data:text/plain,b' }, 'other-iframe');
      expect(await caches.keys()).toEqual(['unrelated', 'static-assets:other-iframe']);
    });

    it('should take control of an iframe that registers, which may have opened too late to be claimed on activate', async () => {
      const postMessage = await loadStaticAssets({});
      expect(worker.clients.claim).toHaveBeenCalledOnce();
      expect(worker.clients.claim).toHaveBeenCalledBefore(postMessage);
    });

    it('should ignore messages of another type, so unrelated messages register no assets', async () => {
      const { finished, postMessage } = sendMessage({ data: { staticAssets: { '/a.txt': 'data:text/plain,a' } } });
      expect(finished).toBeUndefined();
      expect(postMessage).not.toHaveBeenCalled();
      expect(await caches.keys()).toEqual([]);
    });
  });

  describe('fetch', () => {
    it('should respond to a registered base64 image with its decoded bytes', async () => {
      await loadStaticAssets({ '/images/foo.png': `data:image/png;base64,${btoa('PNG')}` });
      const response = await fetchAsset('/images/foo.png');
      expect(response?.headers.get('Content-Type')).toBe('image/png');
      expect(await response?.text()).toBe('PNG');
    });

    it('should respond to a registered plain text asset with its URI-decoded content', async () => {
      await loadStaticAssets({ '/hello.txt': 'data:text/plain,Hello%20World' });
      const response = await fetchAsset('/hello.txt');
      expect(response?.headers.get('Content-Type')).toBe('text/plain');
      expect(await response?.text()).toBe('Hello World');
    });

    it('should serve every data URL the bundler emits, so svg, mp3 and mp4 static assets load', async () => {
      // esbuild 0.28 emits SVG as percent-encoded text that escapes '#' but leaves a bare '%' as is
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="100%" fill="#f00"/></svg>';
      const svgDataUrl = `data:image/svg+xml,${svg.replace('#', '%23')}`;
      const mp3 = String.fromCharCode(0xff, 0xfb, 0x90, 0x44, 0x00);
      const mp4 = `${String.fromCharCode(0x00, 0x00, 0x00, 0x18)}ftypisom`;
      await loadStaticAssets({
        '/clip.mp4': `data:application/octet-stream;base64,${btoa(mp4)}`,
        '/icon.svg': svgDataUrl,
        '/tone.mp3': `data:audio/mpeg;base64,${btoa(mp3)}`,
        '/video.mp4': `data:video/mp4;base64,${btoa(mp4)}`
      });
      const bytesOf = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

      const svgResponse = await fetchAsset('/icon.svg');
      expect(svgResponse?.headers.get('Content-Type')).toBe('image/svg+xml');
      expect(await svgResponse?.text()).toBe(svg);

      const mp3Response = await fetchAsset('/tone.mp3');
      expect(mp3Response?.headers.get('Content-Type')).toBe('audio/mpeg');
      expect(Array.from(new Uint8Array(await mp3Response!.arrayBuffer()))).toEqual(bytesOf(mp3));

      const mp4Response = await fetchAsset('/video.mp4');
      expect(mp4Response?.headers.get('Content-Type')).toBe('video/mp4');
      expect(Array.from(new Uint8Array(await mp4Response!.arrayBuffer()))).toEqual(bytesOf(mp4));

      const octetResponse = await fetchAsset('/clip.mp4');
      expect(octetResponse?.headers.get('Content-Type')).toBe('application/octet-stream');
      expect(Array.from(new Uint8Array(await octetResponse!.arrayBuffer()))).toEqual(bytesOf(mp4));
    });

    it('should strip the served runtime prefix, so assets resolve relative to the iframe', async () => {
      await loadStaticAssets({ '/hello.txt': 'data:text/plain,hi' });
      const response = await fetchAsset(`${ASSET_PATH_PREFIX}/hello.txt`);
      expect(await response?.text()).toBe('hi');
    });

    it('should still serve registered assets after the browser stops the idle worker and starts a new one', async () => {
      await loadStaticAssets({ '/hello.txt': 'data:text/plain,hi' });
      vi.resetModules();
      listeners.clear();
      await import('../worker.js');
      const response = await fetchAsset('/hello.txt');
      expect(await response?.text()).toBe('hi');
    });

    it('should pass requests for unregistered paths on to the server', async () => {
      const server = stubServer();
      await loadStaticAssets({ '/hello.txt': 'data:text/plain,hi' });
      const response = await fetchAsset('/other.txt');
      expect(await response?.text()).toBe('from the server');
      expect(server).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ url: 'http://localhost/other.txt' }));
    });

    it('should serve each iframe only the assets it registered, so a second tab cannot replace them', async () => {
      stubServer();
      openIframe('other-iframe');
      await loadStaticAssets({ '/a.txt': 'data:text/plain,first' });
      await loadStaticAssets({ '/a.txt': 'data:text/plain,second', '/b.txt': 'data:text/plain,b' }, 'other-iframe');
      expect(await (await fetchAsset('/a.txt'))?.text()).toBe('first');
      expect(await (await fetchAsset('/a.txt', { clientId: 'other-iframe' }))?.text()).toBe('second');
      expect(await (await fetchAsset('/b.txt'))?.text()).toBe('from the server');
    });

    it.each([
      ['a worker the instrument created', { clientId: 'blob-worker' }],
      ['a page the instrument opens', { clientId: '' }]
    ])('should serve %s, although its requests do not carry the id of the iframe', async (_, options) => {
      openClients.set('blob-worker', { id: 'blob-worker', url: 'blob:http://localhost/5a1f' });
      await loadStaticAssets({ '/hello.txt': 'data:text/plain,hi' });
      const response = await fetchAsset('/hello.txt', options);
      expect(await response?.text()).toBe('hi');
    });

    it('should serve a page an instrument opens from the instrument opened last, when two have the same path', async () => {
      openIframe('other-iframe');
      await loadStaticAssets({ '/a.txt': 'data:text/plain,first' });
      await loadStaticAssets({ '/a.txt': 'data:text/plain,last' }, 'other-iframe');
      const response = await fetchAsset('/a.txt', { clientId: '' });
      expect(await response?.text()).toBe('last');
    });

    it('should pass a request for a page on to the server when only an instrument registered earlier has the path', async () => {
      stubServer();
      openIframe('other-iframe');
      await loadStaticAssets({ '/first.txt': 'data:text/plain,first' });
      await loadStaticAssets({ '/a.txt': 'data:text/plain,last' }, 'other-iframe');
      const response = await fetchAsset('/first.txt', { clientId: '' });
      expect(await response?.text()).toBe('from the server');
    });

    it('should serve a page from the instrument that registered last, even if it had registered before, as after a restore', async () => {
      openIframe('other-iframe');
      await loadStaticAssets({ '/a.txt': 'data:text/plain,restored' });
      await loadStaticAssets({ '/a.txt': 'data:text/plain,other' }, 'other-iframe');
      await loadStaticAssets({ '/a.txt': 'data:text/plain,restored' });
      vi.resetModules();
      listeners.clear();
      await import('../worker.js');
      const response = await fetchAsset('/a.txt', { clientId: '' });
      expect(await response?.text()).toBe('restored');
    });

    it('should not serve a page from an instrument that is closed, although it registered last', async () => {
      openIframe('other-iframe');
      await loadStaticAssets({ '/a.txt': 'data:text/plain,open' });
      await loadStaticAssets({ '/a.txt': 'data:text/plain,closed' }, 'other-iframe');
      openClients.delete('other-iframe');
      const response = await fetchAsset('/a.txt', { clientId: '' });
      expect(await response?.text()).toBe('open');
    });

    it.each([
      ['the iframe', 'iframe'],
      ['a page it opens', '']
    ])(
      'should hold a request from %s until its assets are stored, as when a restored page stores them again',
      async (_, clientId) => {
        const server = stubServer();
        const write = Promise.withResolvers<void>();
        cacheStorage.put.mockReturnValueOnce(write.promise);
        const { finished } = sendMessage({
          data: { staticAssets: { '/a.txt': 'data:text/plain,a' }, type: 'STATIC_ASSETS' }
        });
        const response = fetchAsset('/a.txt', { clientId });
        await vi.waitFor(() => expect(cacheStorage.put).toHaveBeenCalled());
        write.resolve();
        await finished;
        expect(await (await response)?.text()).toBe('a');
        expect(server).not.toHaveBeenCalled();
      }
    );

    it('should respond to a HEAD request, which a script can use to check that an asset exists', async () => {
      await loadStaticAssets({ '/hello.txt': 'data:text/plain,hi' });
      const response = await fetchAsset('/hello.txt', { method: 'HEAD' });
      expect(response?.headers.get('Content-Type')).toBe('text/plain');
    });

    it('should leave the iframe document and requests that send data to the browser', () => {
      const navigation = { clientId: '', mode: 'navigate' };
      expect(dispatchFetch(`${ASSET_PATH_PREFIX}/iframe.html`, navigation)).not.toHaveBeenCalled();
      expect(dispatchFetch('/hello.txt', { method: 'POST' })).not.toHaveBeenCalled();
    });

    it.each(['/iframe.html', `${ASSET_PATH_PREFIX}/iframe.html`])(
      'should serve an asset an instrument fetches from %s, although the page it runs in has that name',
      async (pathname) => {
        await loadStaticAssets({ '/iframe.html': 'data:text/html,asset' });
        const response = await fetchAsset(pathname);
        expect(await response?.text()).toBe('asset');
      }
    );

    it('should keep the assets of two instruments that register at once, and the order in which they did', async () => {
      const firstClientList = Promise.withResolvers<{ id: string; url: string }[]>();
      const clientsBeforeSecond = [...openClients.values()];
      worker.clients.matchAll.mockReturnValueOnce(firstClientList.promise);
      const first = loadStaticAssets({ '/a.txt': 'data:text/plain,first' });
      openIframe('other-iframe');
      const second = loadStaticAssets({ '/a.txt': 'data:text/plain,second' }, 'other-iframe');
      // Whatever the second registration can do before the first one goes on, it does here.
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
      firstClientList.resolve(clientsBeforeSecond);
      await Promise.all([first, second]);
      expect(await (await fetchAsset('/a.txt'))?.text()).toBe('first');
      expect(await (await fetchAsset('/a.txt', { clientId: 'other-iframe' }))?.text()).toBe('second');
      expect(await (await fetchAsset('/a.txt', { clientId: '' }))?.text()).toBe('second');
    });

    it('should fail only the request for an asset that is not a data URL, so the instrument still runs', async () => {
      const postMessage = await loadStaticAssets({
        '/foo.png': 'https://example.com/foo.png',
        '/hello.txt': 'data:text/plain,hi'
      });
      expect(postMessage).toHaveBeenCalledExactlyOnceWith({ isDurable: true, type: 'STATIC_ASSETS_READY' });
      const response = await fetchAsset('/foo.png');
      expect(response?.status).toBe(500);
      expect(await response?.text()).toContain('Static asset is not a data URL');
      expect(await (await fetchAsset('/hello.txt'))?.text()).toBe('hi');
    });
  });
});
