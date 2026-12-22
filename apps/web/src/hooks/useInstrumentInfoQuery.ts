import { useCallback } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { translateInstrumentInfo } from '@opendatacapture/instrument-utils';
import type { InstrumentKind } from '@opendatacapture/runtime-core';
import { $InstrumentInfo } from '@opendatacapture/schemas/instrument';
import type { InstrumentInfo } from '@opendatacapture/schemas/instrument';
import { queryOptions, useQuery } from '@tanstack/react-query';
import axios from 'axios';

import { useAppStore } from '@/store';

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

export function useInstrumentInfoQueryOptions({ params }: { params?: InstrumentInfoQueryParams }) {
  const { resolvedLanguage } = useTranslation();
  const groupId = useAppStore((store) => store.currentGroup?.id);
  // Translated on the way out of the cache rather than keyed on the language: a page that shows a
  // fallback without data would unmount on every language switch, and lose what was entered into it.
  const select = useCallback(
    (infos: InstrumentInfo[]) => infos.map((info) => translateInstrumentInfo(info, resolvedLanguage ?? 'en')),
    [resolvedLanguage]
  );
  return { ...instrumentInfoQueryOptions({ groupId, params }), select };
}

export function useInstrumentInfoQuery({ params }: { params?: InstrumentInfoQueryParams } = {}) {
  return useQuery(useInstrumentInfoQueryOptions({ params }));
}
