import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import { replacer } from '@douglasneuroinformatics/libjs';
import type { InstrumentRecordQueryParams } from '@opendatacapture/schemas/instrument-records';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useInstrumentRecords } from '../useInstrumentRecords';

type GetConfig = { params: unknown; transformResponse: [(data: string) => unknown] };

const mockAxios = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('axios', () => ({ default: mockAxios }));

const RECORD = {
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  data: { causes: new Set(['FRIENDS', 'MONEY']) },
  date: new Date('2025-01-01T12:00:00.000Z'),
  id: 'record-1',
  instrumentId: 'instrument-1',
  sessionId: 'session-1',
  subjectId: 'subject-1',
  updatedAt: new Date('2025-01-01T00:00:00.000Z')
};

/** Answer as the server would: a serialized body that only the request's own transform can revive. */
function respondWithSerialized(body: unknown) {
  mockAxios.get.mockImplementation((_url: string, config: GetConfig) => {
    return Promise.resolve({ data: config.transformResponse[0](JSON.stringify(body, replacer)) });
  });
}

function renderRecords(options?: Parameters<typeof useInstrumentRecords>[0]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return {
    ...renderHook((props) => useInstrumentRecords(props), { initialProps: options, wrapper }),
    queryClient
  };
}

describe('useInstrumentRecords', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    respondWithSerialized([RECORD]);
  });

  it('should request every record when called without options', async () => {
    const { result } = renderRecords();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockAxios.get).toHaveBeenCalledWith('/v1/instrument-records', expect.objectContaining({ params: {} }));
  });

  it('should revive serialized sets, so multi-select answers keep their type', async () => {
    const { result } = renderRecords();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data![0]!.data).toEqual({ causes: new Set(['FRIENDS', 'MONEY']) });
  });

  it('should load every record when one has a null measure, so a score of NaN does not empty the data hub', async () => {
    respondWithSerialized([RECORD, { ...RECORD, computedMeasures: { score: null }, id: 'record-2' }]);
    const { result } = renderRecords();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(2);
    expect(result.current.data![1]!.computedMeasures).toStrictEqual({ score: undefined });
  });

  it('should key the cache on every parameter, so a different filter does not serve stale records', async () => {
    const params = { instrumentId: 'instrument-1', subjectId: 'subject-1' };
    const { queryClient, result } = renderRecords({ params });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(['instrument-records', params])).toHaveLength(1);
  });

  describe('while the next records load', () => {
    const params = { groupId: 'group-1', instrumentId: 'instrument-1', subjectId: 'subject-1' };

    const requestNext = async (changed: InstrumentRecordQueryParams) => {
      const { rerender, result } = renderRecords({ params });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      mockAxios.get.mockReturnValue(new Promise(vi.fn()));
      rerender({ params: { ...params, ...changed } });
      return result.current.data;
    };

    it('should keep the records of another timeframe, so the table is not emptied in the meantime', async () => {
      expect(await requestNext({ minDate: new Date('2025-01-01') })).toHaveLength(1);
    });

    // The cache takes both shapes for one query and keeps the key of whichever hook asked first.
    it('should keep them although the first request left out the parameters that the next holds as undefined', async () => {
      const { rerender, result } = renderRecords({ params: { groupId: 'group-1', instrumentId: 'instrument-1' } });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      mockAxios.get.mockReturnValue(new Promise(vi.fn()));
      rerender({
        params: {
          groupId: 'group-1',
          instrumentId: 'instrument-1',
          kind: undefined,
          minDate: new Date('2025-01-01'),
          seriesInstrumentId: undefined,
          subjectId: undefined
        }
      });
      expect(result.current.data).toHaveLength(1);
    });

    it.each([
      { groupId: 'group-2' },
      { instrumentId: 'instrument-2' },
      { seriesInstrumentId: 'series-1' },
      { subjectId: 'subject-2' },
      { subjectId: undefined }
    ])(
      'should not keep those from before %o was requested, which would pass for the requested ones',
      async (changed) => {
        expect(await requestNext(changed)).toBeUndefined();
      }
    );
  });

  it('should not request anything while disabled', () => {
    renderRecords({ enabled: false, params: { instrumentId: 'instrument-1' } });
    expect(mockAxios.get).not.toHaveBeenCalled();
  });

  it('should fail when the response is not an array of records', async () => {
    respondWithSerialized([{ id: 'record-1' }]);
    const { result } = renderRecords();
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
