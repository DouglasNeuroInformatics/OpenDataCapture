// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeUnicodeToBase64 } from '../../index.js';

type TestInstrumentContent = {
  __injectHead?: { scripts?: string[]; style?: string };
  html?: string;
  meta?: { [name: string]: string };
  render: (done: (data: unknown) => void) => void;
  staticAssets?: { [path: string]: string };
};

type ServiceWorkerOptions = {
  acknowledge?: boolean;
  controlled?: boolean;
  messages?: unknown[];
};

type FakeMessagePort = {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage: (data: unknown) => void;
};

const THEME_ATTRIBUTE = 'data-mode';

let parentDocument: Document;

function createParentDocument(theme: null | string) {
  const doc = document.implementation.createHTMLDocument();
  if (theme !== null) {
    doc.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
  }
  return doc;
}

function createFrameElement(bundle: null | string) {
  const frame = document.createElement('iframe');
  if (bundle !== null) {
    frame.setAttribute('data-bundle', bundle);
  }
  return frame;
}

class SynchronousMessageChannel {
  port1: FakeMessagePort = { onmessage: null, postMessage: () => undefined };
  port2: FakeMessagePort = { onmessage: null, postMessage: (data) => this.port1.onmessage?.({ data }) };
}

function flushMicrotasks() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

type FakeWorker = {
  postMessage: (message: unknown, transfer: FakeMessagePort[]) => void;
};

/** A container with a worker in control, or with the one just registered still installing when `controlled` is false */
function createServiceWorker({ acknowledge = true, controlled = true, messages = [] }: ServiceWorkerOptions = {}) {
  const replies = acknowledge ? [...messages, { type: 'STATIC_ASSETS_READY' }] : messages;
  const createWorker = () => ({
    postMessage: vi.fn<FakeWorker['postMessage']>((_message, [port]) => {
      replies.forEach((reply) => port?.postMessage(reply));
    })
  });
  vi.stubGlobal('MessageChannel', SynchronousMessageChannel);
  const worker = createWorker();
  const registration = {
    active: controlled ? worker : null,
    installing: controlled ? null : worker,
    update: vi.fn(() => Promise.resolve()),
    waiting: null
  };
  const serviceWorker = Object.assign(new EventTarget(), {
    controller: registration.active,
    register: vi.fn(() => Promise.resolve(registration))
  });
  const addEventListener = vi.spyOn(serviceWorker, 'addEventListener');
  vi.stubGlobal('navigator', { serviceWorker });
  return {
    addEventListener,
    createWorker,
    postMessage: worker.postMessage,
    registration,
    serviceWorker,
    takeControl: (newWorker: FakeWorker = worker) => {
      Object.assign(registration, { active: newWorker, installing: null });
      Object.assign(serviceWorker, { controller: newWorker });
      serviceWorker.dispatchEvent(new Event('controllerchange'));
    }
  };
}

async function bootstrap(content: Partial<TestInstrumentContent>) {
  const render = vi.fn(content.render);
  vi.stubGlobal('__testInstrument', { content: { ...content, render } });
  vi.stubGlobal('frameElement', createFrameElement('__testInstrument'));
  await import('../bootstrap.js');
  return render;
}

async function bootstrapAndRender(content: Partial<TestInstrumentContent>) {
  const render = await bootstrap(content);
  await vi.waitFor(() => expect(render).toHaveBeenCalled());
  return render;
}

