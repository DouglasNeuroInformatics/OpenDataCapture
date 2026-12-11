import type { Page } from '@playwright/test';

import { AccessibleInstrumentsPage } from '../pages/_app/instruments/accessible-instruments.page';
import { RenderInstrumentPage } from '../pages/_app/instruments/render/$id.page';
import { PHONE_VIEWPORT } from '../support/constants';
import { expect, test } from '../support/fixtures';

import type { GetPageModel } from '../support/fixtures';

/**
 * Starts a session, then reaches Administer Instrument through the sidebar: the session lives in
 * the client's memory, so a hard navigation would drop it and disable the nav buttons.
 */
async function openAdministerWithSession(getPageModel: GetPageModel, page: Page, uniqueId: string) {
  const startSessionPage = await getPageModel('/session/start-session');
  await startSessionPage.sessionForm.waitFor({ state: 'visible' });
  await startSessionPage.selectIdentificationMethod('PERSONAL_INFO');
  await startSessionPage.fillSessionForm(`Administer${uniqueId}`, `Subject${uniqueId}`, 'Female');
  await startSessionPage.submitForm();
  await expect(startSessionPage.successMessage).toBeVisible();
  await page.getByTestId('nav-button-/instruments/accessible-instruments').click();
  await page.waitForURL('**/instruments/accessible-instruments');
  return new AccessibleInstrumentsPage(page);
}

test.describe('accessible instruments on a phone', () => {
  test.use({ viewport: PHONE_VIEWPORT });

  test('should give the search bar a full-width row above the filters, so the dropdowns cannot crowd it out', async ({
    getPageModel
  }) => {
    const accessibleInstrumentsPage = await getPageModel('/instruments/accessible-instruments');
    await expect(accessibleInstrumentsPage.searchBar).toBeVisible();

    const showcaseBox = (await accessibleInstrumentsPage.instrumentShowcase.boundingBox())!;
    const searchBarBox = (await accessibleInstrumentsPage.searchBar.boundingBox())!;
    const kindFilterBox = (await accessibleInstrumentsPage.kindFilter.boundingBox())!;

    expect(searchBarBox.width).toBeCloseTo(showcaseBox.width, 0);
    expect(kindFilterBox.y).toBeGreaterThanOrEqual(searchBarBox.y + searchBarBox.height);
  });
});

test.describe('administering an instrument', () => {
  test('should run the instrument in the language chosen while the rest of the app keeps its own', async ({
    getPageModel,
    page,
    uniqueId
  }) => {
    const accessibleInstrumentsPage = await openAdministerWithSession(getPageModel, page, uniqueId);
    await accessibleInstrumentsPage.chooseCardLanguage('Happiness Questionnaire', 'French');
    await accessibleInstrumentsPage.instrumentCard('Happiness Questionnaire').click();

    const instrumentPage = new RenderInstrumentPage(page);
    await instrumentPage.begin();
    await expect(page.getByText('Dans quelle mesure êtes-vous satisfait de votre vie personnelle ?')).toBeVisible();
    await expect(page.getByTestId('nav-button-/instruments/accessible-instruments')).toContainText('Administer');
  });
});

test.describe('the instruments a group may administer', () => {
  // A member's token is signed when they sign in, and only renewed while they work, so the page must
  // read the group's list from the API rather than from the token to see a change made since.
  // `getPageModel` would sign in again as `actingRole`, after the change, so the page is opened as
  // the member signed in before it.
  test('should list an instrument the group was given after its member signed in', async ({
    api,
    authenticateAs,
    page
  }) => {
    const group = await api.createGroup();
    const instrumentId = await api.findInstrumentIdByTitle('Happiness Questionnaire');
    const { accessibleInstrumentIds } = await api.findGroupById(group.id);
    await api.updateGroup(group.id, {
      accessibleInstrumentIds: accessibleInstrumentIds.filter((id) => id !== instrumentId)
    });
    const { credentials } = await api.createUser({ basePermissionLevel: 'STANDARD', groupIds: [group.id] });
    await authenticateAs(credentials);

    await page.goto('/instruments/accessible-instruments');
    const accessibleInstrumentsPage = new AccessibleInstrumentsPage(page);
    // Matched whole, since series built on it carry its title in theirs.
    const title = accessibleInstrumentsPage.instrumentShowcase.getByRole('heading', {
      exact: true,
      name: 'Happiness Questionnaire'
    });
    await expect(accessibleInstrumentsPage.instrumentShowcase).toBeVisible();
    await expect(title).toHaveCount(0);

    await api.updateGroup(group.id, { accessibleInstrumentIds });
    // The same token is injected again, so the page is still that of the member signed in before.
    await page.reload();
    await expect(title).toBeVisible();
  });
});
