import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useDateFormatters } from '../useDateFormatters';

import '@/services/i18n';

// Local time, so the hour the formatter prints does not depend on the machine's time zone.
const moment = new Date(2026, 9, 1, 14, 30, 5);

const formatters = () => renderHook(() => useDateFormatters()).result.current;

describe('useDateFormatters', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should show a day as a medium date', () => {
    expect(formatters().formatDate(moment)).toBe('Oct 1, 2026');
  });

  it('should show a day in the interface language rather than the browser’s, so French reads day first', () => {
    i18n.changeLanguage('fr');
    expect(formatters().formatDate(moment)).toBe('1 oct. 2026');
  });

  it('should show a moment in the interface language, down to the second', () => {
    i18n.changeLanguage('fr');
    const formatted = formatters().formatDateTime(moment.getTime());
    expect(formatted).toContain('1 oct. 2026');
    expect(formatted).toContain('14:30:05');
  });
});
