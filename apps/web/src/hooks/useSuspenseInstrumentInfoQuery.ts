import { useSuspenseQuery } from '@tanstack/react-query';

import { useAppStore } from '@/store';

import { instrumentInfoQueryOptions } from './useInstrumentInfoQuery';
import { useInstrumentInfoTranslator } from './useInstrumentInfoTranslator';

import type { InstrumentInfoQueryParams } from './useInstrumentInfoQuery';

/** For a page whose loader prefetches `instrumentInfoQueryOptions` with the same params. */
export function useSuspenseInstrumentInfoQuery({ params }: { params?: InstrumentInfoQueryParams } = {}) {
  const groupId = useAppStore((store) => store.currentGroup?.id);
  const select = useInstrumentInfoTranslator();
  return useSuspenseQuery({ ...instrumentInfoQueryOptions({ groupId, params }), select });
}
