import { $SubjectIdentificationCounts } from '@opendatacapture/schemas/subject-identification';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

/**
 * Fetched only while `isEnabled`, which is while an administrator is about to turn a method off. A
 * failure stays here rather than reaching the error boundary, which would discard the unsaved edits
 * on the page around it; the counts are only shown as unknown.
 */
export function useSubjectIdentificationCountsQuery({ isEnabled }: { isEnabled: boolean }) {
  return useQuery({
    enabled: isEnabled,
    queryFn: async () => {
      const response = await axios.get('/v1/subjects/identification/counts');
      return $SubjectIdentificationCounts.parseAsync(response.data);
    },
    queryKey: ['subject-identification-counts'],
    throwOnError: false
  });
}
