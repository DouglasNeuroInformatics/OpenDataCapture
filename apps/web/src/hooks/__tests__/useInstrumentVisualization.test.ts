import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInstrumentVisualization } from '../useInstrumentVisualization';

vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: { displayTimeZone: 'UTC' } }) }));

const MOCK_INSTRUMENT = { internal: { edition: 1, name: 'test' } };

const mockUseInstrument = vi.hoisted(() => vi.fn<() => null | typeof MOCK_INSTRUMENT | { kind: 'SERIES' }>());

const mockAddNotification = vi.hoisted(() => vi.fn());

const mockStore: { currentGroup: null | { id: string }; currentUser: { username: string } } = {
  currentGroup: { id: 'testGroupId' },
  currentUser: { username: 'testUser' }
};

const mockDownloadFn = vi.fn();

const mockExcelDownloadFn = vi.hoisted(() => vi.fn());

const mockInfoQuery: {
  data?: (
    | {
        details: { title: string };
        id: string;
        internal: { edition: number; name: string };
        kind: 'FORM';
      }
    | {
        details: { title: string };
        id: string;
        kind: 'SERIES';
        seriesItems: { id: string }[];
      }
  )[];
} = {
  data: []
};

const COLLECTED_AT = '2025-04-30T12:34:56.789Z';
const FIXED_TEST_DATE = new Date(COLLECTED_AT);
const createMockRecords = (data: { [key: string]: unknown }) => [
  {
    computedMeasures: {},
    data,
    date: FIXED_TEST_DATE,
    groupId: 'group-1',
    instrumentId: 'instrument-1',
    session: { user: { username: 'testusername' } },
    sessionId: '123',
    subjectId: 'group-1$subject-1'
  }
];
type MockRecordsQuery = { data?: { [key: string]: unknown }[] };

const mockInstrumentRecords: MockRecordsQuery = {
  data: createMockRecords({ someValue: 'abc' })
};

const mockUseInstrumentRecords = vi.hoisted(() => {
  return vi.fn<(options: { params: { instrumentId?: string } }) => MockRecordsQuery>();
});

vi.mock('@/hooks/useInstrument', () => ({
  useInstrument: mockUseInstrument
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn((selector) => selector(mockStore))
}));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useDownload: vi.fn(() => mockDownloadFn),
  useNotificationsStore: () => ({ addNotification: mockAddNotification }),
  useTranslation: () => ({ t: vi.fn((key) => key) })
}));

vi.mock('@/hooks/useInstrumentInfoQuery', () => ({
  useInstrumentInfoQuery: () => mockInfoQuery
}));

vi.mock('@/utils/excel', () => ({
  downloadSubjectTableExcel: mockExcelDownloadFn
}));

vi.mock('@/hooks/useInstrumentRecords', () => ({
  useInstrumentRecords: mockUseInstrumentRecords
}));

