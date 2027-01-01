import { readFile } from 'node:fs/promises';

import { replacer } from '@douglasneuroinformatics/libjs';
import { $Json } from '@opendatacapture/schemas/core';
import { $SetupState } from '@opendatacapture/schemas/setup';

import { SubjectGraphPage } from '../pages/_app/datahub/subjects/$subjectId/graph.page';
import { SubjectRecordDetailPage } from '../pages/_app/datahub/subjects/$subjectId/table/$recordId.page';
import { DatahubPage } from '../pages/_app/datahub/subjects/index.page';
import { StartSessionPage } from '../pages/_app/session/start-session.page';
import { HAPPINESS_RECORD } from '../support/constants';
import { expect, test } from '../support/fixtures';

// Title shown on the instrument card in the showcase (`details.title`), which differs from the
// title shown while running it (`clientDetails.title`, "Questionnaire on Happiness").
const INSTRUMENT_TITLE = 'Happiness Questionnaire';

const MEASURE = 'Overall Satisfaction Score';

function dateAndNullableFormBundle({ name, title }: { name: string; title: string }) {
  return `(async () => {
    const runtimeImport = (specifier) => import(globalThis.__resolveImport?.(specifier) ?? specifier);
    const { z } = await runtimeImport('/runtime/v1/zod@3.x/index.js');
    return {
      __runtimeVersion: 1,
      content: {
        dob: { kind: 'date', label: 'Date of Birth' },
        notes: { kind: 'string', label: 'Notes', variant: 'input' }
      },
      details: { description: 'A form with a date field and a nullable field', license: 'Apache-2.0', title: ${JSON.stringify(title)} },
      internal: { edition: 1, name: ${JSON.stringify(name)} },
      kind: 'FORM',
      language: 'en',
      measures: { dob: { kind: 'const', label: 'Reported birthday', ref: 'dob' } },
      tags: [],
      validationSchema: z.object({ dob: z.date(), notes: z.string().nullable() })
    };
  })()`;
}

