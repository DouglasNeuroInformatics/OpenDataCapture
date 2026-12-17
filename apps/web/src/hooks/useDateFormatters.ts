import { createContext, useContext, useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { DEFAULT_DISPLAY_TIME_ZONE } from '@opendatacapture/schemas/setup';
import type { DisplayTimeZone } from '@opendatacapture/schemas/setup';

import { formatISODate, formatTimestamp } from '@/utils/date-time';

export const DisplayTimeZoneContext = createContext<DisplayTimeZone>(DEFAULT_DISPLAY_TIME_ZONE);

/** Localized labels and ISO values use the same clock. Calendar dates such as birthdays have no time zone. */
export function useDateFormatters() {
  const { resolvedLanguage } = useTranslation();
  const displayTimeZone = useContext(DisplayTimeZoneContext);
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
