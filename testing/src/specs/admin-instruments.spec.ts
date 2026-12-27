import { expect, test } from '../support/fixtures';

test.describe('admin instruments', () => {
  test.use({ actingRole: 'ADMIN' });

  test('should tag the kind of an instrument and preview it when its row is double-clicked', async ({
    getPageModel,
    page
  }) => {
    const title = 'Happiness Questionnaire';
    const instrumentsPage = await getPageModel('/admin/instruments');
    await instrumentsPage.searchBar.fill(title);
    await expect(instrumentsPage.row(title).getByTestId('instrument-cell-kind')).toHaveText('Form');

    await instrumentsPage.row(title).dblclick();

    await expect(page.getByRole('dialog')).toContainText(title);
  });

  test('should not claim there are no instruments while their list is still loading', async ({
    getPageModel,
    page
  }) => {
    const title = 'Happiness Questionnaire';
    const { promise: held, resolve: release } = Promise.withResolvers<void>();
    await page.route('**/v1/instruments/info*', async (route) => {
      await held;
      await route.continue();
    });

    const requested = page.waitForRequest('**/v1/instruments/info*');
    const instrumentsPage = await getPageModel('/admin/instruments');
    await requested;
    // Until something is rendered, there is nowhere for the message to be. Either screen will do, since what
    // matters is that neither shows it.
    await expect(page.getByTestId('loading-fallback').or(page.getByTestId('admin-instruments-page'))).toBeVisible();
    await expect(page.getByText('No Instruments Added Yet')).toHaveCount(0);

    release();
    await instrumentsPage.searchBar.fill(title);
    await expect(instrumentsPage.row(title)).toBeVisible();
  });

  test('should show a failed preview in its dialog, leaving the page behind it as it was', async ({
    getPageModel,
    page
  }) => {
    const title = 'Happiness Questionnaire';
    const instrumentsPage = await getPageModel('/admin/instruments');
    await instrumentsPage.searchBar.fill(title);
    // Not one of 502, 503 and 504, which the app retries for a while before it reports a failure.
    await page.route('**/v1/instruments/bundle/**', (route) => {
      return route.fulfill({ contentType: 'application/json', json: { statusCode: 500 }, status: 500 });
    });
    await instrumentsPage.chooseRowAction(title, 'Preview');

    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Preview Form' }).click();
    await expect(dialog.getByText('Failed to load instrument preview.')).toBeVisible();
    // The app's generic notification would repeat the message. It closes by itself after five seconds, so
    // waiting any longer for it to be gone would pass even when it was shown.
    await expect(page.getByText('The request could not be completed.')).toHaveCount(0, { timeout: 1000 });

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(instrumentsPage.searchBar).toHaveValue(title);
    await expect(instrumentsPage.row(title)).toBeVisible();
  });

  test('should find a series under the group that owns it, archive it and unarchive it again', async ({
    api,
    getPageModel,
    uniqueId
  }) => {
    const group = await api.createGroup({ name: `SeriesArchive${uniqueId}` });
    const title = `Series ${uniqueId}`;
    await api.createSeries(group.id, title);

    const seriesPage = await getPageModel('/admin/instruments');
    await seriesPage.openSeriesView();
    await seriesPage.searchBar.fill(title);
    await expect(seriesPage.row(title)).toContainText(`SeriesArchive${uniqueId}`);

    await seriesPage.chooseRowAction(title, 'Archive');
    await expect(seriesPage.archiveDialog).toContainText(`SeriesArchive${uniqueId}`);
    await seriesPage.confirmArchive.click();
    await expect(seriesPage.seriesStatus(title)).toHaveAttribute('data-archived', 'true');

    await seriesPage.chooseRowAction(title, 'Unarchive');
    await expect(seriesPage.seriesStatus(title)).toHaveAttribute('data-archived', 'false');
  });
});