test.describe('subject detail', () => {
  test('should plot a selected measure on the graph tab for a subject with a completed record', async ({
    api,
    isolatedGroupManager,
    page,
    uniqueId
  }) => {
    const group = await isolatedGroupManager();
    const subjectId = `graph-${uniqueId}`;
    await api.uploadRecords(group.id, await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE'), [
      { data: HAPPINESS_RECORD, date: new Date(), subjectId }
    ]);

    // Raw navigation: the route adds the chart palette to the URL, which `goto`'s exact-URL check
    // would reject.
    await page.goto(`/datahub/subjects/${subjectId}/graph`);
    const graphPage = new SubjectGraphPage(page);
    await graphPage.selectInstrument(INSTRUMENT_TITLE);
    await graphPage.selectMeasure(MEASURE);

    // `.recharts-line-curve` is the path connecting two or more points, which this single-record
    // subject never has; a dot renders per point regardless of count.
    await expect(graphPage.measureDots(MEASURE)).toBeVisible();
  });

  test('should download the graph as a png named after the unscoped subject id', async ({
    api,
    isolatedGroupManager,
    page,
    uniqueId
  }) => {
    const group = await isolatedGroupManager();
    const subjectId = `Lab$graph-${uniqueId}`;
    await api.uploadRecords(group.id, await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE'), [
      { data: HAPPINESS_RECORD, date: new Date(), subjectId }
    ]);

    await page.goto(`/datahub/subjects/${subjectId}/graph`);
    const graphPage = new SubjectGraphPage(page);
    await graphPage.selectInstrument(INSTRUMENT_TITLE);

    const downloadStarted = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    await page.getByRole('menuitem', { exact: true, name: 'PNG' }).click();
    const download = await downloadStarted;
    // The group's `Lab` prefix is dropped, so the file is named after `graph-<id>` alone.
    expect(download.suggestedFilename()).toMatch(new RegExp(`^graph-${uniqueId}_.+\\.png$`));
  });

  test('should show the subject, instrument and results sections of a record', async ({
    api,
    isolatedGroupManager,
    page,
    uniqueId
  }) => {
    const group = await isolatedGroupManager();
    const session = await api.createSession(group.id, { id: `record-${uniqueId}` });
    const record = await api.createRecord(
      group.id,
      await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE'),
      session,
      HAPPINESS_RECORD
    );

    await page.goto(`/datahub/subjects/${session.subjectId}/table/${record.id}`);

    const recordDetailPage = new SubjectRecordDetailPage(page);
    await expect(recordDetailPage.subjectGroupHeading).toBeVisible();
    await expect(recordDetailPage.instrumentGroupHeading).toBeVisible();
    await expect(recordDetailPage.resultsGroupHeading).toBeVisible();
    await expect(page.getByText('Satisfaction With Personal Life')).toBeVisible();
  });

  test('should open the record of a subject whose id contains URL syntax from the data hub', async ({
    api,
    isolatedGroupManager,
    page,
    uniqueId
  }) => {
    const group = await isolatedGroupManager();
    const instrumentId = await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE');
    await api.uploadRecords(group.id, instrumentId, [
      { data: HAPPINESS_RECORD, date: new Date(), subjectId: `2024/001#a?b%41-${uniqueId}` }
    ]);

    const datahubPage = new DatahubPage(page);
    await datahubPage.goto('/datahub/subjects');
    await datahubPage.rows.dblclick();
    await page.getByTestId('select-instrument-dropdown-trigger').click();
    await page.getByRole('option', { name: INSTRUMENT_TITLE }).click();
    await page.getByTestId('subject-table').getByTestId('data-table-row').dblclick();

    await expect(new SubjectRecordDetailPage(page).resultsGroupHeading).toBeVisible();
  });

  test('should not list the records of one subject under the next while those of the next are on their way', async ({
    api,
    isolatedGroupManager,
    page,
    uniqueId
  }) => {
    const group = await isolatedGroupManager();
    const instrumentId = await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE');
    const reasonNotSatisfied = `Reason of the first subject ${uniqueId}`;
    await api.uploadRecords(group.id, instrumentId, [
      {
        data: { ...HAPPINESS_RECORD, isSatisfiedOverall: false, reasonNotSatisfied },
        date: new Date(),
        subjectId: `first-${uniqueId}`
      }
    ]);

    const startSessionPage = new StartSessionPage(page);
    await startSessionPage.goto('/session/start-session');
    await startSessionPage.selectIdentificationMethod('CUSTOM_ID');
    await startSessionPage.fillCustomIdentifier(`second-${uniqueId}`, 'Female');
    await startSessionPage.submitForm();
    await expect(startSessionPage.successMessage).toBeVisible();

    // The session is lost on a reload, so the first subject is reached through the sidebar.
    await startSessionPage.expandNavGroup('Data Hub');
    await page.getByTestId('nav-button-/datahub/subjects').click();
    await new DatahubPage(page).rows.filter({ hasText: 'first' }).dblclick();
    await page.getByTestId('select-instrument-dropdown-trigger').click();
    await page.getByRole('option', { name: INSTRUMENT_TITLE }).click();
    await expect(page.getByText(reasonNotSatisfied)).toBeVisible();

    // Left unanswered, so that anything listed for the second subject is left over from the first.
    await page.route('**/v1/instrument-records?*', () => undefined);
    await page.locator('[data-testid^="nav-button-/datahub/subjects/"]').click();
    await expect(page.getByTestId('page-header')).toContainText('second');
    await expect(page.getByText(reasonNotSatisfied)).toHaveCount(0);
  });

  test('should include fields absent from the first record in the subject table and wide CSV export', async ({
    api,
    isolatedGroupManager,
    page,
    uniqueId
  }) => {
    const group = await isolatedGroupManager();
    const subjectId = `table-union-${uniqueId}`;
    const instrumentId = await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE');
    await api.uploadRecords(group.id, instrumentId, [
      { data: HAPPINESS_RECORD, date: new Date('2026-01-10T12:00:00Z'), subjectId },
      {
        data: { ...HAPPINESS_RECORD, isSatisfiedOverall: false, reasonNotSatisfied: 'Not enough sleep' },
        date: new Date('2026-01-11T12:00:00Z'),
        subjectId
      }
    ]);

    await page.goto(`/datahub/subjects/${subjectId}/table`);
    await page.getByTestId('select-instrument-dropdown-trigger').click();
    await page.getByRole('option', { name: INSTRUMENT_TITLE }).click();

    const cells = page.getByTestId('subject-table-cell-reasonNotSatisfied');
    await expect(cells).toHaveCount(2);
    await expect(cells.filter({ hasText: 'Not enough sleep' })).toHaveCount(1);
    await expect(cells.filter({ hasText: 'undefined' })).toHaveCount(0);

    const downloadStarted = page.waitForEvent('download', (d) => d.suggestedFilename().endsWith('.csv'));
    await page.getByRole('button', { name: 'Download' }).click();
    await page.getByRole('menuitem', { exact: true, name: 'CSV' }).click();
    const download = await downloadStarted;
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv.split(/\r?\n/)[0]).toContain('reasonNotSatisfied');
    expect(csv).toContain('Not enough sleep');
  });

  test('should export date fields unquoted and null fields as empty cells in wide CSV downloads', async ({
    api,
    isolatedGroupManager,
    page,
    uniqueId
  }) => {
    const customTitle = `Date Export ${uniqueId}`;
    const instrumentId = await api.createInstrument(
      dateAndNullableFormBundle({ name: `DATE_EXPORT_${uniqueId}`, title: customTitle })
    );
    const group = await isolatedGroupManager();
    const subjectId = `date-export-${uniqueId}`;
    await api.uploadRecords(group.id, instrumentId, [
      {
        data: $Json.parse(
          JSON.parse(JSON.stringify({ dob: new Date('2000-01-02T00:00:00.000Z'), notes: null }, replacer))
        ),
        date: new Date('2026-01-15T00:00:00.000Z'),
        subjectId
      }
    ]);

    await page.goto(`/datahub/subjects/${subjectId}/table`);
    await page.getByTestId('select-instrument-dropdown-trigger').click();
    await page.getByRole('option', { name: customTitle }).click();

    const downloadStarted = page.waitForEvent('download', (d) => d.suggestedFilename().endsWith('.csv'));
    await page.getByRole('button', { name: 'Download' }).click();
    await page.getByRole('menuitem', { exact: true, name: 'CSV' }).click();
    const download = await downloadStarted;
    const csv = await readFile(await download.path(), 'utf8');
    const [, dataRow] = csv.split(/\r?\n/);
    expect(dataRow).toContain(',2026-01-15T00:00:00.000Z,');
    expect(dataRow).toMatch(/,2000-01-02,$/);
    expect(csv).not.toContain('"2000-01-02');
    expect(dataRow).not.toContain('null');

    await page.getByTestId('subject-table-cell-dob').dblclick();
    await expect(page.getByText('Reported birthday', { exact: true })).toBeVisible();
    await expect(page.getByText('2000-01-02', { exact: true })).toBeVisible();
  });
});

