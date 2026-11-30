import { useCallback } from 'react';

import { camelToSnakeCase } from '@douglasneuroinformatics/libjs';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

// `username` is the one record field the platform adds rather than the instrument.
export function useRecordFieldLabel() {
  const { t } = useTranslation();
  return useCallback(
    (key: string) => (key === 'username' ? t('common.username') : camelToSnakeCase(key).toUpperCase()),
    [t]
  );
}
