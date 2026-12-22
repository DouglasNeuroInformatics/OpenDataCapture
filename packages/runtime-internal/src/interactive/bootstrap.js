'use strict';

const THEME_ATTRIBUTE = 'data-mode';

/** @param {any} data */
function done(data) {
  window.parent.document.dispatchEvent(new CustomEvent('done', { detail: data }));
}

// Synchronize the iframe theme with the parent document
function syncTheme() {
  const parentTheme = parent.document.documentElement.getAttribute(THEME_ATTRIBUTE);
  if (parentTheme === 'dark' || parentTheme === 'light') {
    document.documentElement.setAttribute(THEME_ATTRIBUTE, parentTheme);
  } else {
    console.error(`Unexpected value for 'data-mode' attribute in parent document element: '${parentTheme}'`);
  }
}

syncTheme();

const observer = new MutationObserver(syncTheme);

observer.observe(parent.document.documentElement, {
  attributeFilter: [THEME_ATTRIBUTE]
});

// The parent element outlives this iframe and holds on to its observers, so an observer still registered
// when the iframe is removed keeps everything the instrument loaded in memory. A persisted page can come back.
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) {
    observer.disconnect();
  }
});

// Render the instrument to the user
const bundle = frameElement?.getAttribute('data-bundle');
if (!bundle) {
  // Perhaps we could send an event back to the parent here
  throw new Error("Failed to get 'data-bundle' attribute from frame element");
}

(async function () {
  const { decodeBase64ToUnicode, evaluateInstrument } = await import('../index.js');

  /** @type {import('../../../runtime-core/src/types/instrument.interactive.js').InteractiveInstrument} */
  const instrument = await evaluateInstrument(bundle);
  if (instrument.content.staticAssets) {
    await navigator.serviceWorker.register('./worker.js', {
      scope: './'
    });
    const registration = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
      });
    }
    const { port1, port2 } = new MessageChannel();
    await new Promise((resolve) => {
      port1.onmessage = (event) => {
        if (event.data?.type === 'STATIC_ASSETS_READY') {
          resolve(undefined);
        }
      };
      registration.active?.postMessage(
        {
          staticAssets: instrument.content.staticAssets,
          type: 'STATIC_ASSETS'
        },
        [port2]
      );
    });
  }

  if (instrument.content.meta) {
    Object.entries(instrument.content.meta).forEach(([name, content]) => {
      const meta = document.createElement('meta');
      meta.name = name;
      meta.content = content;
      document.head.appendChild(meta);
    });
  }

  const encodedStyle = instrument.content.__injectHead?.style;
  if (encodedStyle) {
    const style = decodeBase64ToUnicode(encodedStyle);
    document.head.insertAdjacentHTML('beforeend', `<style>${style}</style>`);
  }

  if (instrument.content.html) {
    document.body.insertAdjacentHTML('beforeend', instrument.content.html);
  }

  const scripts = instrument.content.__injectHead?.scripts;
  scripts?.forEach((encodedScript) => {
    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.textContent = decodeBase64ToUnicode(encodedScript);
    document.head.appendChild(script);
  });

  await instrument.content.render(done);
})();
