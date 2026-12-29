import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InstrumentTable } from '@/components/InstrumentTable/InstrumentTable';
import type { InstrumentRow } from '@/components/InstrumentTable/InstrumentTable';
import { instrumentInfoQueryOptions } from '@/hooks/useInstrumentInfoQuery';
import { savedTableViews } from '@/services/table-views';

import '@/services/i18n';

const mocks = vi.hoisted(() => ({
  addNotification: vi.fn(),
  download: vi.fn(),
  downloadExcel: vi.fn(),
  instrumentInfo: [] as {
    createdAt?: Date;
    details: { authors?: string[]; description?: string; title: string };
    id: string;
    internal?: { edition: number; name: string };
    kind: string;
    seriesItems?: { id: string }[];
  }[],
  preview: { current: null as null | { item: unknown; items: unknown; onClose: () => void } },
  useSuspenseInstrumentInfoQuery: vi.fn()
}));

vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: { tableColorMode: 'tags' } }) }));
vi.mock('@douglasneuroinformatics/libui/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@douglasneuroinformatics/libui/hooks')>()),
  useDownload: () => mocks.download,
  useNotificationsStore: (selector: (store: { addNotification: typeof mocks.addNotification }) => unknown) => {
    return selector({ addNotification: mocks.addNotification });
  }
}));
vi.mock('@/utils/excel', () => ({ downloadSubjectTableExcel: mocks.downloadExcel }));
// The dialog fetches the instrument bundle to render it; what matters here is the item built for it.
vi.mock('@/components/InstrumentPreviewDialog', () => ({
  InstrumentPreviewDialog: (props: { item: unknown; items: unknown; onClose: () => void }) => {
    mocks.preview.current = props;
    return <button data-testid="close-preview" type="button" onClick={props.onClose} />;
  }
}));
// The table resolves a row's full details for the preview dialog, which a row only names by id.
vi.mock('@/hooks/useSuspenseInstrumentInfoQuery', () => ({
  useSuspenseInstrumentInfoQuery: mocks.useSuspenseInstrumentInfoQuery
}));

const row = (overrides: Partial<InstrumentRow> = {}): InstrumentRow => ({
  edition: 1,
  id: 'hq-1',
  kind: 'FORM',
  lastCollectedAt: new Date('2025-02-02'),
  recordCount: 3,
  source: null,
  subjectCount: 2,
  title: 'Happiness Questionnaire',
  ...overrides
});

const renderTable = (rows: InstrumentRow[], onOpen = vi.fn()) => {
  render(<InstrumentTable rows={rows} tableName="instruments" onOpen={onOpen} />);
  return onOpen;
};

const renderTableWithRecordExport = (rows: InstrumentRow[]) => {
  const recordExport = vi.fn();
  render(<InstrumentTable recordExport={recordExport} rows={rows} tableName="instruments" onOpen={vi.fn()} />);
  return recordExport;
};

const openExport = () => fireEvent.keyDown(screen.getByRole('button', { name: 'Download' }), { key: 'Enter' });

const exportItems = () => screen.queryAllByRole('menuitem').map((item) => item.textContent);

const listedTitles = () => {
  return screen
    .queryAllByTestId('data-table-row')
    .map((tableRow) => tableRow.querySelector('div')!.textContent?.trim() ?? '');
};

const openFilters = () => fireEvent.keyDown(screen.getByTestId('instrument-table-filters-trigger'), { key: 'Enter' });

const openRowMenu = () => fireEvent.keyDown(screen.getAllByTestId('row-actions-trigger')[0]!, { key: 'Enter' });

const openPreview = () => {
  openRowMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Preview' }));
};

