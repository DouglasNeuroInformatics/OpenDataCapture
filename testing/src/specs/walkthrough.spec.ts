import { expect, test } from '../support/fixtures';

/**
 * The walkthrough is left to open itself here, which the suite suppresses for every other spec. It is
 * the only tier that can see the thing the walkthrough is: each step has to find the element it
 * describes, and that element has to end up lit above the walkthrough's own dimmed page. A unit test
 * cannot tell either way, since happy-dom has no layout.
 */
test.use({ appState: { isDisclaimerAccepted: true, isWalkthroughComplete: false } });

/** More steps than any walkthrough has, so a walk that never ends fails rather than hangs. */
const STEP_LIMIT = 30;

const SPOTLIT = '[data-spotlight="true"]';

/** The walkthrough's own overlay, which every target has to end up above. */
const OVERLAY_Z_INDEX = 30;

test.describe('walkthrough', () => {
  test('should light the element every step describes, above its own dimmed page', async ({
    api,
    isolatedGroupManager,
    page
  }) => {
    // Every tutorial is walked here rather than one per test, because each walk has to start from a
    // signed-in dashboard with the welcome tutorial already out of the way.
    test.slow();
    const lookupFailures: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('Failed to find element with query')) {
        lookupFailures.push(message.text());
      }
    });
    // A tutorial creates nothing. Each step is advanced with Enter below, and a control the page has
    // focused - the create dialog focuses its own submit button - would take that keystroke and send
    // the invented subject to the API, which refuses it with a 422.
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && /\/v1\/(assignments|sessions)/.test(request.url())) {
        writes.push(request.url());
      }
    });

    // The bulk tutorial points at the subject picker, which has nothing in it for a group with no
    // subjects; a group of this test's own carries the one it seeds without touching another spec's.
    const group = await isolatedGroupManager();
    await api.createSubject(group.id);
    await page.goto('/dashboard');
    const sidebar = page.getByTestId('sidebar');
    const card = page.getByTestId('walkthrough-card');
    await expect(card).toBeVisible();

    const next = page.getByTestId('walkthrough-next');
    const walk = async (walkthrough: string) => {
      await expect(page.locator(SPOTLIT)).toBeVisible();
      await expect(next).toBeFocused();
      await page.keyboard.press('Enter');
      await page.getByTestId('walkthrough-back').click();
      await expect(next).toBeFocused();
      let steps = 0;
      while (await next.isVisible()) {
        const spotlit = page.locator(SPOTLIT);
        await expect(spotlit).toBeVisible();
        // Raised above the overlay rather than painted under it: a static element ignores a z-index
        // unless it is positioned or a flex or grid item.
        const style = await spotlit.evaluate((node) => {
          const { position, zIndex } = getComputedStyle(node);
          return { position, zIndex: Number(zIndex) };
        });
        expect(style.zIndex).toBeGreaterThan(OVERLAY_Z_INDEX);
        expect(style.position).not.toBe('static');
        // The card never hides the whole of the element its step is describing. A target at the
        // foot of a long page used to end up under it: the card is placed below the target, and
        // the viewport, which the card is held inside, pushed it straight back over it. Polled,
        // because the card animates from wherever the step before it left it, and on the way it
        // passes over the page.
        await expect(async () => {
          const cardBox = (await card.boundingBox())!;
          const targetBox = (await spotlit.boundingBox())!;
          const hidesTarget =
            cardBox.x <= targetBox.x &&
            cardBox.y <= targetBox.y &&
            cardBox.x + cardBox.width >= targetBox.x + targetBox.width &&
            cardBox.y + cardBox.height >= targetBox.y + targetBox.height;
          expect(hidesTarget, `${walkthrough} step ${steps + 1}`).toBe(false);
        }).toPass({ timeout: 5000 });
        await expect(next).toBeFocused();
        await page.keyboard.press('Enter');
        steps++;
        expect(steps).toBeLessThan(STEP_LIMIT);
      }
      // Named, so a walk that loses its card says which tutorial was being walked.
      await expect(page.getByTestId('walkthrough-done'), walkthrough).toBeVisible();
      await expect(page.getByTestId('walkthrough-done')).toBeFocused();
    };

    // Every tutorial on offer is walked, not only the one that opens by itself: the others are the
    // ones that drive the app between steps, and light a drawn screen and a sidebar group rather
    // than the plain page elements this one points at.
    const WELCOME_OPTION = 'walkthrough-option-WELCOME';
    await walk(WELCOME_OPTION);
    await page.getByTestId('walkthrough-done').click();
    const picker = page.getByTestId('walkthrough-picker');
    const openPicker = async () => {
      await sidebar.getByTestId('user-dropup-trigger').click();
      await page.getByTestId('user-dropup-tutorial').click();
      await expect(picker).toBeVisible();
    };

    await openPicker();
    const options = await picker
      .locator('[data-testid^="walkthrough-option-"]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')!));
    expect(options).toContain(WELCOME_OPTION);
    expect(options.length).toBeGreaterThan(1);
    await page.keyboard.press('Escape');
    await expect(picker).toBeHidden();

    // The welcome tutorial has just been walked as it opens itself, which is the only way it differs.
    for (const option of options.filter((name) => name !== WELCOME_OPTION)) {
      await openPicker();
      await picker.getByTestId(option).click();
      // The picker holds the rest of the page out of the accessibility tree while it is open, card
      // and all, so a walk begun before it has gone finds none of the card's own controls.
      await expect(picker).toBeHidden();
      await expect(card).toBeVisible();
      await walk(option);
      await page.getByTestId('walkthrough-done').click();
      await expect(card, option).toBeHidden();
    }

    expect(lookupFailures).toEqual([]);
    expect(writes).toEqual([]);
  });

  test('should let the account menu choose which walkthrough to run', async ({ getPageModel, page }) => {
    const dashboardPage = await getPageModel('/dashboard');
    const card = page.getByTestId('walkthrough-card');
    await expect(card).toBeVisible();
    await page.getByTestId('walkthrough-close').click();
    await expect(card).toBeHidden();

    await dashboardPage.sidebar.getByTestId('user-dropup-trigger').click();
    await page.getByTestId('user-dropup-tutorial').click();
    const picker = page.getByTestId('walkthrough-picker');
    await expect(picker).toBeVisible();

    // The welcome walkthrough is the one every instance offers, whatever it has switched on.
    await picker.getByTestId('walkthrough-option-WELCOME').click();
    await expect(picker).toBeHidden();
    await expect(card).toBeVisible();
    await expect(page.locator(SPOTLIT)).toBeVisible();
  });
});
