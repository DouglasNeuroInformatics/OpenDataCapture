import { ok } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';

import { generatePlaygroundURL } from '@opendatacapture/playground-url';
import type { FrameLocator, Locator, Page } from '@playwright/test';

import { PlaygroundPage } from '../pages/playground/index.page';
import { playgroundURL } from '../support/env';
import { expect, test } from '../support/fixtures';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

/**
 * A form whose module scope records where it ran: `ran` on its own document, and `escaped` on the
 * editor's, if the editor's document is reachable at all. From a separate origin that access throws.
 */
function probeInstrumentSource(title: string): string {
  return `
import { defineInstrument } from '/runtime/v1/@opendatacapture/runtime-core';
import { z } from '/runtime/v1/zod@3.x';

document.body.dataset.probe = 'ran';
for (const target of [window.parent, window.top]) {
  try {
    target.document.body.dataset.probe = 'escaped';
  } catch {}
}

export default defineInstrument({
  kind: 'FORM',
  language: 'en',
  tags: ['Probe'],
  internal: { edition: 1, name: 'PROBE' },
  clientDetails: { estimatedDuration: 1, instructions: ['Probe'] },
  content: {},
  details: { description: 'Probe', license: 'Apache-2.0', title: '${title}' },
  measures: {},
  validationSchema: z.object({})
});
`;
}

/** A form whose title includes a value imported from a subpath of the scoped runtime-core package. */
function scopedSubpathInstrumentSource(title: string): string {
  return `
import { defineInstrument } from '/runtime/v1/@opendatacapture/runtime-core';
import { FILE_TYPES } from '/runtime/v1/@opendatacapture/runtime-core/constants';
import { z } from '/runtime/v1/zod@3.x';

export default defineInstrument({
  kind: 'FORM',
  language: 'en',
  tags: ['Constants'],
  internal: { edition: 1, name: 'SCOPED_SUBPATH' },
  clientDetails: { estimatedDuration: 1, instructions: ['Submit the form'] },
  content: {},
  details: { description: 'Scoped subpath import', license: 'Apache-2.0', title: \`${title} \${FILE_TYPES.images[0]}\` },
  measures: {},
  validationSchema: z.object({})
});
`;
}

/** A form with too many instructions to fit the preview, the second of which spans two lines. */
function instructionsInstrumentSource(title: string): string {
  return `
import { defineInstrument } from '/runtime/v1/@opendatacapture/runtime-core';
import { z } from '/runtime/v1/zod@3.x';

export default defineInstrument({
  kind: 'FORM',
  language: 'en',
  tags: ['Instructions'],
  internal: { edition: 1, name: 'INSTRUCTIONS' },
  clientDetails: {
    estimatedDuration: 1,
    instructions: [
      'Read each question.',
      'Answer\\nhonestly.',
      ...Array.from({ length: 50 }, (_, index) => \`Rest after question \${index + 1}.\`)
    ]
  },
  content: {},
  details: { description: 'Many instructions', license: 'Apache-2.0', title: '${title}' },
  measures: {},
  validationSchema: z.object({})
});
`;
}

/**
 * An SVG with a bare `%` and a `#` on a child. esbuild emits it as percent-encoded text
 * (`data:image/svg+xml,<svg …>`) that escapes `#` but leaves the `%`, which only a lenient,
 * Fetch-spec decoder turns back into the original markup.
 */
const ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="100%" height="100%" fill="#0a0"/></svg>';

/**
 * An interactive instrument whose HTML loads an SVG through `staticAssets`, so the image is served
 * by the interactive service worker rather than set from the data URL directly.
 */
function staticSvgInstrumentSource(title: string): string {
  return `
import { defineInstrument } from '/runtime/v1/@opendatacapture/runtime-core';
import { z } from '/runtime/v1/zod@3.x';

import icon from './icon.svg';

export default defineInstrument({
  kind: 'INTERACTIVE',
  language: 'en',
  tags: ['Stimulus'],
  internal: { edition: 1, name: 'STATIC_SVG' },
  clientDetails: { estimatedDuration: 1, instructions: ['Look at the image'] },
  content: {
    html: '<img alt="Icon" src="icon.svg">',
    render() {},
    staticAssets: { '/icon.svg': icon }
  },
  details: { description: 'SVG static asset', license: 'Apache-2.0', title: '${title}' },
  measures: {},
  validationSchema: z.object({})
});
`;
}