test.describe('local collection times', () => {
  test.use({ timezoneId: 'America/Santiago' });

  test('should show and export the same local time when a collection falls on the previous day', async ({
    api,
    isolatedGroupManager,
    page,
    uniqueId
  }) => {
    const group = await isolatedGroupManager();
    const subjectId = `local-${uniqueId}`;
    const instrumentId = await api.findInstrumentIdByName('DNP_HAPPINESS_QUESTIONNAIRE');
    await api.uploadRecords(group.id, instrumentId, [
      { data: HAPPINESS_RECORD, date: new Date('2026-04-05T03:30:00.123Z'), subjectId }
    ]);

    // Override the setting only for this browser. Other workers share the same instance.
    await page.route('**/v1/setup', async (route) => {
      const response = await route.fetch();
      const setup = $SetupState.parse(await response.json());
      await route.fulfill({ json: { ...setup, displayTimeZone: 'local' }, response });
    });
    await page.goto(`/datahub/subjects/${subjectId}/table`);
    await page.getByTestId('select-instrument-dropdown-trigger').click();
    await page.getByRole('option', { name: INSTRUMENT_TITLE }).click();

    const local = '2026-04-04T23:30:00.123-04:00';
    await expect(page.getByTestId('subject-table').getByTitle(local)).toHaveText('2026-04-04');
    const started = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    await page.getByRole('menuitem', { exact: true, name: 'JSON' }).click();
    const rows: unknown = JSON.parse(await readFile(await (await started).path(), 'utf8'));
    expect(rows).toMatchObject([{ Date: local }]);

    // In Santiago this is the second 23:30 on April 4. Both occurrences belong to the same day.
    const dataHub = new DatahubPage(page);
    await dataHub.goto('/datahub/subjects');
    await dataHub.selectCollectedWindow('custom');
    await page.getByTestId('datahub-filter-collected-max').fill('2026-04-04');
    await expect(dataHub.rows).toHaveCount(1);
  });
});
