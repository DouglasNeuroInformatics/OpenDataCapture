import type { $CreateAssignmentData } from '@opendatacapture/schemas/assignment';
import type { BrowserContext } from '@playwright/test';

import { RenderInstrumentPage } from '../pages/_app/instruments/render/$id.page';
import { gatewayRefreshInterval } from '../support/env';
import { expect, test } from '../support/fixtures';

import type { ApiClient } from '../support/api-client';

/** Administers the Happiness Questionnaire twice, so one assignment produces two records. */
const SERIES_INSTRUMENT_TITLE = 'Happiness Questionnaire (Repeated)';

/**
 * How long the API's gateway synchronizer may take to sweep a completed assignment across. It runs
 * every `gatewayRefreshInterval`, but a pass is slow locally under fullyParallel.
 */
const SYNC_TIMEOUT = 15 * gatewayRefreshInterval;

const CHALLENGE_TIMEOUT = 120_000;

/** Seeds a new group with one subject and an outstanding assignment for it, over the API. */
async function seedAssignment(
  api: ApiClient,
  {
    millisecondsUntilExpiry = 86_400_000,
    ...data
  }: Pick<$CreateAssignmentData, 'instrumentId' | 'redirectUrl'> & { millisecondsUntilExpiry?: number }
) {
  const group = await api.createGroup();
  const subjectId = await api.createSubject(group.id);
  return api.createAssignment({
    expiresAt: new Date(Date.now() + millisecondsUntilExpiry),
    // With a time zone the link expires at that moment; without one it stays open until the day is over everywhere.
    expiryTimeZone: 'UTC',
    groupId: group.id,
    subjectId,
    ...data
  });
}

/** Opens the link the patient was sent in a page of its own, as they would receive it out of band. */
async function openAssignment(context: BrowserContext, url: string) {
  const gatewayPage = await context.newPage();
  await gatewayPage.goto(url);
  return { gatewayInstrument: new RenderInstrumentPage(gatewayPage), gatewayPage };
}

/**
 * Solves the Cap proof-of-work that gates submission (a custom element, which Playwright reaches
 * through its open shadow root).
 */
async function solveChallenge({ gatewayInstrument, gatewayPage }: Awaited<ReturnType<typeof openAssignment>>) {
  await expect(gatewayInstrument.beginButton).toBeDisabled();
  await gatewayPage.getByRole('button', { name: "Click to verify you're a human" }).click();
}

async function openVerifiedAssignment(context: BrowserContext, url: string) {
  const assignmentPage = await openAssignment(context, url);
  await solveChallenge(assignmentPage);
  await expect(assignmentPage.gatewayInstrument.beginButton).toBeEnabled({ timeout: CHALLENGE_TIMEOUT });
  return assignmentPage;
}

// Each spans two origins and waits on the Cap proof-of-work, so it needs more than the default budget.
test.describe.configure({ timeout: 180_000 });

test.describe('gateway remote assignment', () => {
  test.use({ actingRole: 'ADMIN' });

  test('should let a patient complete an assignment and report it back to the clinician', async ({
    api,
    context,
    getPageModel
  }) => {
    const assignment = await seedAssignment(api, {
      instrumentId: await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE')
    });
    const { gatewayInstrument, gatewayPage } = await openAssignment(context, assignment.url);
    // The first solved challenge comes to nothing, as when the connection drops, and has to be offered again.
    await gatewayPage.route('**/api/auth/verify', (route) => route.abort(), { times: 1 });
    await solveChallenge({ gatewayInstrument, gatewayPage });
    await expect(gatewayPage.getByRole('status')).toContainText('Verification failed. Try again.', {
      timeout: CHALLENGE_TIMEOUT
    });
    await solveChallenge({ gatewayInstrument, gatewayPage });
    await expect(gatewayInstrument.beginButton).toBeEnabled({ timeout: CHALLENGE_TIMEOUT });
    await gatewayInstrument.begin();

    // Submitting empty first, before answering, so the expensive Cap proof-of-work above covers
    // this too. The gateway registers the shared zod error maps in `entry-client.tsx`; without that
    // a patient sees zod's untranslated default here regardless of the language they chose.
    await gatewayInstrument.submit();
    await expect(gatewayInstrument.errorMessages.first()).toBeVisible();
    for (const message of await gatewayInstrument.errorMessages.allTextContents()) {
      expect(message).toBe('This field is required');
    }
    await expect(gatewayInstrument.errorSummary).toBeVisible();

    await gatewayInstrument.completeHappinessQuestionnaire();
    await gatewayInstrument.submit();
    await expect(gatewayInstrument.savedNotice).toBeVisible();
    await expect(gatewayInstrument.summaryHeading).toBeVisible();
    await expect(gatewayInstrument.errorSummary).toHaveCount(0);
    // Created without a redirect URL, so the subject is left on the completion screen.
    await expect(gatewayPage.getByTestId('completion-redirect')).toHaveCount(0);
    await gatewayPage.close();

    // The completion reaches the API on the synchronizer's next pass, not with the submission.
    const findStatus = async () => {
      const assignments = await api.findAssignments(assignment.subjectId);
      return assignments.find(({ id }) => id === assignment.id)?.status;
    };
    await expect.poll(findStatus, { timeout: SYNC_TIMEOUT }).toBe('COMPLETE');

    const assignmentsPage = await getPageModel('/datahub/subjects/$subjectId/assignments', {
      subjectId: assignment.subjectId
    });
    await expect(assignmentsPage.assignmentRows).toHaveCount(1);
    await expect(assignmentsPage.assignmentRows).toContainText('Complete');
  });
});

