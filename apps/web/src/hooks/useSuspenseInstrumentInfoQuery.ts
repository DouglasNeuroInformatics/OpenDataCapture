import { useSuspenseQuery } from '@tanstack/react-query';

import { useInstrumentInfoQueryOptions } from './useInstrumentInfoQuery';

import type { InstrumentInfoQueryParams } from './useInstrumentInfoQuery';

/** For a page whose loader prefetches `instrumentInfoQueryOptions` with the same params. */
export function useSuspenseInstrumentInfoQuery({ params }: { params?: InstrumentInfoQueryParams } = {}) {
  return useSuspenseQuery(useInstrumentInfoQueryOptions({ params }));
}
