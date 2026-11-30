import { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

/**
 * The one way an admin table shows a date or a moment, in the interface language rather than the browser's,
 * so a French reader never gets a US month-first date: `formatDate` for a day, `formatDateTime` for
 * a moment down to the second.
 */
export function useDateFormatters() {
  const { resolvedLanguage } = useTranslation();
  return useMemo(() => {
    const dateFormat = new Intl.DateTimeFormat(resolvedLanguage, { dateStyle: 'medium' });
    const dateTimeFormat = new Intl.DateTimeFormat(resolvedLanguage, { dateStyle: 'medium', timeStyle: 'medium' });
    return {
      formatDate: (value: Date | number) => dateFormat.format(value),
      formatDateTime: (value: Date | number) => dateTimeFormat.format(value)
    };
  }, [resolvedLanguage]);
}
