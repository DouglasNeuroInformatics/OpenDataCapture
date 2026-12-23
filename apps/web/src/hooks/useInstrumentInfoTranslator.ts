import { useCallback } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { translateInstrumentInfo } from '@opendatacapture/instrument-utils';
import type { InstrumentInfo } from '@opendatacapture/schemas/instrument';

/**
 * A `select` for the queries that read the instrument list. Translated on the way out of the cache
 * rather than keyed on the language: a page that shows a fallback without data would unmount on every
 * language switch, and lose what was entered into it.
 */
export function useInstrumentInfoTranslator() {
  const { resolvedLanguage } = useTranslation();
  return useCallback(
    (infos: InstrumentInfo[]) => infos.map((info) => translateInstrumentInfo(info, resolvedLanguage ?? 'en')),
    [resolvedLanguage]
  );
}
