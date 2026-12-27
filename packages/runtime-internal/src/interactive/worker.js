/// <reference lib="webworker" />

const INTERACTIVE_PATH = '/runtime/v1/@opendatacapture/runtime-internal/interactive';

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

/** Lists the caches of the iframes that are open, in the order they last registered their assets */
async function getOpenCacheNames() {
  const clients = await worker.clients.matchAll({ includeUncontrolled: true });
  const clientCacheNames = clients.map((client) => getCacheName(client.id));
  return (await caches.keys()).filter((cacheName) => clientCacheNames.includes(cacheName));
}

/** Deletes the assets of every iframe that is gone. One in the back/forward cache stores its own again on return. */
async function deleteAbandonedCaches() {
  const openCacheNames = await getOpenCacheNames();
  const abandonedCacheNames = (await caches.keys()).filter((cacheName) => {
    return cacheName.startsWith(CACHE_NAME_PREFIX) && !openCacheNames.includes(cacheName);
  });
  await Promise.all(abandonedCacheNames.map((cacheName) => caches.delete(cacheName)));
}

/**
 * Stores each asset under its pathname, in a cache of the iframe's own. An asset that cannot be decoded is
 * stored as an error, so that only the requests for it fail and the rest of the instrument still runs.
 *
 * @param {string} iframeId
 * @param {{ [pathname: string]: string }} staticAssets
 */
async function storeStaticAssets(iframeId, staticAssets) {
  await deleteAbandonedCaches();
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
  if (client && new URL(client.url).pathname === `${INTERACTIVE_PATH}/iframe.html`) {
    await registrations.get(clientId);
    return caches.match(pathname, { cacheName: getCacheName(clientId) });
  }
  await Promise.all(registrations.values());
  const cacheName = (await getOpenCacheNames()).at(-1);
  return cacheName && caches.match(pathname, { cacheName });
}

worker.addEventListener('message', (event) => {
  /** @type {{ type: 'CLAIM_CLIENTS' } | { staticAssets: { [pathname: string]: string }, type: 'STATIC_ASSETS' } | { type?: undefined }} */
  const data = event.data;
  if (data.type === 'CLAIM_CLIENTS') {
    event.waitUntil(worker.clients.claim());
    return;
  }
  if (data.type !== 'STATIC_ASSETS') {
    return;
  }
  const iframe = /** @type {WindowClient} */ (event.source);
  const registration = storeStaticAssets(iframe.id, data.staticAssets).then(
    () => event.ports[0]?.postMessage({ type: 'STATIC_ASSETS_READY' }),
    (error) => event.ports[0]?.postMessage({ message: String(error), type: 'STATIC_ASSETS_ERROR' })
  );
  registrations.set(iframe.id, registration);
  event.waitUntil(registration);
});

worker.addEventListener('fetch', (_event) => {
  const event = /** @type {FetchEvent} */ (_event);
  let { pathname } = new URL(event.request.url);
  // if the path is something like images/foo.png, instead of /images/foo.png
  if (pathname.startsWith(INTERACTIVE_PATH)) {
    pathname = pathname.replace(INTERACTIVE_PATH, '');
  }
  if (!['GET', 'HEAD'].includes(event.request.method) || pathname === '/iframe.html') {
    return;
  }
  event.respondWith(matchStaticAsset(event.clientId, pathname).then((asset) => asset || fetch(event.request)));
});
