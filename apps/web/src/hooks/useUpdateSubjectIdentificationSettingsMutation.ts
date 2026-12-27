import { $SubjectIdentificationSettings } from '@opendatacapture/schemas/subject-identification';
import type { $UpdateSubjectIdentificationSettingsData } from '@opendatacapture/schemas/subject-identification';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { subjectIdentificationSettingsQueryOptions } from './useSubjectIdentificationSettingsQuery';

// The Subject Identification tab says itself why a save failed, so this mutation raises no error
// toast and does not escape to the router error boundary: a failed save must leave the admin on the
// page with their unsaved edits, which means the caller has to see the rejection.
export function useUpdateSubjectIdentificationSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: $UpdateSubjectIdentificationSettingsData) => {
      const response = await axios.put('/v1/subjects/identification/settings', data, {
        meta: {
          disableDefaultErrorNotification: true,
          // Turning off the saving of names deletes one from every subject in the instance.
          disableDefaultTimeout: data.isNameSavingEnabled === false
        }
      });
      return $SubjectIdentificationSettings.parseAsync(response.data);
    },
    onSettled(_data, _error, { isNameSavingEnabled }) {
      // Removed rather than invalidated, which would show a deleted name until the subject is fetched
      // again. On failure too, since the names are gone if only the answer was lost.
      if (isNameSavingEnabled === false) {
        queryClient.removeQueries({ queryKey: ['subjects'] });
      }
    },
    async onSuccess(data) {
      // A read that began before the save would otherwise put the old settings back when it ends.
      await queryClient.cancelQueries({ queryKey: subjectIdentificationSettingsQueryOptions().queryKey });
      // Seeded from the response rather than invalidated: the tab decides whether to ask for
      // confirmation from whether a definition is stored, which must be true right after the first save.
      queryClient.setQueryData(subjectIdentificationSettingsQueryOptions().queryKey, data);
    },
    throwOnError: false
  });
}
