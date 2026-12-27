import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/_app/datahub/subjects/$subjectId/table/index';

import '@/services/i18n';

vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: { displayTimeZone: 'UTC' } }) }));

type VisualizationRecord = {
  [key: string]: unknown;
  __date__: unknown;
  __id__: string;
  __time__: number;
};

const mocks = vi.hoisted(() => ({
  visualization: {
    dl: vi.fn(),
    editionOptions: {},
    instrument: null as null | { kind: 'FORM' },
    instrumentId: null as null | string,
    instrumentOptions: {},
    records: [] as VisualizationRecord[],
    setInstrumentId: vi.fn(),
    setMinDate: vi.fn()
  }
}));

vi.mock('@/hooks/useInstrumentVisualization', () => ({
  useInstrumentVisualization: () => mocks.visualization
}));

const navigate = vi.fn();

const record = (overrides: Partial<VisualizationRecord> = {}): VisualizationRecord => ({
  __date__: new Date('2026-01-15'),
  __id__: 'record-1',
  __time__: 0,
  totalScore: 7,
  ...overrides
});

const renderTable = (
  records: VisualizationRecord[],
  {
    instrument = { kind: 'FORM' },
    instrumentId = 'instrument-1'
  }: { instrument?: null | { kind: 'FORM' }; instrumentId?: null | string } = {}
) => {
  mocks.visualization.records = records;
  mocks.visualization.instrument = instrument;
  mocks.visualization.instrumentId = instrumentId;
  const Component = Route.options.component!;
  render(<Component />);
};

const headers = () => {
  return Array.from(
    screen.getByTestId('data-table-head').firstElementChild!.children,
    (header) => header.textContent
  ).filter(Boolean);
};

describe('Route', () => {
  beforeEach(() => {
    navigate.mockReset();
    mocks.visualization.dl.mockReset();
    vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate);
    vi.spyOn(Route, 'useParams').mockReturnValue({ subjectId: 'subject-1' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('should add an upper-snake-cased column for each record field after the translated metadata columns', () => {
    renderTable([record()]);
    expect(headers()).toEqual(['Date Collected', 'Collection Method', 'Series', 'TOTAL_SCORE']);
  });

  it('should add a column for a field absent from the first record but present in a later one', () => {
    renderTable([record({ __id__: 'record-1' }), record({ __id__: 'record-2', comments: 'Felt rested' })]);
    expect(headers()).toEqual(['Date Collected', 'Collection Method', 'Series', 'TOTAL_SCORE', 'COMMENTS']);
    expect(screen.getAllByTestId('subject-table-cell-comments').map((cell) => cell.textContent)).toEqual([
      '',
      'Felt rested'
    ]);
  });

  it('should sort by a record field, since every column of the record table is sortable', () => {
    renderTable([record({ __id__: 'high', totalScore: 9 }), record({ __id__: 'low', totalScore: 1 })]);
    const button = within(screen.getByTestId('data-table-head')).getByText('TOTAL_SCORE').closest('button')!;
    expect(button.querySelector('.lucide-chevrons-up-down')).toBeTruthy();
    fireEvent.click(button);
    expect(button.querySelector('.lucide-chevrons-up-down')).toBeNull();
  });

  // The provenance columns describe where a record came from rather than what it measured, so they
  // are fixed rather than derived from the records — they stand even with nothing to describe.
  it('should show the date and provenance columns when there are no records', () => {
    renderTable([]);
    expect(headers()).toEqual(['Date Collected', 'Collection Method', 'Series']);
  });

  // `subject-table` once named the Table tab link as well, so a selector for the record table found
  // the tab instead (#1475).
  it('should carry the subject-table test id on the record table alone', () => {
    renderTable([record()]);
    expect(screen.getAllByTestId('subject-table')).toHaveLength(1);
    expect(within(screen.getByTestId('subject-table')).getAllByTestId('data-table')).toHaveLength(1);
  });

  it('should render a multiple-choice answer as comma-separated text', () => {
    renderTable([record({ totalScore: new Set(['a', 'b']) })]);
    expect(screen.getByTestId('subject-table-cell-totalScore').textContent).toBe('a, b');
  });

  it('should format the collection date as an ISO date', () => {
    renderTable([record()]);
    expect(screen.getByText('2026-01-15')).toBeTruthy();
  });

  it('should show a collection date that is not a Date unchanged', () => {
    renderTable([record({ __date__: 'unknown date' })]);
    expect(screen.getByText('unknown date')).toBeTruthy();
  });

  it('should open the record when its row is double-clicked', () => {
    renderTable([record()]);
    fireEvent.doubleClick(screen.getByTestId('data-table-row'));
    expect(navigate).toHaveBeenCalledWith({ params: { recordId: 'record-1' }, to: './$recordId' });
  });

  it('should open the record from the view row action', () => {
    renderTable([record()]);
    fireEvent.keyDown(screen.getByTestId('row-actions-trigger'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'View' }));
    expect(navigate).toHaveBeenCalledWith({ params: { recordId: 'record-1' }, to: './$recordId' });
  });

  it('should disable the download until the selected instrument has loaded, since it names the file', () => {
    renderTable([record()], { instrument: null });
    expect(screen.getByRole('button', { name: 'Download' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByTestId('time-dropdown-trigger').hasAttribute('disabled')).toBe(false);
  });

  it('should disable the download and timeframe controls until an instrument is selected', () => {
    renderTable([], { instrument: null, instrumentId: null });
    expect(screen.getByRole('button', { name: 'Download' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByTestId('time-dropdown-trigger').hasAttribute('disabled')).toBe(true);
  });

  // This view holds the bound in local state rather than the url, so it derives the date from the
  // timeframe the control reports.
  it('should restrict the records to the chosen timeframe', () => {
    vi.useFakeTimers({ now: new Date(2026, 2, 15, 12), toFake: ['Date'] });
    renderTable([record()]);
    fireEvent.keyDown(screen.getByTestId('time-dropdown-trigger'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: 'Past Year' }));
    expect(mocks.visualization.setMinDate).toHaveBeenCalledWith(new Date(2025, 2, 15, 12));
    vi.useRealTimers();
  });

  it('should download in the chosen format once the selected instrument has loaded', () => {
    renderTable([record()]);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Download' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'CSV Long' }));
    expect(mocks.visualization.dl).toHaveBeenCalledWith('CSV Long');
  });
});
