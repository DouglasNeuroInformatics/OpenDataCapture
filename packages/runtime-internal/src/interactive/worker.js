/// <reference lib="webworker" />

const INTERACTIVE_PATH = '/runtime/v1/@opendatacapture/runtime-internal/interactive';

const IFRAME_PATH = `${INTERACTIVE_PATH}/iframe.html`;

const CACHE_NAME_PREFIX = 'static-assets:';

/**
 * The latest registration of each iframe, which a request waits for. The browser does not stop the worker
 * before a registration ends, so unlike the assets this can be kept in memory.
 *
 * @type {Map<string, Promise<void>>}
 */
const registrations = new Map();

const worker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

worker.addEventListener('install', () => {
  worker.skipWaiting();
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(worker.clients.claim());
});

/**
 * Converts a data URL into a Fetch API Response object.
 *
 * Any `data:<mime>[;base64],<payload>` URL is accepted, so every form the instrument bundler emits
 * (`data:image/png;base64,…`, esbuild's percent-encoded `data:image/svg+xml,<svg …>`,
 * `data:audio/mpeg;base64,…`, `data:application/octet-stream;base64,…`) is served. Decoding is
 * delegated to `fetch`, whose `data:` URL processor follows the Fetch spec: it percent-decodes
 * leniently (a bare `%` is kept), handles `;base64` and MIME parameters, and gives the resulting
 * blob its MIME type, which `new Response(blob)` uses as the `Content-Type`.
 *
 * @param {string} dataUrl - The data URL to convert. Example: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA..." or "data:text/plain,Hello%20World"
 * @returns {Promise<Response>} A Response object representing the decoded data URL content.
 */
async function dataUrlToResponse(dataUrl) {
  if (!dataUrl.startsWith('data:')) {
    throw new Error(`Static asset is not a data URL: '${dataUrl.slice(0, 64)}'`);
  }
  const blob = await (await fetch(dataUrl)).blob();
  return new Response(blob);
}

/** @param {string} iframeId */
function getCacheName(iframeId) {
  return `${CACHE_NAME_PREFIX}${iframeId}`;
}

/** Lists the caches of static assets, in the order their iframes last registered, by whether the iframe is open */
async function listCacheNames() {
  // Read before the clients, so that a cache created in between is not taken for one whose iframe is gone.
  const cacheNames = (await caches.keys()).filter((cacheName) => cacheName.startsWith(CACHE_NAME_PREFIX));
  const clients = await worker.clients.matchAll({ includeUncontrolled: true });
  const clientCacheNames = clients.map((client) => getCacheName(client.id));
  return {
    abandoned: cacheNames.filter((cacheName) => !clientCacheNames.includes(cacheName)),
    open: cacheNames.filter((cacheName) => clientCacheNames.includes(cacheName))
  };
}

/**
 * Stores each asset under its pathname, in a cache of the iframe's own. An asset that cannot be decoded is
 * stored as an error, so that only the requests for it fail and the rest of the instrument still runs.
 *
 * @param {string} iframeId
 * @param {{ [pathname: string]: string }} staticAssets
 */
async function storeStaticAssets(iframeId, staticAssets) {
  // The worker takes control of the open iframes when it activates, and this one may have opened too late for that.
  await worker.clients.claim();
  // An iframe in the back/forward cache counts as gone, and stores its assets again on return.
  const { abandoned } = await listCacheNames();
  await Promise.all(abandoned.map((cacheName) => caches.delete(cacheName)));
  // The browser lists caches in the order they were created, so a new one puts this iframe last.
  await caches.delete(getCacheName(iframeId));
  const cache = await caches.open(getCacheName(iframeId));
  await Promise.all(
    Object.entries(staticAssets).map(async ([pathname, dataUrl]) => {
      const response = await dataUrlToResponse(dataUrl).catch((error) => new Response(String(error), { status: 500 }));
      await cache.put(pathname, response);
    })
  );
}

/**
 * An iframe is served the assets it registered and no others. A document or worker that an instrument
 * creates has a client id of its own, and a navigation has none, so nothing ties their requests to one
 * iframe. They are served from the open iframe that registered its assets last, if it has the path.
 *
 * @param {string} clientId
 * @param {string} pathname
 */
async function matchStaticAsset(clientId, pathname) {
  const client = await worker.clients.get(clientId);
  if (client && new URL(client.url).pathname === IFRAME_PATH) {
    await registrations.get(clientId);
    return caches.match(pathname, { cacheName: getCacheName(clientId) });
  }
  await Promise.all(registrations.values());
  const { open } = await listCacheNames();
  const cacheName = open.at(-1);
  return cacheName && caches.match(pathname, { cacheName });
}

worker.addEventListener('message', (event) => {
  /** @type {{ type?: 'STATIC_ASSETS', staticAssets: { [pathname: string]: string } }} */
  const data = event.data;
  if (data.type !== 'STATIC_ASSETS') {
    return;
  }
  const iframe = /** @type {WindowClient} */ (event.source);
  // One at a time, so that none deletes the cache another is creating, and the last to register is stored last.
  const registration = Promise.all(registrations.values())
    .then(() => storeStaticAssets(iframe.id, data.staticAssets))
    .then(
      () => event.ports[0]?.postMessage({ isDurable: true, type: 'STATIC_ASSETS_READY' }),
      (error) => event.ports[0]?.postMessage({ message: String(error), type: 'STATIC_ASSETS_ERROR' })
    );
  registrations.set(iframe.id, registration);
  event.waitUntil(registration);
});

worker.addEventListener('fetch', (_event) => {
  const event = /** @type {FetchEvent} */ (_event);
  let { pathname } = new URL(event.request.url);
  const isIframeNavigation = event.request.mode === 'navigate' && pathname === IFRAME_PATH;
  // if the path is something like images/foo.png, instead of /images/foo.png
  if (pathname.startsWith(INTERACTIVE_PATH)) {
    pathname = pathname.replace(INTERACTIVE_PATH, '');
  }
  if (!['GET', 'HEAD'].includes(event.request.method) || isIframeNavigation) {
    return;
  }
  event.respondWith(matchStaticAsset(event.clientId, pathname).then((asset) => asset || fetch(event.request)));
});
