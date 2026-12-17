import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDateFormatters } from '../useDateFormatters';

import '@/services/i18n';

const setup = vi.hoisted(() => ({ displayTimeZone: 'UTC' }));

vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: setup }) }));

const moment = new Date('2026-10-01T14:30:05Z');

const formatters = () => renderHook(() => useDateFormatters()).result.current;

describe('useDateFormatters', () => {
  beforeEach(() => {
    setup.displayTimeZone = 'UTC';
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should follow changes to the instance time zone outside the route layout', () => {
    const { rerender, result } = renderHook(() => useDateFormatters());
    expect(result.current.timeZone).toBe('UTC');
    setup.displayTimeZone = 'local';
    rerender();
    expect(result.current.timeZone).toBeUndefined();
    expect(result.current.formatDateTime(moment)).toBe(
      new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'long' }).format(moment)
    );
  });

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