/**
 * An interactive instrument with a button that finishes it, which leaves the preview a weak reference to
 * an object of its own frame. The reference is made by the preview's `WeakRef`, since one made by the
 * frame's own would keep the frame in memory.
 */
function finishableInstrumentSource(title: string): string {
  return `
import { defineInstrument } from '/runtime/v1/@opendatacapture/runtime-core';
import { z } from '/runtime/v1/zod@3.x';

export default defineInstrument({
  kind: 'INTERACTIVE',
  language: 'en',
  tags: ['Memory'],
  internal: { edition: 1, name: 'FINISHABLE' },
  clientDetails: { estimatedDuration: 1, instructions: ['Click the button'] },
  content: {
    render(done) {
      window.parent.finishedTask = new window.parent.WeakRef(done);
      const button = document.createElement('button');
      button.textContent = 'Finish';
      button.addEventListener('click', () => done({}));
      document.body.append(button);
    }
  },
  details: { description: 'Finishes on a click', license: 'Apache-2.0', title: '${title}' },
  measures: {},
  validationSchema: z.object({})
});
`;
}

const JSPSYCH_EXAMPLE_DIR = path.join(
  REPO_ROOT,
  'apps/playground/src/instruments/examples/interactive/Interactive-With-JSPsych'
);

/**
 * The JSPsych example, with the waits its timeline spends in real time cut short: a random fixation
 * of up to 2 s before each of its ten trials, and a 2 s gap after the instructions. Everything the
 * task submits is left as it is. Throws if the example no longer contains what is replaced, so the
 * test cannot silently fall back to the full-length timeline.
 */
function shortenedJsPsychSource(): string {
  let source = readFileSync(path.join(JSPSYCH_EXAMPLE_DIR, 'index.ts'), 'utf-8');
  for (const [from, to] of [
    [
      'sampleWithoutReplacement([250, 500, 750, 1000, 1250, 1500, 1750, 2000], 1)',
      'sampleWithoutReplacement([250], 1)'
    ],
    ['post_trial_gap: 2000', 'post_trial_gap: 0']
  ] as const) {
    if (!source.includes(from)) {
      throw new Error(`Expected the JSPsych example to contain '${from}'`);
    }
    source = source.replace(from, to);
  }
  return source;
}

/** Runs `action`, which must make the editor raise an `alert`, and returns what the alert said. */
async function readAlert(page: Page, action: () => Promise<void>): Promise<string> {
  // The editor reports a submission with `alert`, which blocks the page until it is dismissed.
  const message = new Promise<string>((resolve) => {
    page.once('dialog', (dialog) => {
      resolve(dialog.message());
      void dialog.dismiss();
    });
  });
  await action();
  return message;
}

// The viewer compiles once it sees the editor's files change, on a poll of `refreshInterval`, which
// defaults to 2 s. The suite sets it lower so that each new instrument is compiled sooner.
const PREVIEW_REFRESH_INTERVAL = 250;

// The page boots on the 13 MB esbuild download and the toolchain, which together are slower than the
// suite's default expect timeout.
const PREVIEW_TIMEOUT = 60_000;

/** The `details.title` of the examples picked from the instrument list, which each preview shows. */
const EXAMPLE_TITLES = {
  'Interactive With Legacy Script': 'Interactive Instrument With Legacy Script',
  'Interactive With Static Assets': 'Interactive Instrument with Static Assets'
};

