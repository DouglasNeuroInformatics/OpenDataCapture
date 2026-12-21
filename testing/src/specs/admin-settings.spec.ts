import { MAX_ASSIGNMENT_DURATION_DAYS } from '@opendatacapture/schemas/setup';
import type { Page } from '@playwright/test';

import { expect, test } from '../support/fixtures';

/** Every setting on this page autosaves, so the PATCH is the only signal that a change landed. */
function waitForSetupPatch(page: Page) {
  return page.waitForResponse(
    (response) => response.url().endsWith('/v1/setup') && response.request().method() === 'PATCH'
  );
}

test.describe('admin settings', () => {
  test.use({ actingRole: 'ADMIN' });

  // Both settings are one instance-wide document rather than a uniquely-named record, so the uploader
  // is switched back off at the end. The duration is random so that it never matches the one already
  // stored, which the settings page would not save.
  test('should save instance settings, applying them at once and keeping them across a reload', async ({
    getPageModel,
    page,
    uniqueId
  }) => {
    const durationDays = 1 + (Number.parseInt(uniqueId, 16) % MAX_ASSIGNMENT_DURATION_DAYS);
    const uploaderLink = page.getByTestId('nav-button-/upload');

    const settingsPage = await getPageModel('/admin/settings');
    await expect(settingsPage.pageHeader).toContainText('Application Settings');

    const enabled = waitForSetupPatch(page);
    await settingsPage.uploaderToggle.click();
    expect((await enabled).ok()).toBe(true);
    await expect(uploaderLink).toBeVisible();

    const saved = waitForSetupPatch(page);
    await settingsPage.setDefaultAssignmentDuration(durationDays);
    expect((await saved).ok()).toBe(true);

    await page.reload();
    await expect(settingsPage.defaultAssignmentDurationInput).toHaveValue(String(durationDays));
    await expect(uploaderLink).toBeVisible();

    const disabled = waitForSetupPatch(page);
    await settingsPage.uploaderToggle.click();
    expect((await disabled).ok()).toBe(true);
    await expect(uploaderLink).toHaveCount(0);
  });

  // One instance-wide document again, so this restores the default it starts on. It never settles on
  // None, which would take the celebration away from every other spec running beside it.
  test('should save the instance-wide series completion animation, keeping it across a reload', async ({
    getPageModel,
    page
  }) => {
    const settingsPage = await getPageModel('/admin/settings');
    // The tab is held in the address, so the reload below reopens it.
    await settingsPage.openTab('interface');
    await expect(settingsPage.seriesCompletionAnimationSelect).toContainText('Confetti');

    const saved = waitForSetupPatch(page);
    await settingsPage.selectSeriesCompletionAnimation('balloons');
    expect((await saved).ok()).toBe(true);

    await page.reload();
    await expect(settingsPage.seriesCompletionAnimationSelect).toContainText('Balloons');

    const restored = waitForSetupPatch(page);
    await settingsPage.selectSeriesCompletionAnimation('confetti');
    expect((await restored).ok()).toBe(true);
  });

  // Spanish alone, which starts inactive and ends so: specs running beside this one need English and French.
  test('should build a language change on one still saving, and save the two in the order they were made', async ({
    getPageModel,
    page
  }) => {
    const settingsPage = await getPageModel('/admin/settings');
    await settingsPage.openTab('interface');
    const spanish = page.getByTestId('active-language-es');

    const saves = Promise.withResolvers<void>();
    const sentUpdates: unknown[] = [];
    await page.route('**/v1/setup', async (route) => {
      if (route.request().method() === 'PATCH') {
        sentUpdates.push(route.request().postDataJSON());
        await saves.promise;
      }
      await route.fallback();
    });

    await spanish.click();
    await expect(spanish).toBeChecked();
    await spanish.click();
    await expect(spanish).not.toBeChecked();
    expect(sentUpdates).toEqual([{ activeLanguages: ['en', 'es', 'fr'] }]);

    saves.resolve();
    await expect(page.getByTestId('save-status-saved')).toBeVisible();
    expect(sentUpdates).toEqual([{ activeLanguages: ['en', 'es', 'fr'] }, { activeLanguages: ['en', 'fr'] }]);

    await page.reload();
    await expect(spanish).not.toBeChecked();
  });
});
