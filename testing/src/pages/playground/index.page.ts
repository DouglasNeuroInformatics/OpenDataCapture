import { expect } from '@playwright/test';
import type { CDPSession, FrameLocator, Locator, Page } from '@playwright/test';

import { playgroundURL } from '../../support/env';

/**
 * The playground editor. It is not an `apps/web` route, so this does not extend `RootPage` and is
 * not registered in `pageModels`; it navigates by absolute URL and needs no token.
 */
export class PlaygroundPage {
  readonly $ref: Page;
  /** The lines of code the editor shows, which take the keyboard once clicked. */
  readonly editorLines: Locator;
  /** The instrument list's search box, inside the popover {@link instrumentSelector} opens. */
  readonly instrumentSearch: Locator;
  /** The header's button that opens the instrument list. */
  readonly instrumentSelector: Locator;
  /** The instrument preview, which runs on another origin than the editor. */
  readonly preview: FrameLocator;
  readonly previewFrame: Locator;

  constructor(page: Page) {
    this.$ref = page;
    this.editorLines = page.locator('.monaco-editor .view-lines');
    this.instrumentSelector = page.getByRole('combobox', { name: 'Load an instrument...' });
    this.instrumentSearch = page.getByPlaceholder('Search...');
    this.previewFrame = page.getByTestId('preview-frame');
    this.preview = page.frameLocator('[data-testid="preview-frame"]');
  }

  /** Adds an empty file through the editor's toolbar, which opens it. */
  async addFile(filename: string): Promise<void> {
    await this.$ref.locator('button:has(svg.lucide-file-plus)').click();
    await this.$ref.locator('button input:not([readonly])').fill(filename);
    await this.$ref.keyboard.press('Enter');
  }

  /**
   * Begins the instrument in the preview, once the preview receives the mouse. The preview runs on
   * another origin, so in a process of its own, and each rebuild puts it in a new frame. Chromium can
   * still give the editor page a click aimed at that frame after its content is in the DOM, and
   * Playwright, which sees no event arrive in the frame, reports the click done. The button matches
   * `:hover` only after its own document has been given the mouse.
   */
  async begin({ timeout }: { timeout?: number } = {}): Promise<void> {
    const beginButton = this.preview.getByRole('button', { name: 'Begin' });
    await expect
      .poll(
        async () => {
          await beginButton.hover();
          return beginButton.evaluate((button) => button.matches(':hover'));
        },
        { timeout }
      )
      .toBe(true);
    await beginButton.click();
  }

  /** Deletes a file through its menu in the editor's sidebar, which {@link addFile} opens. */
  async deleteFile(filename: string): Promise<void> {
    await this.$ref.locator(`button:has(input[value="${filename}"])`).click({ button: 'right' });
    await this.$ref.getByRole('menuitem', { name: 'Delete' }).click();
    const dialog = this.$ref.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(dialog).toBeHidden();
  }

  /** Opens the editor, or a share link built against {@link playgroundURL}. */
  async goto(url: string = playgroundURL): Promise<void> {
    await this.$ref.goto(url);
  }

  /** The option for the instrument with this label in the header's instrument list. */
  instrumentOption(label: string): Locator {
    return this.$ref.getByRole('option', { exact: true, name: label });
  }

  /** Opens a DevTools session on the preview, which has a process and so a session of its own. */
  async openPreviewSession(): Promise<CDPSession> {
    const element = await this.previewFrame.elementHandle();
    const frame = await element.contentFrame();
    return this.$ref.context().newCDPSession(frame!);
  }

  /** Opens the header's instrument list and types `query` into its search box. */
  async searchInstruments(query: string): Promise<void> {
    await this.instrumentSelector.click();
    await this.instrumentSearch.fill(query);
  }

  /** Picks an example or template from the header's instrument list by its label. */
  async selectInstrument(label: string): Promise<void> {
    await this.searchInstruments(label);
    await this.instrumentOption(label).click();
  }

  /**
   * Sets how often, in milliseconds, the viewer checks the editor's files for a change to compile,
   * through the header's User Settings dialog.
   */
  async setRefreshInterval(milliseconds: number): Promise<void> {
    await this.$ref.getByRole('button', { name: 'More Actions' }).click();
    await this.$ref.getByRole('menuitem', { name: 'User Settings' }).click();
    const dialog = this.$ref.getByRole('dialog');
    await dialog.getByLabel('Refresh Interval').fill(String(milliseconds));
    await dialog.getByRole('button', { name: 'Save Changes' }).click();
    await expect(dialog).toBeHidden();
  }

  /** Stops the preview's service workers, as the browser does with idle ones, and waits until they have. */
  async stopServiceWorkers(): Promise<void> {
    const session = await this.openPreviewSession();
    const stopped = new Promise<void>((resolve) => {
      session.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
        if (versions.some((version) => version.runningStatus === 'stopped')) {
          resolve();
        }
      });
    });
    await session.send('ServiceWorker.enable');
    await session.send('ServiceWorker.stopAllWorkers');
    await stopped;
    await session.detach();
  }
}
