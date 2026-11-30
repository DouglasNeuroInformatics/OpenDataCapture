import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import type { UploadInstrumentRecordsData } from '@opendatacapture/schemas/instrument-records';
import { useMutation } from '@tanstack/react-query';
import axios from 'axios';

import { serializeUploadRecords } from '@/utils/upload';

export function useUploadInstrumentRecordsMutation() {
  const addNotification = useNotificationsStore((store) => store.addNotification);
  return useMutation({
    mutationFn: async (data: UploadInstrumentRecordsData) => {
      await axios.post(
        '/v1/instrument-records/upload',
        { ...data, records: serializeUploadRecords(data.records) } satisfies UploadInstrumentRecordsData,
        {
          meta: {
            disableDefaultTimeout: true
          }
        }
      );
    },
    onSuccess() {
      addNotification({ type: 'success' });
    }
  });
}
