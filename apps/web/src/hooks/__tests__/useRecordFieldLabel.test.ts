import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useRecordFieldLabel } from '../useRecordFieldLabel';

import '@/services/i18n';

const label = (key: string) => renderHook(() => useRecordFieldLabel()).result.current(key);

describe('useRecordFieldLabel', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should snake-case a measure, so its header matches the exported column name', () => {
    expect(label('totalScore')).toBe('TOTAL_SCORE');
  });

  it('should translate the username the platform adds, since it is copy rather than a measure', () => {
    expect(label('username')).toBe('Username');
    i18n.changeLanguage('fr');
    expect(label('username')).toBe("Nom d'utilisateur");
  });
});
