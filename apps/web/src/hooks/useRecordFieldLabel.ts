import { useCallback } from 'react';

import { camelToSnakeCase } from '@douglasneuroinformatics/libjs';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

/**
 * The header of a record table column derived from the records themselves. A measure keeps its
 * snake-cased name, so the header matches the exported column; `username` is the one such field the
 * platform adds rather than the instrument, so it is labelled as copy.
 */
export function useRecordFieldLabel() {
  const { t } = useTranslation();
  return useCallback(
    (key: string) => (key === 'username' ? t('common.username') : camelToSnakeCase(key).toUpperCase()),
    [t]
  );
}