describe('useInstrumentVisualization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseInstrument.mockReturnValue(MOCK_INSTRUMENT);
    mockStore.currentGroup = { id: 'testGroupId' };
    mockInfoQuery.data = [];
    mockInstrumentRecords.data = createMockRecords({ someValue: 'abc' });
    mockUseInstrumentRecords.mockReturnValue(mockInstrumentRecords);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('set fields', () => {
    const renderWithSetRecord = async () => {
      mockInstrumentRecords.data = createMockRecords({ causes: new Set(['FRIENDS', 'MONEY']) });
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      return result;
    };

    it('should export a set in a wide table as the subject table displays it, not as {}', async () => {
      const result = await renderWithSetRecord();
      act(() => result.current.dl('CSV'));
      const [, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(getContentFn()).toContain(`testusername,"FRIENDS, MONEY"`);
    });

    it('should export a set in a long table as the subject table displays it, not as {}', async () => {
      const result = await renderWithSetRecord();
      act(() => result.current.dl('CSV Long'));
      const [, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(getContentFn()).toContain(`testusername,causes,"FRIENDS, MONEY"`);
    });

    it('should export a set in JSON as the subject table displays it, not as {}', async () => {
      const result = await renderWithSetRecord();
      act(() => result.current.dl('JSON'));
      const [, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(await getContentFn()).toContain('"causes": "FRIENDS, MONEY"');
    });
  });

  describe('CSV', () => {
    it('Should download', async () => {
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      const { records } = result.current;
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      act(() => result.current.dl('CSV'));
      expect(records).toBeDefined();
      expect(mockDownloadFn).toHaveBeenCalledTimes(1);
      const [filename, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(filename).toContain('.csv');
      const csvContents = getContentFn();
      expect(csvContents).toMatch(
        `GroupID,SubjectID,InstrumentName,InstrumentEdition,Date,CollectionMethod,SeriesID,SeriesName,Username,someValue\r\ngroup-1,subject-1,instrument-1,,${COLLECTED_AT},,,,testusername,abc`
      );
    });
  });
  describe('TSV', () => {
    it('Should download', async () => {
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      const { records } = result.current;
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      act(() => result.current.dl('TSV'));
      expect(records).toBeDefined();
      expect(mockDownloadFn).toHaveBeenCalledTimes(1);
      const [filename, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(filename).toContain('.tsv');
      const tsvContents = getContentFn();
      expect(tsvContents).toMatch(
        `GroupID\tSubjectID\tInstrumentName\tInstrumentEdition\tDate\tCollectionMethod\tSeriesID\tSeriesName\tUsername\tsomeValue\r\ngroup-1\tsubject-1\tinstrument-1\t\t${COLLECTED_AT}\t\t\t\ttestusername\tabc`
      );
    });
  });
  describe('CSV Long', () => {
    it('Should download', async () => {
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      const { records } = result.current;
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      act(() => result.current.dl('CSV Long'));
      expect(records).toBeDefined();
      expect(mockDownloadFn).toHaveBeenCalledTimes(1);

      const [filename, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(filename).toContain('.csv');
      const csvLongContents = getContentFn();
      expect(csvLongContents).toMatch(
        `GroupID,SubjectID,InstrumentName,InstrumentEdition,Date,CollectionMethod,SeriesID,SeriesName,Username,Variable,Value\r\ngroup-1,subject-1,instrument-1,,${COLLECTED_AT},,,,testusername,someValue,abc`
      );
    });
  });
  describe('TSV Long', () => {
    it('Should download', async () => {
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      const { records } = result.current;
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      act(() => result.current.dl('TSV Long'));
      expect(records).toBeDefined();
      expect(mockDownloadFn).toHaveBeenCalledTimes(1);

      const [filename, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(filename).toMatch('.tsv');
      const tsvLongContents = getContentFn();
      expect(tsvLongContents).toMatch(
        `GroupID\tSubjectID\tInstrumentName\tInstrumentEdition\tDate\tCollectionMethod\tSeriesID\tSeriesName\tUsername\tVariable\tValue\r\ngroup-1\tsubject-1\tinstrument-1\t\t${COLLECTED_AT}\t\t\t\ttestusername\tsomeValue\tabc`
      );
    });
  });
  describe('Excel', () => {
    it('Should download', async () => {
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      const { records } = result.current;
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      act(() => result.current.dl('Excel'));
      expect(records).toBeDefined();
      expect(mockExcelDownloadFn).toHaveBeenCalledTimes(1);
      const [filename, getContentFn] = mockExcelDownloadFn.mock.calls[0] ?? [];
      expect(filename).toMatch('.xlsx');
      const excelContents = getContentFn;

      expect(excelContents).toEqual([
        {
          CollectionMethod: null,
          Date: COLLECTED_AT,
          GroupID: 'group-1',
          InstrumentEdition: null,
          InstrumentName: 'instrument-1',
          SeriesID: null,
          SeriesName: null,
          someValue: 'abc',
          SubjectID: 'subject-1',
          Username: 'testusername'
        }
      ]);
    });
  });
  describe('Excel Long', () => {
    it('Should download', async () => {
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      const { records } = result.current;
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      act(() => result.current.dl('Excel Long'));
      expect(records).toBeDefined();
      expect(mockExcelDownloadFn).toHaveBeenCalledTimes(1);

      const [filename, getContentFn] = mockExcelDownloadFn.mock.calls[0] ?? [];
      expect(filename).toMatch('.xlsx');
      const excelContents = getContentFn;

      expect(excelContents).toEqual([
        {
          CollectionMethod: null,
          Date: COLLECTED_AT,
          GroupID: 'group-1',
          InstrumentEdition: null,
          InstrumentName: 'instrument-1',
          SeriesID: null,
          SeriesName: null,
          SubjectID: 'subject-1',
          Username: 'testusername',
          Value: 'abc',
          Variable: 'someValue'
        }
      ]);
    });
  });
  // A series' export spans several member instruments, so the instrument cannot be left to the
  // filename the way a single instrument's export can — each row has to say what produced it.
  describe('instrument provenance', () => {
    const SERIES_RECORDS = [
      {
        computedMeasures: {},
        data: { someValue: 'abc' },
        date: FIXED_TEST_DATE,
        groupId: 'group-1',
        instrumentId: 'member-1',
        seriesInstrumentId: 'series-1',
        session: { user: { username: 'testusername' } },
        sessionId: '123',
        subjectId: 'group-1$subject-1'
      },
      {
        computedMeasures: {},
        data: { otherValue: 7 },
        date: FIXED_TEST_DATE,
        groupId: 'group-1',
        instrumentId: 'member-2',
        seriesInstrumentId: 'series-1',
        session: { user: { username: 'testusername' } },
        sessionId: '124',
        subjectId: 'group-1$subject-1'
      }
    ];

    const renderSeries = async (records: { [key: string]: unknown }[] = SERIES_RECORDS) => {
      mockUseInstrument.mockReturnValue(null);
      mockInfoQuery.data = [
        { details: { title: 'Member One' }, id: 'member-1', internal: { edition: 1, name: 'one' }, kind: 'FORM' },
        { details: { title: 'Member Two' }, id: 'member-2', internal: { edition: 3, name: 'two' }, kind: 'FORM' }
      ];
      mockInstrumentRecords.data = records;
      const { result } = renderHook(() => useInstrumentVisualization({ params: { seriesInstrumentId: 'series-1' } }));
      await waitFor(() => {
        expect(result.current.records.length).toBe(2);
      });
      return result;
    };

    it('should keep timestamps and both measures when a series contains Date and Measure_Date', async () => {
      const result = await renderSeries([
        { ...SERIES_RECORDS[0], data: { Date: 'visit' } },
        { ...SERIES_RECORDS[1], data: { Measure_Date: 'follow-up' } }
      ]);
      act(() => result.current.dl('Excel'));
      expect(mockExcelDownloadFn.mock.lastCall?.[1]).toMatchObject([
        { Date: COLLECTED_AT, Measure_Date: null, Measure_Measure_Date: 'visit' },
        { Date: COLLECTED_AT, Measure_Date: 'follow-up', Measure_Measure_Date: null }
      ]);

      act(() => result.current.dl('JSON'));
      const [, getJson] = mockDownloadFn.mock.calls[0] ?? [];
      expect(JSON.parse(await getJson())).toMatchObject([
        { Date: COLLECTED_AT, Measure_Measure_Date: 'visit' },
        { Date: COLLECTED_AT, Measure_Date: 'follow-up' }
      ]);
    });

    it('should name the instrument and edition that produced each row', async () => {
      const result = await renderSeries();
      act(() => result.current.dl('Excel Long'));
      const [, rows] = mockExcelDownloadFn.mock.calls[0] ?? [];
      expect(rows).toEqual([
        expect.objectContaining({ InstrumentEdition: 1, InstrumentName: 'Member One', Variable: 'someValue' }),
        expect.objectContaining({ InstrumentEdition: 3, InstrumentName: 'Member Two', Variable: 'otherValue' })
      ]);
    });

    // Papaparse takes its header from the first row alone, so without the union of every record's
    // measures a series export silently dropped whatever the first instrument did not measure.
    it("should keep every instrument's fields as columns in a wide export", async () => {
      const result = await renderSeries();
      act(() => result.current.dl('CSV'));
      const [, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      const [header, firstRow, secondRow] = (getContentFn() as string).split('\r\n');
      expect(header).toContain('someValue');
      expect(header).toContain('otherValue');
      // Each row fills only its own instrument's field and leaves the other blank rather than
      // claiming a value it never collected.
      expect(firstRow!.endsWith('abc,')).toBe(true);
      expect(secondRow!.endsWith(',7')).toBe(true);
    });

    // Every member's measures reach one file, which is the point of exporting a whole series.
    it('should carry every member instrument into a single export', async () => {
      const result = await renderSeries();
      act(() => result.current.dl('CSV Long'));
      const [filename, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(filename).toContain('series');
      const contents = getContentFn() as string;
      expect(contents).toContain('Member One');
      expect(contents).toContain('Member Two');
    });

    it('should fall back to the id so a row is never anonymous when the catalog has dropped it', async () => {
      mockUseInstrument.mockReturnValue(null);
      mockInfoQuery.data = [];
      mockInstrumentRecords.data = SERIES_RECORDS;
      const { result } = renderHook(() => useInstrumentVisualization({ params: { seriesInstrumentId: 'series-1' } }));
      await waitFor(() => {
        expect(result.current.records.length).toBe(2);
      });
      act(() => result.current.dl('Excel Long'));
      const [, rows] = mockExcelDownloadFn.mock.calls[0] ?? [];
      expect(rows).toEqual([
        expect.objectContaining({ InstrumentEdition: null, InstrumentName: 'member-1' }),
        expect.objectContaining({ InstrumentEdition: null, InstrumentName: 'member-2' })
      ]);
    });
  });

  describe('editions', () => {
    it('should list only the latest edition of an instrument, with every edition available as an option', async () => {
      mockInfoQuery.data = [
        {
          details: { title: 'Happiness Questionnaire' },
          id: 'hq-1',
          internal: { edition: 1, name: 'HQ' },
          kind: 'FORM'
        },
        {
          details: { title: 'Happiness Questionnaire' },
          id: 'hq-2',
          internal: { edition: 2, name: 'HQ' },
          kind: 'FORM'
        }
      ];
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      expect(result.current.instrumentOptions).toEqual({ 'hq-2': 'Happiness Questionnaire' });
      expect(result.current.editionOptions).toEqual({});
      act(() => result.current.setInstrumentId('hq-1'));
      await waitFor(() => {
        expect(Object.keys(result.current.editionOptions)).toEqual(['hq-1', 'hq-2']);
      });
    });

    it('should order the options by title, so an instrument can be found among the twenty a subject may have', () => {
      mockInfoQuery.data = [
        {
          details: { title: 'Zebra Inventory' },
          id: 'zi-1',
          internal: { edition: 1, name: 'ZI' },
          kind: 'FORM'
        },
        {
          details: { title: 'Mood Series' },
          id: 'series-1',
          kind: 'SERIES',
          seriesItems: []
        },
        {
          details: { title: 'Anxiety Scale' },
          id: 'as-1',
          internal: { edition: 1, name: 'AS' },
          kind: 'FORM'
        }
      ];
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      expect(Object.values(result.current.instrumentOptions)).toEqual([
        'Anxiety Scale',
        'Mood Series',
        'Zebra Inventory'
      ]);
    });

    it('should list each series separately without edition options', () => {
      mockInfoQuery.data = [
        {
          details: { title: 'Intake Series' },
          id: 'series-1',
          kind: 'SERIES',
          seriesItems: [{ id: 'hq-1' }]
        },
        {
          details: { title: 'Follow-up Series' },
          id: 'series-2',
          kind: 'SERIES',
          seriesItems: [{ id: 'hq-2' }]
        }
      ];

      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));

      expect(result.current.instrumentOptions).toEqual({
        'series-1': 'Intake Series',
        'series-2': 'Follow-up Series'
      });
      act(() => result.current.setInstrumentId('series-1'));
      expect(result.current.editionOptions).toEqual({});
    });
  });
  describe('JSON', () => {
    it('Should download', async () => {
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      const { records } = result.current;
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      act(() => result.current.dl('JSON'));
      expect(records).toBeDefined();
      expect(mockDownloadFn).toHaveBeenCalledTimes(1);

      const [filename, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      expect(filename).toMatch('.json');
      const jsonContents = await getContentFn();
      expect(jsonContents).toContain(`"Date": "${COLLECTED_AT}"`);
      expect(jsonContents).toContain('"someValue": "abc"');
      expect(jsonContents).toContain('"SubjectID": "subject-1"');
    });
  });

  describe('export guards', () => {
    it('should refuse to export before an instrument is selected', () => {
      mockUseInstrument.mockReturnValue(null);
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      act(() => result.current.dl('CSV'));
      expect(mockAddNotification).toHaveBeenCalledWith({ message: 'errors.noInstrumentSelected', type: 'error' });
      expect(mockDownloadFn).not.toHaveBeenCalled();
    });

    // A series page asks for the series as if it were one instrument until the catalog says otherwise.
    it('should provide no instrument for a series, so an export never reads the internal name it lacks', () => {
      mockUseInstrument.mockReturnValue({ kind: 'SERIES' });
      const { result } = renderHook(() => useInstrumentVisualization({ params: { instrumentId: 'series-1' } }));
      expect(result.current.instrument).toBeNull();
    });

    it('should refuse to export an instrument with no records', () => {
      mockInstrumentRecords.data = [];
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      act(() => result.current.dl('CSV'));
      expect(mockAddNotification).toHaveBeenCalledWith({ message: 'errors.noDataToExport', type: 'error' });
      expect(mockDownloadFn).not.toHaveBeenCalled();
    });
  });

  describe('record shapes', () => {
    const renderWithRecords = async (records: { [key: string]: unknown }[]) => {
      mockInstrumentRecords.data = records;
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      await waitFor(() => {
        expect(result.current.records.length).toBeGreaterThan(0);
      });
      return result;
    };

    it('should serialize an object value in a wide table, so it is not exported as [object Object]', async () => {
      const result = await renderWithRecords(createMockRecords({ nested: { x: 1 } }));
      act(() => result.current.dl('Excel'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toMatchObject([{ nested: '{"x":1}' }]);
    });

    it('should export every field any record has in a wide table, so an answer missing from the first record is not dropped', async () => {
      const result = await renderWithRecords([
        ...createMockRecords({ score: 8 }),
        { ...createMockRecords({ comments: 'Felt rested', score: 6 })[0]!, id: 'record-2' }
      ]);
      act(() => result.current.dl('CSV'));
      const [, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      const [header, firstRow, secondRow] = (getContentFn() as string).split('\r\n');
      expect(header).toContain('score,comments');
      expect(firstRow!.endsWith('8,')).toBe(true);
      expect(secondRow!.endsWith('6,Felt rested')).toBe(true);
    });

    it('should export a date field in a wide table as a plain date, not a JSON-quoted string', async () => {
      const result = await renderWithRecords(createMockRecords({ dob: new Date('2000-01-02T00:00:00.000Z') }));
      act(() => result.current.dl('CSV'));
      const [, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      const csv = getContentFn() as string;
      expect(csv.endsWith(',2000-01-02')).toBe(true);
      expect(csv).not.toContain('"2000-01-02');

      act(() => result.current.dl('Excel'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toMatchObject([{ dob: '2000-01-02' }]);
    });

    it('should export a null value in a wide table as an empty cell, not the text null', async () => {
      const result = await renderWithRecords(createMockRecords({ notes: null }));
      act(() => result.current.dl('CSV'));
      const [, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
      const [, row] = (getContentFn() as string).split('\r\n');
      expect(row!.endsWith('testusername,')).toBe(true);

      act(() => result.current.dl('Excel'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toMatchObject([{ notes: null }]);
    });

    it('should write a date field in a long Excel export as the date entered rather than a raw Date', async () => {
      const result = await renderWithRecords(createMockRecords({ dob: new Date('2000-01-02T00:00:00.000Z') }));
      act(() => result.current.dl('Excel Long'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toEqual([
        expect.objectContaining({ Value: '2000-01-02', Variable: 'dob' })
      ]);
    });

    it('should format a set nested inside a record array across wide, long and JSON exports', async () => {
      const result = await renderWithRecords(createMockRecords({ items: [{ tags: new Set(['FRIENDS', 'MONEY']) }] }));
      act(() => result.current.dl('Excel'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toMatchObject([{ items: '[{"tags":"FRIENDS, MONEY"}]' }]);

      mockExcelDownloadFn.mockClear();
      act(() => result.current.dl('Excel Long'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toEqual([
        expect.objectContaining({ Value: 'FRIENDS, MONEY', Variable: 'items-tags' })
      ]);

      act(() => result.current.dl('JSON'));
      const [, getJsonFn] = mockDownloadFn.mock.calls[0] ?? [];
      const parsed = JSON.parse(await (getJsonFn() as Promise<string>)) as { items: { tags: string }[] }[];
      expect(parsed[0]?.items).toEqual([{ tags: 'FRIENDS, MONEY' }]);
    });

    it('should keep dates as ISO strings and nulls as null in JSON exports', async () => {
      const result = await renderWithRecords(
        createMockRecords({ dob: new Date('2000-01-02T00:00:00.000Z'), notes: null })
      );
      act(() => result.current.dl('JSON'));
      const [, getJsonFn] = mockDownloadFn.mock.calls[0] ?? [];
      const parsed = JSON.parse(await (getJsonFn() as Promise<string>)) as { dob: string; notes: null }[];
      expect(parsed[0]).toMatchObject({ dob: '2000-01-02T00:00:00.000Z', notes: null });
    });

    it('should export each entry of a record array as its own variable in a long table', async () => {
      const result = await renderWithRecords(createMockRecords({ items: [{ a: 1, b: 2 }] }));
      act(() => result.current.dl('Excel Long'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toEqual([
        expect.objectContaining({ GroupID: 'group-1', Value: 1, Variable: 'items-a' }),
        expect.objectContaining({ GroupID: 'group-1', Value: 2, Variable: 'items-b' })
      ]);
    });

    describe('list answers in a long table', () => {
      const exportLongRows = async (data: { [key: string]: unknown }) => {
        const result = await renderWithRecords(createMockRecords(data));
        act(() => result.current.dl('Excel Long'));
        const rows = mockExcelDownloadFn.mock.calls[0]?.[1] as { Value: unknown; Variable: string }[];
        return rows.map(({ Value, Variable }) => [Variable, Value]);
      };

      it('should give each number and boolean its own numbered row, so none is dropped', async () => {
        expect(await exportLongRows({ correct: [true, false], rts: [512, 640] })).toEqual([
          ['correct-0', true],
          ['correct-1', false],
          ['rts-0', 512],
          ['rts-1', 640]
        ]);
      });

      it('should keep each string whole rather than splitting it into letters', async () => {
        expect(await exportLongRows({ colors: ['red', 'blue'] })).toEqual([
          ['colors-0', 'red'],
          ['colors-1', 'blue']
        ]);
      });

      it('should format each date and set in a list, neither of which has keys to expand', async () => {
        const list = [new Date('2000-01-02T00:00:00.000Z'), new Set(['FRIENDS', 'MONEY'])];
        expect(await exportLongRows({ list })).toEqual([
          ['list-0', '2000-01-02'],
          ['list-1', 'FRIENDS, MONEY']
        ]);
      });

      it('should leave the value of a missed item empty, so the items after it keep their positions', async () => {
        const result = await renderWithRecords(createMockRecords({ rts: [512, null, 640] }));
        act(() => result.current.dl('CSV Long'));
        const [, getContentFn] = mockDownloadFn.mock.calls[0] ?? [];
        const [, ...rows] = (getContentFn() as string).split('\r\n');
        expect(rows.map((row) => row.split(',').slice(-2))).toEqual([
          ['rts-0', '512'],
          ['rts-1', ''],
          ['rts-2', '640']
        ]);
      });

      it('should name the fields of a record array as before when one of its items is missing', async () => {
        const meds = [{ dose: 5, name: 'A' }, null, { dose: 10, name: 'B' }];
        expect(await exportLongRows({ meds })).toEqual([
          ['meds-dose', 5],
          ['meds-name', 'A'],
          ['meds-1', null],
          ['meds-dose', 10],
          ['meds-name', 'B']
        ]);
      });

      it('should keep naming the values of a list of lists by their inner positions, since exported names are stable', async () => {
        const path = [
          [12, 30],
          [14, 35]
        ];
        expect(await exportLongRows({ path })).toEqual([
          ['path-0', 12],
          ['path-1', 30],
          ['path-0', 14],
          ['path-1', 35]
        ]);
      });

      it('should not number a missed item beside nested lists, where it would pass for one of their values', async () => {
        expect(await exportLongRows({ path: [[12, 30], null, [14, 35]] })).toEqual([
          ['path-0', 12],
          ['path-1', 30],
          ['path', null],
          ['path-0', 14],
          ['path-1', 35]
        ]);
      });

      it('should keep a matrix answer in a single cell', async () => {
        expect(await exportLongRows({ matrix: { q1: 1, q2: 2 } })).toEqual([['matrix', '{"q1":1,"q2":2}']]);
      });
    });

    it('should attribute a wide export to the record group, not the current group', async () => {
      mockStore.currentGroup = null;
      const result = await renderWithRecords(createMockRecords({ someValue: 'abc' }));
      act(() => result.current.dl('Excel'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toMatchObject([{ GroupID: 'group-1' }]);
    });

    it('should fall back to the root group name when the record carries no group', async () => {
      const records = createMockRecords({ someValue: 'abc' });
      delete (records[0] as { [key: string]: unknown }).groupId;
      const result = await renderWithRecords(records);
      act(() => result.current.dl('Excel'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toMatchObject([{ GroupID: 'root' }]);
    });

    it('should attribute every long export row to the root group when the record carries no group', async () => {
      const records = createMockRecords({ items: [{ a: 1 }], someValue: 'abc' });
      delete (records[0] as { [key: string]: unknown }).groupId;
      const result = await renderWithRecords(records);
      act(() => result.current.dl('Excel Long'));
      expect(mockExcelDownloadFn.mock.calls[0]?.[1]).toEqual([
        expect.objectContaining({ GroupID: 'root', Variable: 'items-a' }),
        expect.objectContaining({ GroupID: 'root', Variable: 'someValue' })
      ]);
    });

    it('should merge the computed measures into the record, ignoring data that is not an object', async () => {
      const result = await renderWithRecords([
        {
          computedMeasures: { total: 3 },
          data: null,
          date: FIXED_TEST_DATE,
          id: 'record-1',
          instrumentId: 'instrument-1',
          session: null,
          subjectId: 'group-1$subject-1'
        }
      ]);
      expect(result.current.records).toEqual([
        {
          __date__: FIXED_TEST_DATE,
          __groupId__: null,
          __id__: 'record-1',
          __instrumentId__: 'instrument-1',
          __method__: null,
          __seriesId__: null,
          __seriesName__: null,
          __subjectId__: 'group-1$subject-1',
          __time__: FIXED_TEST_DATE.getTime(),
          total: 3,
          username: 'N/A'
        }
      ]);
    });

    it('should show no records until they have loaded, without reporting an error', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      mockInstrumentRecords.data = undefined;
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      expect(result.current.records).toEqual([]);
      expect(mockAddNotification).not.toHaveBeenCalled();
      expect(consoleError).not.toHaveBeenCalled();
    });
  });

  describe('showing another instrument', () => {
    beforeEach(() => {
      // Only the records of hq-1 have arrived, so any shown for another instrument are left over from it.
      mockUseInstrumentRecords.mockImplementation(({ params }) => {
        return params.instrumentId === 'hq-1' ? mockInstrumentRecords : { data: undefined };
      });
    });

    it('should neither list nor download the records of the instrument chosen before', () => {
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      act(() => result.current.setInstrumentId('hq-1'));
      expect(result.current.records).toHaveLength(1);
      act(() => result.current.setInstrumentId('hq-2'));
      expect(result.current.records).toEqual([]);
      act(() => result.current.dl('CSV'));
      expect(mockDownloadFn).not.toHaveBeenCalled();
    });

    it('should not pair the records of one instrument with the route of another, not even for one render', () => {
      const renders: { recordCount: number; routeInstrumentId: string }[] = [];
      const { rerender } = renderHook(
        ({ instrumentId }: { instrumentId: string }) => {
          const { records } = useInstrumentVisualization({ params: { instrumentId } });
          renders.push({ recordCount: records.length, routeInstrumentId: instrumentId });
        },
        { initialProps: { instrumentId: 'hq-1' } }
      );
      rerender({ instrumentId: 'hq-2' });
      expect(renders).toContainEqual({ recordCount: 1, routeInstrumentId: 'hq-1' });
      expect(renders).not.toContainEqual({ recordCount: 1, routeInstrumentId: 'hq-2' });
    });
  });

  describe('instrument options', () => {
    it('should keep the latest edition regardless of the order the editions arrive in', () => {
      mockInfoQuery.data = [
        { details: { title: 'HQ v2' }, id: 'hq-2', internal: { edition: 2, name: 'HQ' }, kind: 'FORM' },
        { details: { title: 'HQ v1' }, id: 'hq-1', internal: { edition: 1, name: 'HQ' }, kind: 'FORM' }
      ];
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      expect(result.current.instrumentOptions).toEqual({ 'hq-2': 'HQ v2' });
    });

    it('should offer no instruments or editions while the instrument info is loading', () => {
      mockInfoQuery.data = undefined;
      const { result } = renderHook(() => useInstrumentVisualization({ params: { subjectId: 'testId' } }));
      act(() => result.current.setInstrumentId('hq-1'));
      expect(result.current.instrumentOptions).toEqual({});
      expect(result.current.editionOptions).toEqual({});
    });

    // The instrument table holds its filters in the URL and narrows every consumer through this
    // predicate, which is what keeps a filtered table and its download describing the same set.
    it('should narrow the records to those the supplied predicate keeps', async () => {
      mockInstrumentRecords.data = [
        ...createMockRecords({ someValue: 'abc' }),
        { ...createMockRecords({ someValue: 'xyz' })[0]!, id: 'record-2', subjectId: 'group-1$subject-2' }
      ];
      const { result } = renderHook(() => {
        return useInstrumentVisualization({
          params: { filterRecord: (record) => record.someValue === 'xyz', subjectId: 'testId' }
        });
      });
      await waitFor(() => expect(result.current.records).toHaveLength(1));
      expect(result.current.records[0]!.someValue).toBe('xyz');
    });

    // The per-instrument view takes its instrument from the route, so navigating between editions
    // changes it underneath the hook rather than through setInstrumentId.
    it('should adopt the instrument the route names when it changes underneath the hook', () => {
      const { rerender, result } = renderHook(
        ({ instrumentId }: { instrumentId: string }) => useInstrumentVisualization({ params: { instrumentId } }),
        { initialProps: { instrumentId: 'hq-1' } }
      );
      expect(result.current.instrumentId).toBe('hq-1');
      rerender({ instrumentId: 'hq-2' });
      expect(result.current.instrumentId).toBe('hq-2');
    });
  });
});