test.describe('gateway assignment expiry', () => {
  test('should stop opening a link once it has expired, but still take the answers of a page already open', async ({
    api,
    context
  }) => {
    const assignment = await seedAssignment(api, {
      instrumentId: await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE'),
      millisecondsUntilExpiry: 20_000
    });
    const { gatewayInstrument, gatewayPage } = await openAssignment(context, assignment.url);
    await expect(gatewayInstrument.beginButton).toBeVisible();

    const latePage = await context.newPage();
    await expect(async () => {
      const response = await latePage.goto(assignment.url);
      expect(response?.status()).toBe(410);
    }).toPass({ timeout: 60_000 });
    await expect(latePage.getByTestId('gateway-unavailable')).toContainText('Link Expired');

    await solveChallenge({ gatewayInstrument, gatewayPage });
    await expect(gatewayInstrument.beginButton).toBeEnabled({ timeout: CHALLENGE_TIMEOUT });
    await gatewayInstrument.begin();
    await gatewayInstrument.completeHappinessQuestionnaire();
    await gatewayInstrument.submit();
    await expect(gatewayInstrument.savedNotice).toBeVisible();
  });
});

test.describe('gateway assignment records', () => {
  test('should link one record of each item of a remote series to its assignment, even when one is submitted twice, record its completion, and send the subject on to its redirect URL', async ({
    api,
    context,
    uniqueId
  }) => {
    const redirectUrl = `https://redirect.example.test/done/${uniqueId}`;
    const assignment = await seedAssignment(api, {
      instrumentId: await api.findInstrumentIdByTitle(SERIES_INSTRUMENT_TITLE),
      redirectUrl
    });

    const { gatewayInstrument, gatewayPage } = await openVerifiedAssignment(context, assignment.url);
    // The site the subject is sent back to is not part of the stack, so answer for it here.
    await gatewayPage.route('https://redirect.example.test/**', (route) => {
      return route.fulfill({ body: '<h1>Study portal</h1>', contentType: 'text/html' });
    });
    // The gateway stores the first item but the page never hears so, as when the connection drops.
    await gatewayPage.route(
      '**/api/assignments/*',
      async (route) => {
        await route.fetch();
        await route.abort();
      },
      { times: 1 }
    );
    await gatewayInstrument.begin();
    await gatewayInstrument.completeHappinessQuestionnaire();
    await gatewayInstrument.submit();
    await expect(gatewayPage.getByRole('status')).toContainText('The request could not be completed.');
    // Submitted again, it is refused, and the series resumes at the second item without another Cap challenge.
    await gatewayInstrument.submit();
    await expect(gatewayPage.getByTestId('series-resume-notice')).toBeVisible();
    await gatewayInstrument.begin();
    await expect(gatewayInstrument.happinessSatisfiedRadio).not.toBeChecked();
    await gatewayInstrument.completeHappinessQuestionnaire();
    await gatewayInstrument.submit();
    await expect(gatewayInstrument.seriesCompletionHeading).toBeVisible();

    // The completion screen offers the redirect, so the subject sees it before leaving. Following
    // the link rather than waiting out the countdown; CompletionRedirect.test.tsx owns the timer.
    // The notification of the lost first submission can still sit over the link, so follow it from the keyboard.
    await gatewayPage.getByTestId('completion-redirect-link').press('Enter');
    await gatewayPage.waitForURL(redirectUrl);
    await expect(gatewayPage.getByRole('heading', { name: 'Study portal' })).toBeVisible();
    await gatewayPage.close();

    // The status and completion date are written after the records, in the same synchronizer pass.
    const findSyncedState = async () => {
      const [records, assignments] = await Promise.all([
        api.findRecordsBySubject(assignment.subjectId),
        api.findAssignments(assignment.subjectId)
      ]);
      return {
        completedAt: assignments.find(({ id }) => id === assignment.id)?.completedAt,
        linkedRecordCount: records.filter(({ assignmentId }) => assignmentId === assignment.id).length
      };
    };
    await expect
      .poll(findSyncedState, { timeout: SYNC_TIMEOUT })
      .toEqual({ completedAt: expect.any(String), linkedRecordCount: 2 });
  });
});

test.describe('gateway subject deletion', () => {
  test("should explain that a subject's assignment link is not active once the subject is force-deleted", async ({
    adminToken,
    api,
    apiRequestContext
  }) => {
    const assignment = await seedAssignment(api, {
      instrumentId: await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE')
    });
    expect((await apiRequestContext.get(assignment.url)).status()).toBe(200);

    const deletion = await apiRequestContext.delete(
      `/api/v1/subjects/${encodeURIComponent(assignment.subjectId)}?force=true`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(deletion.status()).toBe(200);

    // The link dies only once the synchronizer's next pass sweeps the gateway's copy.
    const openInFrench = async () => {
      const response = await apiRequestContext.get(`${assignment.url}?lang=fr`);
      return { body: await response.text(), status: response.status() };
    };
    await expect
      .poll(openInFrench, { timeout: SYNC_TIMEOUT })
      .toEqual({ body: expect.stringContaining('Lien inactif'), status: 404 });
  });
});
