import { useCallback } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { translateInstrumentInfo } from '@opendatacapture/instrument-utils';
import type { InstrumentKind } from '@opendatacapture/runtime-core';
import { $InstrumentInfo } from '@opendatacapture/schemas/instrument';
import type { InstrumentInfo } from '@opendatacapture/schemas/instrument';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

import { useAppStore } from '@/store';

type UseInstrumentInfoQueryOptions<TKind extends InstrumentKind> = {
  params?: {
    allEditions?: boolean;
    kind?: TKind;
    subjectId?: string;
  };
};

export function useInstrumentInfoQuery<TKind extends InstrumentKind>({
  params
}: UseInstrumentInfoQueryOptions<TKind> = {}) {
  const { resolvedLanguage } = useTranslation();
  const currentGroupId = useAppStore((store) => store.currentGroup?.id);
  // Translated on the way out of the cache rather than keyed on the language: a page that shows a
  // fallback without data would unmount on every language switch, and lose what was entered into it.
  const select = useCallback(
    (infos: InstrumentInfo[]) => infos.map((info) => translateInstrumentInfo(info, resolvedLanguage ?? 'en')),
    [resolvedLanguage]
  );
  return useQuery({
    queryFn: async () => {
      const response = await axios.get('/v1/instruments/info', {
        params: { ...params, groupId: currentGroupId }
      });
      return $InstrumentInfo.array().parseAsync(response.data);
    },
    queryKey: ['instrument-info', currentGroupId, params?.kind, params?.subjectId, params?.allEditions],
    select
  });
}