test.describe('playground', () => {
  // Every playground page boots esbuild-wasm and Monaco and takes about 1 GB, so the tests share one
  // and load each instrument into it. A share link differs from the page's URL only in its
  // fragment, which the editor reads on `hashchange`, so opening one does not reload the page. As
  // the previous test's preview is still on screen until the next instrument compiles, each test
  // waits for its own instrument's title before acting.
  test.describe.configure({ mode: 'default' });
  test.slow();

  let playground: PlaygroundPage;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(PREVIEW_TIMEOUT * 2);
    playground = new PlaygroundPage(await browser.newPage());
    await playground.goto();
    await playground.setRefreshInterval(PREVIEW_REFRESH_INTERVAL);
  });

  test.afterAll(async () => {
    await playground.$ref.close();
  });

  // This test reads the default instrument the page opened on, so it must run first.
  test('should run the default instrument on a preview origin of its own, and hand its submission back to the editor', async () => {
    await expect(playground.previewFrame).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    const frameOrigin = new URL((await playground.previewFrame.getAttribute('src'))!).origin;
    expect(frameOrigin).not.toBe(new URL(playground.$ref.url()).origin);

    await playground.begin({ timeout: PREVIEW_TIMEOUT });
    const message = await readAlert(playground.$ref, () => {
      return playground.preview.getByRole('button', { name: 'Submit' }).click();
    });
    expect(message).toContain('The following data will be submitted');
  });

  test("should run a share link's code without letting it reach the editor page", async ({ uniqueId }) => {
    const title = `Probe ${uniqueId}`;
    await playground.goto(
      generatePlaygroundURL({
        baseURL: playgroundURL,
        files: [{ content: probeInstrumentSource(title), name: 'index.ts' }],
        label: title
      })
    );

    await expect(playground.preview.getByRole('heading', { name: title })).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    await expect(playground.preview.locator('body')).toHaveAttribute('data-probe', 'ran');
    await expect(playground.$ref.locator('body')).not.toHaveAttribute('data-probe', /./);
  });

  test('should open the instrument a share link already added when the page is reloaded, rather than add another', async ({
    uniqueId
  }) => {
    const title = `Reload ${uniqueId}`;
    const preview = playground.preview.getByRole('heading', { name: title });
    // Sharing an edited template gives the link the template's label, so its instrument is added under another one
    await playground.goto(
      generatePlaygroundURL({
        baseURL: playgroundURL,
        files: [{ content: probeInstrumentSource(title), name: 'index.ts' }],
        label: 'Unilingual Form'
      })
    );
    await expect(preview).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    await expect(playground.instrumentSelector).toHaveText('Unilingual Form (1)');

    await playground.$ref.reload();
    await expect(preview).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    await expect(playground.instrumentSelector).toHaveText('Unilingual Form (1)');
    await playground.searchInstruments('Unilingual Form');
    await expect(playground.instrumentOption('Unilingual Form (1)')).toBeVisible();
    await expect(playground.instrumentOption('Unilingual Form (2)')).toHaveCount(0);
    await playground.$ref.keyboard.press('Escape');
  });

  test("should run a preview link's own code and return to the instrument that the editor holds", async ({
    uniqueId
  }) => {
    const [editorTitle, previewTitle] = [`Editor ${uniqueId}`, `Preview ${uniqueId}`];
    const createLink = (title: string, options?: { fullscreen: boolean }) => {
      return generatePlaygroundURL({
        ...options,
        baseURL: playgroundURL,
        files: [{ content: probeInstrumentSource(title), name: 'index.ts' }],
        label: title
      });
    };
    await playground.goto(createLink(editorTitle));
    await expect(playground.instrumentSelector).toHaveText(editorTitle);

    await playground.goto(createLink(previewTitle, { fullscreen: true }));
    await expect(playground.preview.getByRole('heading', { name: previewTitle })).toBeVisible({
      timeout: PREVIEW_TIMEOUT
    });

    await playground.$ref.goBack();
    await expect(playground.instrumentSelector).toHaveText(editorTitle);
    await expect(playground.preview.getByRole('heading', { name: editorTitle })).toBeVisible({
      timeout: PREVIEW_TIMEOUT
    });
  });

  test('should serve an SVG static asset through the service worker, so the image in its HTML loads', async ({
    uniqueId
  }) => {
    const title = `Static SVG ${uniqueId}`;
    await playground.goto(
      generatePlaygroundURL({
        baseURL: playgroundURL,
        files: [
          { content: staticSvgInstrumentSource(title), name: 'index.ts' },
          { content: ICON_SVG, name: 'icon.svg' }
        ],
        label: title
      })
    );

    await expect(playground.preview.getByRole('heading', { name: title })).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    await playground.begin();

    const icon = playground.preview
      .frameLocator('iframe[name="interactive-instrument"]')
      .getByRole('img', { name: 'Icon' });
    await expect(icon).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    await expect
      .poll(() => icon.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth), {
        timeout: PREVIEW_TIMEOUT
      })
      .toBeGreaterThan(0);
  });

  // A browser stops a service worker that has been idle for about 30 s, and starts it again for the next request.
  test('should still serve a static asset after the browser stops the idle service worker', async ({ uniqueId }) => {
    const title = `Stopped Worker ${uniqueId}`;
    await playground.goto(
      generatePlaygroundURL({
        baseURL: playgroundURL,
        files: [
          { content: staticSvgInstrumentSource(title), name: 'index.ts' },
          { content: ICON_SVG, name: 'icon.svg' }
        ],
        label: title
      })
    );

    await expect(playground.preview.getByRole('heading', { name: title })).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    await playground.begin();
    const task = playground.preview.frameLocator('iframe[name="interactive-instrument"]');
    await expect(task.getByRole('img', { name: 'Icon' })).toBeVisible({ timeout: PREVIEW_TIMEOUT });

    await playground.stopServiceWorkers();
    // The image is already loaded, so request it again. The server answers a path it does not have with HTML.
    const contentType = await task.locator('body').evaluate(async () => {
      const response = await fetch('icon.svg');
      return response.headers.get('Content-Type');
    });
    expect(contentType).toBe('image/svg+xml');
  });

  // The task ends with the preview's own document still open, as a session in `apps/web` does. Only a real
  // browser collects the frame, and what releases it is a `pagehide` that browsers dispatch when an iframe
  // is removed although the HTML specification does not ask them to.
  test('should release an interactive instrument from memory once it is done', async ({ uniqueId }) => {
    const title = `Release ${uniqueId}`;
    await playground.goto(
      generatePlaygroundURL({
        baseURL: playgroundURL,
        files: [{ content: finishableInstrumentSource(title), name: 'index.ts' }],
        label: title
      })
    );

    await expect(playground.preview.getByRole('heading', { name: title })).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    await playground.begin();

    // Reached through the preview, because a locator into the task's frame can itself keep it in memory.
    const task = playground.preview.locator('iframe[name="interactive-instrument"]');
    const finish = () => {
      return task.evaluate((iframe: HTMLIFrameElement) => iframe.contentDocument!.querySelector('button')!.click());
    };
    const message = await readAlert(playground.$ref, () => expect(finish).toPass({ timeout: PREVIEW_TIMEOUT }));
    expect(message).toContain('The following data will be submitted');
    await expect(task).toBeHidden();

    const previewSession = await playground.openPreviewSession();
    const isInMemory = async () => {
      await previewSession.send('HeapProfiler.collectGarbage');
      return playground.preview.locator('body').evaluate('window.finishedTask.deref() !== undefined');
    };
    await expect.poll(isInMemory).toBe(false);
    await previewSession.detach();
  });

  // `test:e2e` builds `@opendatacapture/playground-url` first, so its CLI is in `dist`. The React
  // example imports `react.svg`; the CLI used to skip it as binary, so the link failed to compile.
  // The task renders in a frame of its own inside the preview, which reads its parent's document:
  // that only works because the preview is a real origin rather than an opaque sandbox.
  test('should render the React example and its SVG asset from a link generated by the playground-url CLI', async () => {
    const href = execFileSync(
      process.execPath,
      [
        path.join(REPO_ROOT, 'packages/playground-url/dist/cli.js'),
        path.join(REPO_ROOT, 'apps/playground/src/instruments/examples/interactive/Interactive-With-React'),
        '--base-url',
        playgroundURL
      ],
      { encoding: 'utf-8' }
    ).trim();
    await playground.goto(href);

    await expect(playground.preview.getByRole('heading', { name: 'React Click Task' })).toBeVisible({
      timeout: PREVIEW_TIMEOUT
    });
    await playground.begin();

    const task = playground.preview.frameLocator('iframe[name="interactive-instrument"]');
    await expect(task.getByRole('heading', { name: 'Vite + React' })).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    // A visibility check would also pass for an SVG that arrives base64-encoded and renders broken.
    const logo = task.getByRole('img', { name: 'React logo' });
    await expect(logo).toBeVisible();
    await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  });

  test('should load a subpath of a scoped runtime package, so its exports reach the instrument', async ({
    uniqueId
  }) => {
    const title = `Scoped Subpath ${uniqueId}`;
    await playground.goto(
      generatePlaygroundURL({
        baseURL: playgroundURL,
        files: [{ content: scopedSubpathInstrumentSource(title), name: 'index.ts' }],
        label: title
      })
    );

    await expect(playground.preview.getByRole('heading', { name: `${title} image/png` })).toBeVisible({
      timeout: PREVIEW_TIMEOUT
    });
  });

  // The instrument's index file stays open throughout, because closing the last file resets the editor.
  test("should open a new file empty when it takes a deleted file's name, rather than bring back the old code", async () => {
    await playground.selectInstrument('Multilingual Form');
    await playground.addFile('helpers.ts');
    await expect(playground.editorLines).toHaveText('');
    await playground.editorLines.click();
    await playground.$ref.keyboard.type('export const a = 1;');
    await expect(playground.editorLines).toHaveText('export const a = 1;');

    await playground.deleteFile('helpers.ts');
    await expect(playground.editorLines).toContainText('defineInstrument');
    await playground.addFile('helpers.ts');
    await expect(playground.editorLines).toHaveText('');
  });

  // happy-dom lays nothing out, so only a browser shows whether the line break within an entry is kept, and
  // whether a dialog of long instructions fits the screen.
  test('should show each instruction on its own, keeping its line breaks, and let long ones be scrolled in their dialog', async ({
    uniqueId
  }) => {
    const title = `Instructions ${uniqueId}`;
    await playground.goto(
      generatePlaygroundURL({
        baseURL: playgroundURL,
        files: [{ content: instructionsInstrumentSource(title), name: 'index.ts' }],
        label: title
      })
    );
    await expect(playground.preview.getByRole('heading', { name: title })).toBeVisible({ timeout: PREVIEW_TIMEOUT });

    const expectInstructions = async (container: FrameLocator | Locator) => {
      // Without `exact`, an entry would also match a paragraph that holds both.
      await expect(container.getByText('Read each question.', { exact: true })).toBeVisible();
      // `toHaveText` ignores line breaks when given a string.
      await expect(container.getByText('Answer honestly.', { exact: true })).toHaveText(/^Answer\nhonestly\.$/, {
        useInnerText: true
      });
    };
    await expectInstructions(playground.preview);

    await playground.begin();
    await playground.preview.getByRole('button', { name: 'Instructions' }).click();
    const dialog = playground.preview.getByRole('dialog');
    await expectInstructions(dialog);

    const lastInstruction = dialog.getByText('Rest after question 50.', { exact: true });
    await expect(lastInstruction).not.toBeInViewport();
    await playground.$ref.keyboard.press('End');
    await expect(lastInstruction).toBeInViewport();
    await expect(dialog.getByRole('heading', { name: 'Instructions' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button')).toBeInViewport({ ratio: 1 });
  });

  for (const [label, title] of Object.entries(EXAMPLE_TITLES)) {
    test(`should submit the ${label} example when its Submit button is clicked`, async () => {
      await playground.selectInstrument(label);

      await expect(playground.preview.getByRole('heading', { name: title })).toBeVisible({
        timeout: PREVIEW_TIMEOUT
      });
      await playground.begin();
      const task = playground.preview.frameLocator('iframe[name="interactive-instrument"]');
      const message = await readAlert(playground.$ref, () => {
        return task.getByRole('button', { name: 'Submit' }).click({ timeout: PREVIEW_TIMEOUT });
      });
      expect(message).toContain('"message": "Hello"');
    });
  }

  test('should move the Interactive With Vanilla paddle during a touch drag', async () => {
    await playground.selectInstrument('Interactive With Vanilla');
    await expect(playground.preview.getByRole('heading', { name: 'Breakout Task' })).toBeVisible({
      timeout: PREVIEW_TIMEOUT
    });
    await playground.begin();

    const task = playground.preview.frameLocator('iframe[name="interactive-instrument"]');
    const canvas = task.locator('canvas');
    await expect(canvas).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    const bounds = await canvas.boundingBox();
    ok(bounds, 'The instrument canvas has visible bounds');

    const targetX = Math.round(bounds.width / 4);
    const startX = Math.round(bounds.x + bounds.width / 3);
    const endX = Math.round(bounds.x + targetX);
    // The preview iframe can clip the lower portion of the canvas.
    const y = Math.round(bounds.y + Math.min(90, bounds.height / 3));
    const paddleReachedTarget = () => {
      return canvas.evaluate((element: HTMLCanvasElement, x) => {
        const pixels = element.getContext('2d')?.getImageData(x - 25, element.height - 5, 51, 1).data;
        return pixels?.[3] === 255 && pixels[203] === 255;
      }, targetX);
    };
    await playground.$ref.mouse.move(startX, y);
    // Wait for the nested preview to receive input rather than its parent frame.
    await expect.poll(() => canvas.evaluate((element) => element.matches(':hover'))).toBe(true);
    expect(await paddleReachedTarget()).toBe(false);

    const touch = await playground.$ref.context().newCDPSession(playground.$ref);
    try {
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await touch.send('Input.dispatchTouchEvent', {
        touchPoints: [{ x: startX, y }],
        type: 'touchStart'
      });
      await touch.send('Input.dispatchTouchEvent', {
        touchPoints: [{ x: Math.round((startX + endX) / 2), y }],
        type: 'touchMove'
      });
      await touch.send('Input.dispatchTouchEvent', {
        touchPoints: [{ x: endX, y }],
        type: 'touchMove'
      });
      // A lost life resets the paddle, so refresh its position while waiting for it to draw.
      let offset = 1;
      await expect
        .poll(async () => {
          await touch.send('Input.dispatchTouchEvent', {
            touchPoints: [{ x: endX + offset, y }],
            type: 'touchMove'
          });
          offset = 1 - offset;
          return paddleReachedTarget();
        })
        .toBe(true);
    } finally {
      await touch.send('Input.dispatchTouchEvent', { touchPoints: [], type: 'touchEnd' });
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await touch.detach();
    }
  });

  // The task only submits once the respondent has pressed through every trial, and the preview
  // reports a submission only if it passes the example's own schema, an array of trials.
  test('should submit the JSPsych example once its timeline finishes', async ({ uniqueId }) => {
    const title = `JSPsych ${uniqueId}`;
    await playground.goto(
      generatePlaygroundURL({
        baseURL: playgroundURL,
        files: [
          { content: shortenedJsPsychSource(), name: 'index.ts' },
          // The playground holds binary assets as base64, which is what a share link carries.
          ...['blue.png', 'orange.png'].map((name) => ({
            content: readFileSync(path.join(JSPSYCH_EXAMPLE_DIR, name)).toString('base64'),
            name
          }))
        ],
        label: title
      })
    );

    await expect(playground.preview.getByRole('heading', { name: 'Reaction Time Task' })).toBeVisible({
      timeout: PREVIEW_TIMEOUT
    });
    await playground.begin();
    const task = playground.preview.frameLocator('iframe[name="interactive-instrument"]');
    const body = task.locator('body');

    await expect(task.getByText('Welcome to the experiment.')).toBeVisible({ timeout: PREVIEW_TIMEOUT });
    await body.press('Space');
    await expect(task.getByText('In this experiment, a circle will appear')).toBeVisible();
    await body.press('Space');

    // 2 stimuli x 5 repetitions, each shown after its fixation
    const stimulus = task.locator('#jspsych-image-keyboard-response-stimulus');
    for (let trial = 0; trial < 10; trial++) {
      await expect(stimulus).toBeVisible();
      await body.press('f');
      await expect(stimulus).toBeHidden();
    }

    await expect(task.getByText('Press any key to complete the experiment.')).toBeVisible();
    const message = await readAlert(playground.$ref, () => body.press('Space'));
    expect(message).toContain('The following data will be submitted');
    // the dialog text is cut short (the trials embed the stimuli as data URLs), so only its start is checked
    expect(message).toContain('"data": [');
  });
});
