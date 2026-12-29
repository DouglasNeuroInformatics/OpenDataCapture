import type { ReactNode } from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { Summary } from '@opendatacapture/schemas/summary';
import { isRedirect } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { Route } from '@/routes/_app/dashboard';
import { savedTableViews } from '@/services/table-views';
import { GroupAccessDeniedError } from '@/utils/group-access';

import '@/services/i18n';

type TooltipPayloadItem = { dataKey: string; value: number };

type TooltipProps = { active: boolean; label?: number; payload?: TooltipPayloadItem[] };

/** The token's copy of the group, which a test may give a stale instrument list the page must ignore. */
type CurrentGroup = {
  accessibleInstrumentIds?: string[];
  id: string;
  settings: { sessionInstrumentId?: string };
  type: 'CLINICAL' | 'RESEARCH';
};

type QueryResult<TData> = { data?: TData; isError?: boolean; isLoading?: boolean };

const DAY_1 = Date.UTC(2025, 2, 1, 12);
const DAY_2 = Date.UTC(2025, 2, 2, 12);
const DAY_3 = Date.UTC(2025, 2, 3, 12);

const SUMMARY: Summary = {
  counts: { instruments: 2, records: 3, sessions: 5, subjects: 7, users: 2 },
  trends: {
    records: [
      { timestamp: DAY_3, value: 3 },
      { timestamp: DAY_2, value: 2 },
      { timestamp: DAY_1, value: 1 }
    ],
    sessions: [{ timestamp: DAY_3, value: 5 }],
    subjects: [
      { timestamp: DAY_2, value: 7 },
      { timestamp: DAY_1, value: 4 }
    ]
  }
};

const INSTRUMENTS = [
  { details: { title: 'Alpha Scale' }, id: 'alpha', internal: { edition: 2, name: 'ALPHA' }, kind: 'FORM' },
  { details: { title: 'Beta Task' }, id: 'beta', internal: { edition: 1, name: 'BETA' }, kind: 'INTERACTIVE' }
];

const ALL_EDITIONS = [
  { details: { title: 'Alpha Scale' }, id: 'alpha-1', internal: { edition: 1, name: 'ALPHA' }, kind: 'FORM' },
  ...INSTRUMENTS,
  { details: { title: 'Gamma Series' }, id: 'gamma', kind: 'SERIES' }
];

const RESEARCH_GROUP: CurrentGroup = { id: 'group-1', settings: {}, type: 'RESEARCH' };

type DashboardMocks = {
  allEditions: QueryResult<typeof ALL_EDITIONS>;
  ensureQueryData: Mock<(options: unknown) => Promise<unknown>>;
  group: QueryResult<{ accessibleInstrumentIds: string[] }>;
  instruments: QueryResult<typeof INSTRUMENTS>;
  navigate: Mock<(options: unknown) => void>;
  recordSummaries: { instrumentId: string; recordCount: number }[];
  store: {
    currentGroup: CurrentGroup | null;
    currentUser: null | {
      ability: {
        can?: (action: string, subject: string) => boolean;
        rulesFor?: (action: string, subject: string) => { conditions?: object }[];
      };
    };
  };
  summary: QueryResult<Summary>;
  tooltipProps: TooltipProps;
  useInstrumentRecordSummaryQuery: Mock<(options: unknown) => void>;
  users: QueryResult<{ username: string }[]>;
  useSummaryQuery: Mock<(options: unknown) => void>;
  useUsersQuery: Mock<(options: unknown) => void>;
};

const mocks = vi.hoisted((): DashboardMocks => ({
  allEditions: {},
  ensureQueryData: vi.fn(),
  group: {},
  instruments: {},
  navigate: vi.fn(),
  recordSummaries: [],
  store: { currentGroup: null, currentUser: null },
  summary: {},
  tooltipProps: { active: false },
  useInstrumentRecordSummaryQuery: vi.fn(),
  users: {},
  useSummaryQuery: vi.fn(),
  useUsersQuery: vi.fn()
}));

