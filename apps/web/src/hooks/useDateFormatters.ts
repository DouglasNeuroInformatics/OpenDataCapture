import { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { formatISODate, formatTimestamp } from '@/utils/date-time';

import { useSetupStateQuery } from './useSetupStateQuery';

/** Localized labels and ISO values use the same clock. Calendar dates such as birthdays have no time zone. */
export function useDateFormatters() {
  const { resolvedLanguage } = useTranslation();
  const {
    data: { displayTimeZone }
  } = useSetupStateQuery();
  return useMemo(() => {
    // Intl uses the browser's time zone when timeZone is undefined.
    const timeZone = displayTimeZone === 'local' ? undefined : 'UTC';
    const dateFormat = new Intl.DateTimeFormat(resolvedLanguage, { dateStyle: 'medium', timeZone });
    const dateTimeFormat = new Intl.DateTimeFormat(resolvedLanguage, {
      dateStyle: 'medium',
      timeStyle: 'long',
      timeZone
    });
    return {
      displayTimeZone,
      formatDate: (value: Date | number) => dateFormat.format(value),
      formatDateTime: (value: Date | number) => dateTimeFormat.format(value),
      formatISODate: (date: Date) => formatISODate(date, displayTimeZone),
      formatTimestamp: (date: Date) => formatTimestamp(date, displayTimeZone),
      timeZone
    };
  }, [displayTimeZone, resolvedLanguage]);
}
