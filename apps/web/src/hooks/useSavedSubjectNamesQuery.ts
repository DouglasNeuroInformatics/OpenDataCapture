import { $SavedSubjectNamesSummary } from '@opendatacapture/schemas/subject-identification';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

/**
 * Fetched only while `isEnabled`, which is while an administrator is about to delete the saved names.
 * A failure stays here rather than reaching the error boundary, which would discard the unsaved edits
 * on the page around it.
 */
export function useSavedSubjectNamesQuery({ isEnabled }: { isEnabled: boolean }) {
  return useQuery({
    enabled: isEnabled,
    queryFn: async () => {
      const response = await axios.get('/v1/subjects/identification/saved-names');
      return $SavedSubjectNamesSummary.parseAsync(response.data);
    },
    queryKey: ['saved-subject-names'],
    throwOnError: false
  });
}