describe('InstrumentTable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The table restores the sort it was left with, so one test's sort would carry into the next.
    savedTableViews.clear();
    mocks.instrumentInfo = [];
    mocks.preview.current = null;
    mocks.useSuspenseInstrumentInfoQuery.mockImplementation(() => ({ data: mocks.instrumentInfo }));
    i18n.changeLanguage('en');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('should list a row per instrument it is given', () => {
    renderTable([row(), row({ id: 'stroop-1', kind: 'INTERACTIVE', title: 'Stroop Task' })]);
    expect(listedTitles()).toStrictEqual(['Happiness Questionnaire', 'Stroop Task']);
  });

  it('should open in title order, so an instrument can be found in a catalog of many', () => {
    renderTable([
      row({ id: 'zi-1', title: 'Zebra Inventory' }),
      row({ edition: null, id: 'series-1', kind: 'SERIES', title: 'Mood Series' }),
      row({ id: 'as-1', title: 'Anxiety Scale' })
    ]);
    expect(listedTitles()).toStrictEqual(['Anxiety Scale', 'Mood Series', 'Zebra Inventory']);
  });

  // Every edition of an instrument is its own row under one title, so the title alone leaves them
  // tied and in whatever order the catalog was imported in. The counts and the date are shared so
  // that the only single digits in a row are its edition.
  it('should stack the rows of one title by edition, an absent edition first', () => {
    const tied = { recordCount: 9, subjectCount: 7 };
    renderTable([
      row({ ...tied, edition: 2, id: 'hq-2' }),
      row({ ...tied, edition: null, id: 'hq-series', kind: 'SERIES' }),
      row({ ...tied, edition: 1, id: 'hq-1' })
    ]);
    const rows = screen.queryAllByTestId('data-table-row');
    expect(within(rows[0]!).getByText('None')).toBeTruthy();
    expect(within(rows[1]!).getByText('1')).toBeTruthy();
    expect(within(rows[2]!).getByText('2')).toBeTruthy();
  });

  it('should show the record and subject counts as given, not one derived from the other', () => {
    renderTable([row({ recordCount: 3, subjectCount: 2 })]);
    const cells = screen.getAllByTestId('data-table-row')[0]!.textContent;
    expect(cells).toContain('3');
    expect(cells).toContain('2');
  });

  it('should tag the kind with its translated name rather than the stored enum', () => {
    renderTable([row({ kind: 'INTERACTIVE' })]);
    expect(screen.getByTestId('instrument-cell-kind').textContent).toBe('Interactive');
  });

  // The filter menu narrows on the same values the cells show, so offering the raw enum there while
  // the cell is translated would read as two different vocabularies for one column.
  it('should offer translated kind names in the filter menu', () => {
    renderTable([row()]);
    openFilters();
    expect(screen.getByTestId('instrument-table-filter-kind-INTERACTIVE').textContent).toBe('Interactive');
    expect(screen.getByTestId('instrument-table-filter-kind-SERIES').textContent).toBe('Series');
  });

  it('should hide an instrument whose kind is unchecked', () => {
    renderTable([row(), row({ id: 'stroop-1', kind: 'INTERACTIVE', title: 'Stroop Task' })]);
    openFilters();
    fireEvent.click(screen.getByTestId('instrument-table-filter-kind-FORM'));
    expect(listedTitles()).toStrictEqual(['Stroop Task']);
  });

  it('should initialize the minimum records input from the controlled value', () => {
    render(
      <InstrumentTable
        minRecords={5}
        rows={[row({ recordCount: 3 }), row({ id: 'hq-2', recordCount: 10, title: 'Big Study' })]}
        tableName="instruments"
        onOpen={vi.fn()}
      />
    );
    openFilters();
    const input: HTMLInputElement = screen.getByTestId('instrument-table-filter-min-records');
    expect(input.value).toBe('5');
    expect(listedTitles()).toStrictEqual(['Big Study']);
  });

  it('should ask for the numeric keypad on the minimum records filter', () => {
    renderTable([row()]);
    openFilters();
    const input: HTMLInputElement = screen.getByTestId('instrument-table-filter-min-records');
    expect(input.inputMode).toBe('numeric');
  });

  it('should list only instruments holding at least the minimum number of records', () => {
    renderTable([row(), row({ id: 'never-1', recordCount: 0, subjectCount: 0, title: 'Never Collected' })]);
    openFilters();
    fireEvent.change(screen.getByTestId('instrument-table-filter-min-records'), { target: { value: '1' } });
    expect(listedTitles()).toStrictEqual(['Happiness Questionnaire']);
  });

  it('should list every instrument again when the minimum record count is cleared', () => {
    renderTable([row(), row({ id: 'never-1', recordCount: 0, subjectCount: 0, title: 'Never Collected' })]);
    openFilters();
    const minRecords = screen.getByTestId('instrument-table-filter-min-records');
    fireEvent.change(minRecords, { target: { value: '1' } });
    fireEvent.change(minRecords, { target: { value: '' } });
    expect(listedTitles()).toStrictEqual(['Happiness Questionnaire', 'Never Collected']);
  });

  it('should exclude an instrument whose record count falls short of the minimum', () => {
    renderTable([row({ recordCount: 3 })]);
    openFilters();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Records At Least:' }), { target: { value: '4' } });
    expect(listedTitles()).toStrictEqual([]);
  });

  it('should hide an instrument last collected outside the chosen window', () => {
    renderTable([
      row({ lastCollectedAt: new Date('2020-01-01') }),
      row({ id: 'recent-1', lastCollectedAt: new Date(), title: 'Recently Collected' })
    ]);
    openFilters();
    fireEvent.change(screen.getByTestId('instrument-table-filter-collected-preset'), {
      target: { value: 'pastMonth' }
    });
    expect(listedTitles()).toStrictEqual(['Recently Collected']);
  });

  // An instrument nothing was collected for has no date to compare, so a window cannot admit it,
  // but "any time" must leave it listed.
  it('should keep a never-collected instrument only while the window is any time', () => {
    renderTable([row({ id: 'never-1', lastCollectedAt: null, title: 'Never Collected' })]);
    openFilters();
    expect(listedTitles()).toStrictEqual(['Never Collected']);
    fireEvent.change(screen.getByTestId('instrument-table-filter-collected-preset'), {
      target: { value: 'pastYear' }
    });
    expect(listedTitles()).toStrictEqual([]);
  });

  it('should narrow to an explicit window when the preset is custom', () => {
    renderTable([
      row({ lastCollectedAt: new Date('2025-02-02') }),
      row({ id: 'old-1', lastCollectedAt: new Date('2021-01-01'), title: 'Older' })
    ]);
    openFilters();
    fireEvent.change(screen.getByTestId('instrument-table-filter-collected-preset'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByTestId('instrument-table-filter-collected-min'), {
      target: { value: '2024-01-01' }
    });
    expect(listedTitles()).toStrictEqual(['Happiness Questionnaire']);
  });

  // Offered by the table itself rather than by each listing, so the hub index and a series' member
  // list both have it instead of only whichever page remembered to wire it up.
  it('should offer a preview beside view in every row menu', () => {
    renderTable([row()]);
    fireEvent.keyDown(screen.getAllByTestId('row-actions-trigger')[0]!, { key: 'Enter' });
    expect(screen.queryAllByRole('menuitem').map((item) => item.textContent)).toStrictEqual(['View', 'Preview']);
  });

  it('should open an instrument when its row is double-clicked', () => {
    const onOpen = renderTable([row()]);
    fireEvent.doubleClick(screen.getAllByTestId('data-table-row')[0]!);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'hq-1' }));
  });

  // Sorting is the only way to find an instrument in a long catalog without searching for it, so the
  // header has to reorder the rows rather than merely render a chevron. The table opens in title
  // order, so the first click reverses it rather than repeating what is already on screen.
  it('should reverse the rows by title, and restore them, as the Instrument header is clicked', () => {
    renderTable([
      row({ id: 'beta', title: 'Beta' }),
      row({ id: 'alpha', title: 'Alpha' }),
      row({ id: 'gamma', title: 'Gamma' })
    ]);
    const header = within(screen.getByTestId('data-table-head')).getByText('Instrument').closest('button')!;
    expect(listedTitles()).toStrictEqual(['Alpha', 'Beta', 'Gamma']);
    fireEvent.click(header);
    expect(listedTitles()).toStrictEqual(['Gamma', 'Beta', 'Alpha']);
    fireEvent.click(header);
    expect(listedTitles()).toStrictEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('should match the search against the instrument title', () => {
    renderTable([row(), row({ id: 'stroop-1', title: 'Stroop Task' })]);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'stroop' } });
    expect(listedTitles()).toStrictEqual(['Stroop Task']);
  });

  // A download whose columns arrive in a different order than the table just showed makes the
  // reader re-find every field, so the header order follows the column order rather than the
  // alphabet `perfectionist/sort-objects` would impose on an object literal.
  it('should order the exported columns the way the table shows them', () => {
    renderTable([row()]);
    openExport();
    fireEvent.click(screen.getByTestId('instrument-table-export-listing-CSV'));
    const [, getContents] = mocks.download.mock.lastCall!;
    const [header] = (getContents as () => string)().split('\r\n');
    expect(header).toBe('Instrument,Subjects,Records,LastCollected,Kind,Edition,Source');
  });

  it('should preserve the full collection timestamp in the instrument listing', () => {
    const collectedAt = '2025-02-02T15:42:17.123Z';
    renderTable([row({ lastCollectedAt: new Date(collectedAt) })]);
    openExport();
    fireEvent.click(screen.getByTestId('instrument-table-export-listing-Excel'));
    expect(mocks.downloadExcel.mock.lastCall?.[1]).toMatchObject([{ LastCollected: collectedAt }]);
  });

  it('should name the absence rather than leaving a blank cell for a never-collected instrument', () => {
    renderTable([row({ edition: null, lastCollectedAt: null })]);
    openExport();
    fireEvent.click(screen.getByTestId('instrument-table-export-listing-JSON'));
    const [, getContents] = mocks.download.mock.lastCall!;
    const [exported] = JSON.parse((getContents as () => string)()) as { Edition: string; LastCollected: string }[];
    expect(exported!.LastCollected).toBe('None');
    expect(exported!.Edition).toBe('None');
  });

  // The export is of what the table is listing, so a filtered view and its download agree.
  it('should export only the rows left after filtering', () => {
    renderTable([row(), row({ id: 'stroop-1', kind: 'INTERACTIVE', title: 'Stroop Task' })]);
    openFilters();
    fireEvent.click(screen.getByTestId('instrument-table-filter-kind-FORM'));
    // The open filter menu makes the rest of the page inert, so it has to be dismissed first.
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    openExport();
    fireEvent.click(screen.getByTestId('instrument-table-export-listing-CSV'));
    const [, getContents] = mocks.download.mock.lastCall!;
    const csv = (getContents as () => string)();
    expect(csv).toContain('Stroop Task');
    expect(csv).not.toContain('Happiness Questionnaire');
  });

  // The hub index lists unrelated instruments, so there is no one set of records a single file
  // could describe — only a series' own page supplies the second section.
  it('should offer only the listing formats when no record export is supplied', () => {
    renderTable([row()]);
    openExport();
    expect(screen.queryByText('Subject Data')).toBeNull();
    expect(exportItems()).toStrictEqual(['CSV', 'JSON', 'Excel']);
  });

  // With nothing to tell it apart from, the heading only repeats what the button said.
  it('should leave the menu unheaded when it holds a single section', () => {
    renderTable([row()]);
    openExport();
    expect(screen.queryByText('Instrument List')).toBeNull();
  });

  it('should hand the listing to the spreadsheet writer rather than downloading it as text', () => {
    renderTable([row()]);
    openExport();
    fireEvent.click(screen.getByTestId('instrument-table-export-listing-Excel'));
    expect(mocks.downloadExcel).toHaveBeenCalledWith(
      expect.stringMatching(/\.xlsx$/),
      [expect.objectContaining({ Instrument: 'Happiness Questionnaire' })],
      'Instruments'
    );
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('should name the repository an imported instrument came from, and call a manual one manual', () => {
    renderTable([row({ source: 'odc-instruments' }), row({ id: 'manual-1', source: null, title: 'Manual' })]);
    openExport();
    fireEvent.click(screen.getByTestId('instrument-table-export-listing-JSON'));
    const [, getContents] = mocks.download.mock.lastCall!;
    const exported = JSON.parse((getContents as () => string)()) as { Source: string }[];
    expect(exported.map((entry) => entry.Source)).toStrictEqual(['odc-instruments', 'manual']);
  });

  // An empty file is indistinguishable from a broken download, so the filter is reported instead.
  it('should report that there is nothing to export rather than saving an empty file', () => {
    renderTable([row()]);
    openFilters();
    fireEvent.change(screen.getByTestId('instrument-table-filter-min-records'), { target: { value: '99' } });
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    openExport();
    fireEvent.click(screen.getByTestId('instrument-table-export-listing-CSV'));
    expect(mocks.addNotification).toHaveBeenCalledWith({ message: 'There is nothing to export.', type: 'error' });
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('should list an instrument again when its kind is checked back on', () => {
    renderTable([row(), row({ id: 'stroop-1', kind: 'INTERACTIVE', title: 'Stroop Task' })]);
    openFilters();
    fireEvent.click(screen.getByTestId('instrument-table-filter-kind-FORM'));
    expect(listedTitles()).toStrictEqual(['Stroop Task']);
    fireEvent.click(screen.getByTestId('instrument-table-filter-kind-FORM'));
    expect(listedTitles()).toStrictEqual(['Happiness Questionnaire', 'Stroop Task']);
  });

  it('should mark the row that was clicked as the highlighted one', () => {
    renderTable([row()]);
    const tableRow = () => screen.getAllByTestId('data-table-row')[0]!;
    expect(tableRow().querySelector('[data-row-selected="false"]')).toBeTruthy();
    fireEvent.click(tableRow());
    expect(tableRow().querySelector('[data-row-selected="true"]')).toBeTruthy();
  });

  it('should open the instrument chosen from the row menu', () => {
    const onOpen = renderTable([row()]);
    openRowMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'View' }));
    expect(onOpen.mock.lastCall?.[0]).toMatchObject({ id: 'hq-1' });
  });

  describe('preview', () => {
    // A row names an instrument by id alone, so the dialog's details come from the catalog.
    it('should fill the preview from the catalog entry the row names', () => {
      mocks.instrumentInfo = [
        {
          createdAt: new Date('2025-01-01'),
          details: { authors: ['A. Author'], description: 'How happy are you?', title: 'Happiness Questionnaire' },
          id: 'hq-1',
          internal: { edition: 1, name: 'HQ' },
          kind: 'FORM'
        }
      ];
      renderTable([row({ source: 'odc-instruments' })]);
      openPreview();
      expect(mocks.preview.current?.item).toStrictEqual({
        authors: ['A. Author'],
        availability: null,
        createdAt: new Date('2025-01-01'),
        description: 'How happy are you?',
        id: 'hq-1',
        internal: { edition: 1, name: 'HQ' },
        kind: 'FORM',
        seriesItems: undefined,
        source: { kind: 'repo', name: 'odc-instruments' },
        title: 'Happiness Questionnaire'
      });
    });

    // A series' records can name an instrument the reader may no longer see. Its row has only its own
    // fields, which are still worth showing rather than refusing to open.
    it('should preview a row the catalog does not hold, from the row alone', () => {
      renderTable([row()]);
      openPreview();
      expect(mocks.preview.current?.item).toMatchObject({
        authors: null,
        createdAt: null,
        description: undefined,
        internal: null,
        source: { kind: 'manual' },
        title: 'Happiness Questionnaire'
      });
    });

    // A series has no `internal`, and therefore no edition to read off it.
    it('should preview a series by its members rather than by an edition it has none of', () => {
      mocks.instrumentInfo = [
        { details: { title: 'Member One' }, id: 'member-1', kind: 'FORM' },
        { details: { title: 'Happiness Series' }, id: 'series-1', kind: 'SERIES', seriesItems: [{ id: 'member-1' }] }
      ];
      renderTable([row({ edition: null, id: 'series-1', kind: 'SERIES', title: 'Happiness Series' })]);
      openPreview();
      expect(mocks.preview.current?.item).toMatchObject({
        internal: null,
        kind: 'SERIES',
        seriesItems: [{ id: 'member-1' }]
      });
    });

    // A series names its members by id, so the dialog needs the catalog's titles to label them.
    it('should offer the whole catalog as the names a series can be read against', () => {
      mocks.instrumentInfo = [
        { details: { title: 'Member One' }, id: 'member-1', kind: 'FORM' },
        { details: { title: 'Happiness Series' }, id: 'series-1', kind: 'SERIES', seriesItems: [{ id: 'member-1' }] }
      ];
      renderTable([row()]);
      openPreview();
      expect(mocks.preview.current?.items).toStrictEqual([
        { id: 'member-1', title: 'Member One' },
        { id: 'series-1', title: 'Happiness Series' }
      ]);
    });

    it('should read the catalog the page loaded, since a second request that failed would replace the page', async () => {
      const actual = await vi.importActual<typeof import('@/hooks/useSuspenseInstrumentInfoQuery')>(
        '@/hooks/useSuspenseInstrumentInfoQuery'
      );
      mocks.useSuspenseInstrumentInfoQuery.mockImplementation(actual.useSuspenseInstrumentInfoQuery);
      const get = vi.spyOn(axios, 'get').mockResolvedValue({ data: [] });
      const queryClient = new QueryClient();
      await queryClient.ensureQueryData(
        instrumentInfoQueryOptions({ groupId: undefined, params: { allEditions: true } })
      );
      render(
        <QueryClientProvider client={queryClient}>
          <InstrumentTable rows={[row()]} tableName="instruments" onOpen={vi.fn()} />
        </QueryClientProvider>
      );
      expect(screen.getByText('Happiness Questionnaire')).toBeTruthy();
      expect(get).toHaveBeenCalledOnce();
    });

    it('should translate the open preview when the language changes, since a preview can change it', () => {
      const table = (title: string) => (
        <InstrumentTable rows={[row({ title })]} tableName="instruments" onOpen={vi.fn()} />
      );
      const { rerender } = render(table('Happiness Questionnaire'));
      openPreview();
      rerender(table('Questionnaire sur le bonheur'));
      expect(mocks.preview.current?.item).toMatchObject({ title: 'Questionnaire sur le bonheur' });
    });

    it('should close the preview, leaving the listing as it was', () => {
      renderTable([row()]);
      openPreview();
      fireEvent.click(screen.getByTestId('close-preview'));
      expect(screen.queryByTestId('instrument-preview-dialog')).toBeNull();
      expect(listedTitles()).toStrictEqual(['Happiness Questionnaire']);
    });
  });

  describe('record export', () => {
    it('should split the menu into a listing section and a subject-data section', () => {
      renderTableWithRecordExport([row()]);
      openExport();
      expect(screen.getByText('Instrument List')).toBeTruthy();
      expect(screen.getByText('Subject Data')).toBeTruthy();
    });

    // Both shapes of every format: wide spreads each instrument's measures across columns, long
    // carries one row per measured value, and a series is legible either way.
    it.each(['TSV', 'TSV Long', 'JSON', 'CSV', 'CSV Long', 'Excel', 'Excel Long'])(
      'should request the %s shape when it is chosen',
      (option) => {
        const recordExport = renderTableWithRecordExport([row()]);
        openExport();
        fireEvent.click(screen.getByTestId(`instrument-table-export-records-${option}`));
        expect(recordExport).toHaveBeenCalledWith(option);
      }
    );

    it('should keep the listing export separate from the subject-data export', () => {
      const recordExport = renderTableWithRecordExport([row()]);
      openExport();
      fireEvent.click(screen.getByTestId('instrument-table-export-listing-JSON'));
      expect(recordExport).not.toHaveBeenCalled();
      expect(mocks.download).toHaveBeenCalledWith(expect.stringMatching(/\.json$/), expect.any(Function));
    });
  });
});
