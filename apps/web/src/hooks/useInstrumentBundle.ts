import { $InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

import { useAppStore } from '@/store';

export function useInstrumentBundle(id: null | string, { throwOnError = true }: { throwOnError?: boolean } = {}) {
  const currentGroupId = useAppStore((store) => store.currentGroup?.id);
  return useQuery({
    enabled: Boolean(id),
    queryFn: async () => {
      const response = await axios.get(`/v1/instruments/bundle/${id}`, {
        meta: { disableDefaultErrorNotification: !throwOnError },
        params: { groupId: currentGroupId }
      });
      return $InstrumentBundleContainer.parseAsync(response.data);
    },
    // Keyed on `throwOnError` because a failure stays in the cache: shared, one a preview had already
    // shown in place would be thrown, without a new request, by a page that opens the same instrument.
    // The price is that an instrument opened soon after its preview is downloaded a second time.
    queryKey: ['instrument-bundle', currentGroupId, id, { throwOnError }],
    // The bundle behind an id never changes, so the refetch React Query would otherwise run whenever
    // the clinician returns to the tab only re-downloads a payload that can be many megabytes — and,
    // because queries throw on error, a failed one would replace the open instrument (and the data
    // entered into it) with the error boundary. Deleting a series drops its cached bundle instead,
    // in useDeleteSeriesInstrumentMutation.
    staleTime: Infinity,
    throwOnError
  });
}
