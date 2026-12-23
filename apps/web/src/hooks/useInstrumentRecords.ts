import { reviver } from '@douglasneuroinformatics/libjs';
import { $InstrumentRecord } from '@opendatacapture/schemas/instrument-records';
import type { InstrumentRecordQueryParams } from '@opendatacapture/schemas/instrument-records';
import { hashKey, useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { omit } from 'lodash-es';

type UseInstrumentRecordsOptions = {
  enabled?: boolean;
  params: InstrumentRecordQueryParams;
};

export const useInstrumentRecords = (
  { enabled, params }: UseInstrumentRecordsOptions = {
    enabled: true,
    params: {}
  }
) => {
  return useQuery({
    enabled,
    // Another timeframe keeps the records it replaces until its own arrive, since those are still the
    // same subject's and instrument's. Records of any other request would pass for the ones asked for.
    // Compared as the cache compares keys, to which an undefined parameter is the same as an absent one.
    placeholderData: (previousRecords, previousQuery) => {
      const previousParams = previousQuery?.queryKey[1];
      return hashKey([omit(previousParams, 'minDate')]) === hashKey([omit(params, 'minDate')])
        ? previousRecords
        : undefined;
    },
    queryFn: async () => {
      const response = await axios.get('/v1/instrument-records', {
        params,
        transformResponse: [(data: string) => JSON.parse(data, reviver) as unknown]
      });
      return $InstrumentRecord.array().parseAsync(response.data);
    },
    queryKey: ['instrument-records', params] as const
  });
};
