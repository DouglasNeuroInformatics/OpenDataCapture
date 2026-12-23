import { $UploadDuplicates } from '@opendatacapture/schemas/instrument-records';
import type { $FindUploadDuplicatesData } from '@opendatacapture/schemas/instrument-records';
import { useMutation } from '@tanstack/react-query';
import axios from 'axios';

import { serializeUploadRecords } from '@/utils/upload';

/** A read sent as a POST, because the rows to compare are as large as the upload itself */
export function useFindUploadDuplicatesMutation() {
  return useMutation({
    mutationFn: async (data: $FindUploadDuplicatesData) => {
      const response = await axios.post(
        '/v1/instrument-records/upload/duplicates',
        { ...data, records: serializeUploadRecords(data.records) } satisfies $FindUploadDuplicatesData,
        {
          meta: {
            disableDefaultTimeout: true
          }
        }
      );
      return $UploadDuplicates.parse(response.data);
    },
    // The upload page shows the failure itself. The app default, `throwOnError: true`, would throw it while
    // rendering, and the route error boundary would replace the page that holds the error.
    throwOnError: false
  });
}