vi.mock('@/store', () => ({
  useAppStore: Object.assign((selector: (store: typeof mocks.store) => unknown) => selector(mocks.store), {
    getState: () => mocks.store
  })
}));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mocks.navigate
}));
vi.mock('@/hooks/useSummaryQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSummaryQuery')>()),
  useSummaryQuery: (options: unknown) => {
    mocks.useSummaryQuery(options);
    return mocks.summary;
  }
}));
vi.mock('@/hooks/useGroupQuery', () => ({ useGroupQuery: () => mocks.group }));
vi.mock('@/hooks/useInstrumentInfoQuery', () => ({
  useInstrumentInfoQuery: (options?: { params?: { allEditions?: boolean } }) => {
    return options?.params?.allEditions ? mocks.allEditions : mocks.instruments;
  }
}));
vi.mock('@/hooks/useInstrumentRecordSummaryQuery', () => ({
  useInstrumentRecordSummaryQuery: (options: unknown) => {
    mocks.useInstrumentRecordSummaryQuery(options);
    return { data: mocks.recordSummaries };
  }
}));
vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: { tableColorMode: 'tags' } }) }));
vi.mock('@/hooks/useUsersQuery', () => ({
  useUsersQuery: (options: unknown) => {
    mocks.useUsersQuery(options);
    return mocks.users;
  }
}));

// happy-dom computes no layout, so a real chart measures 0x0 and draws nothing; these stand-ins
// expose the props the page hands to recharts instead.
vi.mock('recharts', () => ({
  Area: ({
    dataKey,
    legendType,
    name,
    stroke,
    strokeDasharray
  }: {
    dataKey: string;
    legendType?: string;
    name?: string;
    stroke: string;
    strokeDasharray?: string;
  }) => (
    <g
      data-legend-type={legendType}
      data-name={name}
      data-stroke={stroke}
      data-stroke-dasharray={strokeDasharray}
      data-testid={`area-${dataKey}`}
    />
  ),
  AreaChart: ({ children, data }: { children: ReactNode; data: unknown[] }) => (
    <svg data-points={JSON.stringify(data)} data-testid="area-chart">
      {children}
    </svg>
  ),
  CartesianGrid: ({ stroke }: { stroke: string }) => <g data-stroke={stroke} data-testid="grid" />,
  Legend: ({ wrapperStyle }: { wrapperStyle?: { left?: number; paddingTop?: number; width?: string } }) => (
    <g
      data-left={wrapperStyle?.left}
      data-padding-top={wrapperStyle?.paddingTop}
      data-testid="chart-legend"
      data-width={wrapperStyle?.width}
    />
  ),
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Tooltip: ({ content }: { content: (props: TooltipProps) => ReactNode }) => (
    <foreignObject data-testid="chart-tooltip">{content(mocks.tooltipProps)}</foreignObject>
  ),
  XAxis: ({ stroke, tickFormatter }: { stroke: string; tickFormatter: (timestamp: number) => string }) => (
    <text data-stroke={stroke} data-testid="x-axis">
      {tickFormatter(DAY_2)}
    </text>
  ),
  YAxis: () => null
}));

const renderPage = () => {
  const Component = Route.options.component!;
  return render(<Component />);
};

const recordsChart = () => within(screen.getByTestId('dashboard-chart-records-sessions'));

const subjectsChart = () => within(screen.getByTestId('dashboard-chart-subjects-growth'));

const openDialog = (statisticTestId: string, dialogTestId: string) => {
  fireEvent.click(within(screen.getByTestId(statisticTestId)).getByRole('button'));
  return screen.getByTestId(dialogTestId);
};

const tableRows = (dialog: HTMLElement) => {
  return within(dialog)
    .getAllByTestId('data-table-row')
    .map((row) => Array.from(row.children, (cell) => cell.textContent));
};

const searchDialogTable = (dialog: HTMLElement, value: string) => {
  const search = within(within(dialog).getByTestId('data-table-search-bar')).getByRole('searchbox');
  fireEvent.change(search, { target: { value } });
};

const tableHeader = (dialog: HTMLElement, label: string) => {
  return within(within(dialog).getByTestId('data-table-head')).getByText(label).closest('button')!;
};

const runLoader = async () => {
  const loader = Route.options.loader as (opts: object) => Promise<void>;
  try {
    await loader({ context: { queryClient: { ensureQueryData: mocks.ensureQueryData } } });
  } catch (err) {
    return err;
  }
  return null;
};