describe('bootstrap', () => {
  beforeEach(() => {
    vi.resetModules();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute(THEME_ATTRIBUTE);
    parentDocument = createParentDocument('light');
    vi.stubGlobal('parent', { document: parentDocument });
    vi.spyOn(window, 'addEventListener');
  });

  afterEach(() => {
    // The tests share one window, so an instrument left listening on it would answer the next test's events.
    vi.mocked(window.addEventListener).mock.calls.forEach(([type, listener]) => {
      window.removeEventListener(type, listener);
    });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('theme', () => {
    it('should copy the parent theme on load, so the instrument matches the host app', async () => {
      parentDocument.documentElement.setAttribute(THEME_ATTRIBUTE, 'dark');
      await bootstrapAndRender({});
      expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark');
    });

    it('should log an unexpected parent theme on load instead of applying it', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      parentDocument.documentElement.setAttribute(THEME_ATTRIBUTE, 'sepia');
      await bootstrapAndRender({});
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("'sepia'"));
      expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBeNull();
    });

    it('should follow later parent theme changes, so toggling the host theme restyles the instrument', async () => {
      await bootstrapAndRender({});
      parentDocument.documentElement.setAttribute(THEME_ATTRIBUTE, 'dark');
      await vi.waitFor(() => expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark'));
    });

    it('should log an unexpected later parent theme instead of applying it', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await bootstrapAndRender({});
      parentDocument.documentElement.setAttribute(THEME_ATTRIBUTE, 'sepia');
      await vi.waitFor(() => expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("'sepia'")));
      expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');
    });

    it('should ignore changes to other parent attributes, so they never reset the instrument theme', async () => {
      await bootstrapAndRender({});
      document.documentElement.setAttribute(THEME_ATTRIBUTE, 'dark');
      const onParentMutation = vi.fn();
      new MutationObserver(onParentMutation).observe(parentDocument.documentElement, { attributes: true });
      parentDocument.documentElement.setAttribute('class', 'sepia');
      await vi.waitFor(() => expect(onParentMutation).toHaveBeenCalled());
      expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark');
    });

    it('should stop observing the parent theme once the iframe is removed, so the parent does not keep it in memory', async () => {
      await bootstrapAndRender({});
      window.dispatchEvent(new Event('pagehide'));
      const onParentMutation = vi.fn();
      new MutationObserver(onParentMutation).observe(parentDocument.documentElement, { attributes: true });
      parentDocument.documentElement.setAttribute(THEME_ATTRIBUTE, 'dark');
      await vi.waitFor(() => expect(onParentMutation).toHaveBeenCalled());
      expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');
    });

    it('should keep following the parent theme after a pagehide the browser can restore the page from', async () => {
      await bootstrapAndRender({});
      window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }));
      parentDocument.documentElement.setAttribute(THEME_ATTRIBUTE, 'dark');
      await vi.waitFor(() => expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark'));
    });
  });

  describe('bundle', () => {
    it('should throw when the frame element carries no bundle, so a broken embed fails loudly', async () => {
      vi.stubGlobal('frameElement', createFrameElement(null));
      await expect(import('../bootstrap.js')).rejects.toThrow("Failed to get 'data-bundle' attribute");
    });

    it('should throw when the script runs outside a frame', async () => {
      vi.stubGlobal('frameElement', null);
      await expect(import('../bootstrap.js')).rejects.toThrow("Failed to get 'data-bundle' attribute");
    });
  });

  describe('content', () => {
    it('should forward the data passed to done as a done event on the parent document', async () => {
      const onDone = vi.fn();
      parentDocument.addEventListener('done', (event) => onDone(event instanceof CustomEvent && event.detail));
      await bootstrapAndRender({ render: (done) => done({ score: 42 }) });
      expect(onDone).toHaveBeenCalledWith({ score: 42 });
    });

    it('should append a meta tag for each meta entry', async () => {
      await bootstrapAndRender({ meta: { author: 'Jane Doe' } });
      expect(document.head.querySelector<HTMLMetaElement>('meta[name="author"]')?.content).toBe('Jane Doe');
    });

    it('should inject the decoded style into the head', async () => {
      await bootstrapAndRender({ __injectHead: { style: encodeUnicodeToBase64('body { color: red; }') } });
      expect(document.head.querySelector('style')?.textContent).toBe('body { color: red; }');
    });

    it('should inject the decoded scripts into the head', async () => {
      await bootstrapAndRender({ __injectHead: { scripts: [encodeUnicodeToBase64('globalThis.injected = true;')] } });
      const script = document.head.querySelector('script');
      expect(script?.type).toBe('text/javascript');
      expect(script?.textContent).toBe('globalThis.injected = true;');
    });

    it('should append the instrument html to the body', async () => {
      await bootstrapAndRender({ html: '<p id="greeting">Hello</p>' });
      expect(document.getElementById('greeting')?.textContent).toBe('Hello');
    });

    it('should inject nothing when the instrument declares only a render function', async () => {
      await bootstrapAndRender({});
      expect(document.head.childElementCount).toBe(0);
      expect(document.body.childElementCount).toBe(0);
    });
  });

  describe('static assets', () => {
    const staticAssets = { '/hello.txt': 'data:text/plain,hi' };

    it('should register the service worker scoped to the iframe directory', async () => {
      const { serviceWorker } = createServiceWorker();
      await bootstrapAndRender({ staticAssets });
      expect(serviceWorker.register).toHaveBeenCalledWith('./worker.js', { scope: './' });
    });

    it('should post the static assets to the active worker', async () => {
      const { postMessage } = createServiceWorker();
      await bootstrapAndRender({ staticAssets });
      expect(postMessage).toHaveBeenCalledWith({ staticAssets, type: 'STATIC_ASSETS' }, expect.any(Array));
    });

    it('should post the static assets before rendering, so the instrument can fetch them', async () => {
      const { postMessage } = createServiceWorker();
      let postedMessagesAtRender: number | undefined;
      const render = () => {
        postedMessagesAtRender = postMessage.mock.calls.length;
      };
      await bootstrapAndRender({ render, staticAssets });
      expect(postedMessagesAtRender).toBe(1);
    });

    it('should not render on worker replies other than the ready acknowledgement', async () => {
      const { postMessage } = createServiceWorker({ acknowledge: false, messages: [null, { type: 'OTHER' }] });
      const render = await bootstrap({ staticAssets });
      await vi.waitFor(() => expect(postMessage).toHaveBeenCalled());
      await flushMicrotasks();
      expect(render).not.toHaveBeenCalled();
    });

    it('should fail and tell the host, instead of waiting, when the worker reports that the assets could not be stored', async () => {
      const onStaticAssetsError = vi.fn();
      parentDocument.addEventListener('staticAssetsError', onStaticAssetsError);
      const onUnhandledRejection = vi.fn();
      process.once('unhandledRejection', onUnhandledRejection);
      createServiceWorker({
        acknowledge: false,
        messages: [{ message: 'Error: Quota exceeded', type: 'STATIC_ASSETS_ERROR' }]
      });
      const render = await bootstrap({ staticAssets });
      await vi.waitFor(() => expect(onUnhandledRejection).toHaveBeenCalled());
      expect(onUnhandledRejection.mock.lastCall?.[0]).toMatchObject({
        message: 'Failed to store static assets: Error: Quota exceeded'
      });
      expect(onStaticAssetsError).toHaveBeenCalledOnce();
      expect(render).not.toHaveBeenCalled();
    });

    it('should post the static assets to the new version of the worker after an upgrade, not to the one it replaces', async () => {
      const { addEventListener, createWorker, postMessage, registration, takeControl } = createServiceWorker();
      const newWorker = createWorker();
      registration.update.mockImplementationOnce(() => {
        Object.assign(registration, { installing: newWorker });
        return Promise.resolve();
      });
      const render = await bootstrap({ staticAssets });
      await vi.waitFor(() => expect(addEventListener).toHaveBeenCalled());
      takeControl(newWorker);
      await vi.waitFor(() => expect(render).toHaveBeenCalled());
      expect(newWorker.postMessage).toHaveBeenCalledOnce();
      expect(postMessage).not.toHaveBeenCalled();
    });

    it('should render with the current worker when the browser cannot check for a new version of it', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { postMessage, registration } = createServiceWorker();
      const error = new TypeError('Failed to update a ServiceWorker');
      registration.update.mockRejectedValueOnce(error);
      await bootstrapAndRender({ staticAssets });
      expect(postMessage).toHaveBeenCalledOnce();
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(error);
    });

    it('should post the static assets again when the browser restores the page, since they may be gone by then', async () => {
      const { postMessage } = createServiceWorker();
      await bootstrapAndRender({ staticAssets });
      window.dispatchEvent(new Event('pageshow'));
      expect(postMessage).toHaveBeenCalledTimes(1);
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      expect(postMessage).toHaveBeenCalledTimes(2);
    });

    it('should wait for the worker to take control before posting assets, so the first fetch is intercepted', async () => {
      const { addEventListener, postMessage, takeControl } = createServiceWorker({ controlled: false });
      const render = await bootstrap({ staticAssets });
      await vi.waitFor(() => expect(addEventListener).toHaveBeenCalled());
      expect(postMessage).not.toHaveBeenCalled();
      takeControl();
      await vi.waitFor(() => expect(render).toHaveBeenCalled());
    });
  });
});
