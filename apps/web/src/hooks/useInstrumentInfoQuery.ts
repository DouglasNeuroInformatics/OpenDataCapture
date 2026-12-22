import type { InstrumentKind } from '@opendatacapture/runtime-core';
import { $InstrumentInfo } from '@opendatacapture/schemas/instrument';
import { queryOptions, useQuery } from '@tanstack/react-query';
import axios from 'axios';

import { useAppStore } from '@/store';

import { useInstrumentInfoTranslator } from './useInstrumentInfoTranslator';

export type InstrumentInfoQueryParams = {
  allEditions?: boolean;
  kind?: InstrumentKind;
  subjectId?: string;
};

export const instrumentInfoQueryOptions = ({
  groupId,
  params
}: {
  groupId: string | undefined;
  params?: InstrumentInfoQueryParams;
}) => {
  return queryOptions({
    queryFn: async () => {
      const response = await axios.get('/v1/instruments/info', { params: { ...params, groupId } });
      return $InstrumentInfo.array().parseAsync(response.data);
    },
    queryKey: ['instrument-info', groupId, params?.kind, params?.subjectId, params?.allEditions]
  });
};

export function useInstrumentInfoQuery({ params }: { params?: InstrumentInfoQueryParams } = {}) {
  const groupId = useAppStore((store) => store.currentGroup?.id);
  const select = useInstrumentInfoTranslator();
  return useQuery({ ...instrumentInfoQueryOptions({ groupId, params }), select });
}