describe('Route', () => {
  describe('dashboard page', () => {
    beforeEach(() => {
      vi.clearAllMocks();
      savedTableViews.clear();
      i18n.changeLanguage('en');
      mocks.store.currentGroup = null;
      mocks.group = { data: { accessibleInstrumentIds: ['alpha'] } };
      mocks.summary = { data: SUMMARY };
      mocks.instruments = { data: INSTRUMENTS };
      mocks.allEditions = { data: ALL_EDITIONS };
      mocks.recordSummaries = [
        { instrumentId: 'alpha', recordCount: 2 },
        { instrumentId: 'beta', recordCount: 1 }
      ];
      mocks.users = { data: [{ username: 'alice' }, { username: 'bob' }] };
      mocks.tooltipProps = { active: false };
    });

    afterEach(() => {
      cleanup();
      window.localStorage.clear();
    });

    it('should render nothing rather than crash when the summary is unavailable', () => {
      mocks.summary = { data: undefined };
      const { container } = renderPage();
      expect(container.innerHTML).toBe('');
    });

    it('should scope every query to the current group', () => {
      mocks.store.currentGroup = RESEARCH_GROUP;
      renderPage();
      expect(mocks.useSummaryQuery).toHaveBeenCalledWith({
        params: { groupId: 'group-1', recordTrendWindow: 'default', subjectTrendWindow: 'default' }
      });
      expect(mocks.useUsersQuery).toHaveBeenCalledWith({ params: { groupId: 'group-1' } });
      openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      expect(mocks.useInstrumentRecordSummaryQuery).toHaveBeenCalledWith({ params: { groupId: 'group-1' } });
    });

    it('should not request the record counts before the records dialog is opened, since only the dialog shows them', () => {
      renderPage();
      expect(mocks.useInstrumentRecordSummaryQuery).not.toHaveBeenCalled();
    });

    it.each([
      ['CLINICAL', 'Overview of Your Clinic'],
      ['RESEARCH', 'Overview of Your Research Group']
    ] as const)('should welcome a %s group with %s', (type, heading) => {
      mocks.store.currentGroup = { ...RESEARCH_GROUP, type };
      renderPage();
      expect(screen.getByTestId('dashboard-welcome-heading').textContent).toBe(heading);
    });

    it('should summarize the whole application when no group is selected', () => {
      renderPage();
      expect(screen.getByTestId('dashboard-welcome-heading').textContent).toBe('Summary of Application State');
    });

    it('should open the data hub from the subjects statistic', () => {
      renderPage();
      fireEvent.click(screen.getByTestId('statistic-subjects'));
      expect(mocks.navigate).toHaveBeenCalledWith({ to: '/datahub/subjects' });
    });

    it('should list every user of the group in the users dialog', () => {
      renderPage();
      const dialog = openDialog('statistic-users', 'dashboard-users-Modal-dialog');
      expect(tableRows(dialog)).toEqual([['alice'], ['bob']]);
    });

    it('should narrow the users dialog to the usernames matching its search', () => {
      renderPage();
      const dialog = openDialog('statistic-users', 'dashboard-users-Modal-dialog');
      searchDialogTable(dialog, 'bo');
      expect(tableRows(dialog)).toEqual([['bob']]);
    });

    it('should sort the users dialog by username when its header is clicked', () => {
      renderPage();
      const dialog = openDialog('statistic-users', 'dashboard-users-Modal-dialog');
      fireEvent.click(tableHeader(dialog, 'Username'));
      fireEvent.click(tableHeader(dialog, 'Username'));
      expect(tableRows(dialog)).toEqual([['bob'], ['alice']]);
    });

    it('should show a spinner in the users dialog while users are loading', () => {
      mocks.users = { isLoading: true };
      renderPage();
      const dialog = openDialog('statistic-users', 'dashboard-users-Modal-dialog');
      expect(dialog.querySelector('.animate-spinner')).toBeTruthy();
    });

    it('should report a failure to load users in the users dialog', () => {
      mocks.users = { isError: true };
      renderPage();
      const dialog = openDialog('statistic-users', 'dashboard-users-Modal-dialog');
      expect(within(dialog).getByText('The users could not be loaded.')).toBeTruthy();
    });

    it('should list only the instruments the API says the current group can access', () => {
      mocks.store.currentGroup = RESEARCH_GROUP;
      renderPage();
      const dialog = openDialog('statistic-instruments', 'dashboard-instruments-Modal-dialog');
      expect(tableRows(dialog)).toEqual([['Alpha Scale', 'Form']]);
    });

    it("should list the group's instruments as the API has them, not as a copy in the store has them", () => {
      mocks.store.currentGroup = { ...RESEARCH_GROUP, accessibleInstrumentIds: ['beta'] };
      renderPage();
      const dialog = openDialog('statistic-instruments', 'dashboard-instruments-Modal-dialog');
      expect(tableRows(dialog)).toEqual([['Alpha Scale', 'Form']]);
    });

    it('should list no instrument while the current group loads, rather than every instrument', () => {
      mocks.store.currentGroup = RESEARCH_GROUP;
      mocks.group = { data: undefined };
      renderPage();
      const dialog = openDialog('statistic-instruments', 'dashboard-instruments-Modal-dialog');
      expect(within(dialog).queryAllByTestId('data-table-row')).toEqual([]);
    });

    it('should list every instrument when no group is selected', () => {
      renderPage();
      const dialog = openDialog('statistic-instruments', 'dashboard-instruments-Modal-dialog');
      expect(tableRows(dialog)).toEqual([
        ['Alpha Scale', 'Form'],
        ['Beta Task', 'Interactive']
      ]);
    });

    it('should tag each instrument kind with the badge the instrument tables use', () => {
      renderPage();
      const dialog = openDialog('statistic-instruments', 'dashboard-instruments-Modal-dialog');
      expect(
        within(dialog)
          .getAllByTestId('instrument-cell-kind')
          .map((tag) => tag.textContent)
      ).toEqual(['Form', 'Interactive']);
    });

    it('should narrow the instruments dialog to the titles matching its search', () => {
      renderPage();
      const dialog = openDialog('statistic-instruments', 'dashboard-instruments-Modal-dialog');
      searchDialogTable(dialog, 'Beta');
      expect(tableRows(dialog)).toEqual([['Beta Task', 'Interactive']]);
    });

    it('should sort the instruments dialog by kind when its header is clicked', () => {
      renderPage();
      const dialog = openDialog('statistic-instruments', 'dashboard-instruments-Modal-dialog');
      fireEvent.click(tableHeader(dialog, 'Kind'));
      fireEvent.click(tableHeader(dialog, 'Kind'));
      expect(tableRows(dialog).map(([title]) => title)).toEqual(['Beta Task', 'Alpha Scale']);
    });

    it('should report a failure to load instruments in the instruments dialog', () => {
      mocks.instruments = { data: undefined };
      renderPage();
      const dialog = openDialog('statistic-instruments', 'dashboard-instruments-Modal-dialog');
      expect(within(dialog).getByText('The instruments could not be loaded.')).toBeTruthy();
    });

    it('should count the records of each instrument in the records dialog', () => {
      renderPage();
      const dialog = openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      expect(tableRows(dialog)).toEqual([
        ['Alpha Scale', '2'],
        ['Beta Task', '1']
      ]);
    });

    it('should list the instrument with the most records first, so the busiest are seen without sorting', () => {
      mocks.recordSummaries = [
        { instrumentId: 'alpha', recordCount: 1 },
        { instrumentId: 'beta', recordCount: 2 }
      ];
      renderPage();
      const dialog = openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      expect(tableRows(dialog).map(([title]) => title)).toEqual(['Beta Task', 'Alpha Scale']);
    });

    it('should sort the records dialog by title when its header is clicked', () => {
      mocks.recordSummaries = [
        { instrumentId: 'alpha', recordCount: 1 },
        { instrumentId: 'beta', recordCount: 2 }
      ];
      renderPage();
      const dialog = openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      fireEvent.click(tableHeader(dialog, 'Title'));
      expect(tableRows(dialog).map(([title]) => title)).toEqual(['Alpha Scale', 'Beta Task']);
    });

    it('should reverse the record count order when the number header is clicked', () => {
      renderPage();
      const dialog = openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      fireEvent.click(tableHeader(dialog, 'Number'));
      expect(tableRows(dialog).map(([title]) => title)).toEqual(['Beta Task', 'Alpha Scale']);
    });

    it('should narrow the records dialog to the instruments matching its search', () => {
      renderPage();
      const dialog = openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      searchDialogTable(dialog, 'Beta');
      expect(tableRows(dialog)).toEqual([['Beta Task', '1']]);
    });

    it('should count the records of every edition, so older editions are not dropped from the dialog', () => {
      mocks.recordSummaries = [
        { instrumentId: 'alpha-1', recordCount: 2 },
        { instrumentId: 'alpha', recordCount: 1 }
      ];
      renderPage();
      const dialog = openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      expect(tableRows(dialog)).toEqual([
        ['Alpha Scale', '3'],
        ['Beta Task', '0']
      ]);
    });

    it('should count each record under its own edition while the other editions are unavailable', () => {
      mocks.allEditions = { data: undefined };
      renderPage();
      const dialog = openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      expect(tableRows(dialog)).toEqual([
        ['Alpha Scale', '2'],
        ['Beta Task', '1']
      ]);
    });

    it('should report a failure to load instruments in the records dialog, since records are counted per instrument', () => {
      mocks.instruments = { data: undefined };
      renderPage();
      const dialog = openDialog('statistic-records', 'dashboard-record-Modal-dialog');
      expect(within(dialog).getByText('The records could not be loaded.')).toBeTruthy();
    });

    it('should leave a line of space between the chart and its legend', () => {
      renderPage();
      expect(recordsChart().getByTestId('chart-legend').dataset.paddingTop).toBe('16');
    });

    it('should span the legend across the whole chart, so it centres on the card rather than the plot area', () => {
      renderPage();
      const legend = recordsChart().getByTestId('chart-legend');
      expect(legend.dataset.left).toBe('0');
      expect(legend.dataset.width).toBe('100%');
    });

    it.each([
      ['en', 'Records', 'Sessions'],
      ['es', 'Registros', 'Sesiones'],
      ['fr', 'Enregistrements', 'Sessions']
    ] as const)(
      'should label both trend series in %s without relying only on colour',
      (language, records, sessions) => {
        i18n.changeLanguage(language);
        renderPage();

        expect(recordsChart().getByTestId('chart-legend')).toBeTruthy();
        expect(subjectsChart().queryByTestId('chart-legend')).toBeNull();
        expect(recordsChart().getByTestId('area-records').dataset.name).toBe(records);
        expect(recordsChart().getByTestId('area-sessions').dataset.name).toBe(sessions);
        expect(recordsChart().getByTestId('area-records').dataset.legendType).toBe('plainline');
        expect(recordsChart().getByTestId('area-sessions').dataset.legendType).toBe('plainline');
        expect(recordsChart().getByTestId('area-sessions').dataset.strokeDasharray).toBe('6 4');
        expect(recordsChart().getByTestId('area-records').dataset.strokeDasharray).toBeUndefined();
      }
    );

    it('should chart records and sessions oldest first, counting a day without sessions as zero', () => {
      renderPage();
      expect(JSON.parse(recordsChart().getByTestId('area-chart').dataset.points!)).toEqual([
        { records: 1, sessions: 0, timestamp: DAY_1 },
        { records: 2, sessions: 0, timestamp: DAY_2 },
        { records: 3, sessions: 5, timestamp: DAY_3 }
      ]);
    });

    it('should chart subject growth oldest first without reordering the cached summary', () => {
      renderPage();
      expect(JSON.parse(subjectsChart().getByTestId('area-chart').dataset.points!)).toEqual([
        { timestamp: DAY_1, value: 4 },
        { timestamp: DAY_2, value: 7 }
      ]);
      expect(SUMMARY.trends.subjects[0]!.timestamp).toBe(DAY_2);
    });

    it('should label the x axis ticks of both charts with a short date', () => {
      renderPage();
      expect(recordsChart().getByTestId('x-axis').textContent).toBe('Mar 2');
      expect(subjectsChart().getByTestId('x-axis').textContent).toBe('Mar 2');
    });

    it('should write the chart dates in the interface language, whatever locale the browser uses', () => {
      i18n.changeLanguage('fr');
      mocks.tooltipProps = { active: true, label: DAY_2, payload: [{ dataKey: 'value', value: 7 }] };
      renderPage();
      expect(recordsChart().getByTestId('x-axis').textContent).toBe('2 mars');
      expect(subjectsChart().getByTestId('x-axis').textContent).toBe('2 mars');
      expect(subjectsChart().getByTestId('chart-tooltip').textContent).toContain('2 mars 2025');
    });

    it('should label the x axis ticks with month and year once a trend reaches back more than a year', () => {
      const twoYearsEarlier = Date.UTC(2023, 2, 2, 12);
      mocks.summary = {
        data: {
          ...SUMMARY,
          trends: {
            ...SUMMARY.trends,
            records: [
              { timestamp: DAY_3, value: 3 },
              { timestamp: twoYearsEarlier, value: 0 }
            ]
          }
        }
      };
      renderPage();
      expect(recordsChart().getByTestId('x-axis').textContent).toBe('Mar 2025');
      expect(subjectsChart().getByTestId('x-axis').textContent).toBe('Mar 2');
    });

    it.each([
      ['dashboard-records-trend-window', { recordTrendWindow: 'pastYear', subjectTrendWindow: 'default' }],
      ['dashboard-subjects-trend-window', { recordTrendWindow: 'default', subjectTrendWindow: 'pastYear' }]
    ] as const)('should request the window chosen in %s for its own chart only', (testId, windows) => {
      renderPage();
      fireEvent.keyDown(screen.getByTestId(testId), { key: 'Enter' });
      fireEvent.click(screen.getByRole('option', { name: 'Last Year' }));
      expect(mocks.useSummaryQuery).toHaveBeenLastCalledWith({ params: { groupId: undefined, ...windows } });
    });

    it('should show nothing in the tooltips while no point is hovered, even if recharts still holds a payload', () => {
      mocks.tooltipProps = {
        active: false,
        label: DAY_2,
        payload: [
          { dataKey: 'records', value: 2 },
          { dataKey: 'sessions', value: 4 },
          { dataKey: 'value', value: 7 }
        ]
      };
      renderPage();
      expect(recordsChart().getByTestId('chart-tooltip').textContent).toBe('');
      expect(subjectsChart().getByTestId('chart-tooltip').textContent).toBe('');
    });

    it.each([
      ['an empty payload', []],
      ['no payload', undefined]
    ])('should show nothing in the tooltips of a hovered point when recharts provides %s', (_, payload) => {
      mocks.tooltipProps = { active: true, label: DAY_2, payload };
      renderPage();
      expect(recordsChart().getByTestId('chart-tooltip').textContent).toBe('');
      expect(subjectsChart().getByTestId('chart-tooltip').textContent).toBe('');
    });

    it('should show the date, records and sessions of the hovered point', () => {
      mocks.tooltipProps = {
        active: true,
        label: DAY_2,
        payload: [
          { dataKey: 'records', value: 2 },
          { dataKey: 'sessions', value: 4 }
        ]
      };
      renderPage();
      expect(recordsChart().getByTestId('chart-tooltip').textContent).toBe('March 2, 2025Records: 2Sessions: 4');
    });

    it('should show zero for a series missing from the hovered point', () => {
      mocks.tooltipProps = { active: true, label: DAY_2, payload: [{ dataKey: 'other', value: 9 }] };
      renderPage();
      expect(recordsChart().getByTestId('chart-tooltip').textContent).toBe('March 2, 2025Records: 0Sessions: 0');
    });

    it('should show the date and subject count of the hovered point', () => {
      mocks.tooltipProps = { active: true, label: DAY_2, payload: [{ dataKey: 'value', value: 7 }] };
      renderPage();
      expect(subjectsChart().getByTestId('chart-tooltip').textContent).toBe('March 2, 2025Subjects: 7');
    });

    it('should draw the charts in the light palette by default', () => {
      renderPage();
      expect(recordsChart().getByTestId('area-records').dataset.stroke).toBe('#2563eb');
      expect(recordsChart().getByTestId('area-sessions').dataset.stroke).toBe('#059669');
      expect(subjectsChart().getByTestId('area-value').dataset.stroke).toBe('#d97706');
      expect(recordsChart().getByTestId('grid').dataset.stroke).toBe('#e2e8f0');
      expect(recordsChart().getByTestId('x-axis').dataset.stroke).toBe('#475569');
    });

    it('should draw the charts in the dark palette when the dark theme is selected', () => {
      window.localStorage.setItem('theme', 'dark');
      renderPage();
      expect(recordsChart().getByTestId('area-records').dataset.stroke).toBe('#3b82f6');
      expect(recordsChart().getByTestId('area-sessions').dataset.stroke).toBe('#10b981');
      expect(subjectsChart().getByTestId('area-value').dataset.stroke).toBe('#f59e0b');
      expect(subjectsChart().getByTestId('grid').dataset.stroke).toBe('#334155');
      expect(subjectsChart().getByTestId('x-axis').dataset.stroke).toBe('#cbd5e1');
    });

    it('should style the tooltip for the dark theme when it is selected', () => {
      window.localStorage.setItem('theme', 'dark');
      mocks.tooltipProps = { active: true, label: DAY_2, payload: [{ dataKey: 'value', value: 7 }] };
      renderPage();
      expect(subjectsChart().getByText('March 2, 2025').parentElement!.style.backgroundColor).toBe('#1e293b');
    });
  });

  describe('dashboard loader', () => {
    const READABLE_SUBJECTS = ['Instrument', 'InstrumentRecord', 'Session', 'Subject', 'User'];

    /** Reads these, and starts sessions in these groups. */
    const grant = ({ read, sessionGroupIds = [] }: { read: string[]; sessionGroupIds?: string[] }) => {
      mocks.store.currentUser = {
        ability: {
          can: (action, subject) => action === 'read' && read.includes(subject),
          rulesFor: (action) => (action === 'read' ? [{}] : [{ conditions: { groupId: { in: sessionGroupIds } } }])
        }
      };
    };

    beforeEach(() => {
      vi.clearAllMocks();
      mocks.store.currentGroup = RESEARCH_GROUP;
      mocks.ensureQueryData.mockResolvedValue(SUMMARY);
    });

    const withoutUser = READABLE_SUBJECTS.filter((subject) => subject !== 'User');

    // Signing in opens the dashboard, so these are also the pages such a user lands on.
    it.each([
      { read: withoutUser, sessionGroupIds: ['group-1'], to: '/session/start-session', why: 'may start one' },
      { read: withoutUser, sessionGroupIds: ['group-2'], to: '/datahub/subjects', why: 'may not start one here' },
      { read: ['Subject'], sessionGroupIds: [], to: '/about', why: 'cannot open the data hub either' }
    ])(
      'should send a user who cannot read every summarized resource to $to when they $why',
      async ({ read, sessionGroupIds, to }) => {
        grant({ read, sessionGroupIds });
        const thrown = await runLoader();
        expect(isRedirect(thrown)).toBe(true);
        expect(thrown).toMatchObject({ options: { to } });
        expect(mocks.ensureQueryData).not.toHaveBeenCalled();
      }
    );

    it('should send a visitor who is not signed in to a page that needs no permission', async () => {
      mocks.store.currentUser = null;
      expect(await runLoader()).toMatchObject({ options: { to: '/about' } });
    });

    it('should prefetch the summary of the current group for a user who can read everything', async () => {
      grant({ read: READABLE_SUBJECTS });
      expect(await runLoader()).toBeNull();
      expect(mocks.ensureQueryData).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: ['summary', 'group-1', 'default', 'default'] })
      );
    });

    it('should prefetch the application-wide summary when no group is selected', async () => {
      grant({ read: READABLE_SUBJECTS });
      mocks.store.currentGroup = null;
      await runLoader();
      expect(mocks.ensureQueryData).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: ['summary', undefined, 'default', 'default'] })
      );
    });
  });

  describe('dashboard beforeLoad', () => {
    const beforeLoad = Route.options.beforeLoad as () => void;

    beforeEach(() => {
      mocks.store.currentGroup = RESEARCH_GROUP;
    });

    it('should let a user who can read the current group load the dashboard', () => {
      mocks.store.currentUser = { ability: { rulesFor: () => [{}] } };
      expect(() => beforeLoad()).not.toThrow();
    });

    it('should deny a user who cannot read the current group the dashboard, since the dashboard reads the group', () => {
      mocks.store.currentUser = { ability: { rulesFor: () => [] } };
      expect(() => beforeLoad()).toThrow(GroupAccessDeniedError);
    });
  });
});
