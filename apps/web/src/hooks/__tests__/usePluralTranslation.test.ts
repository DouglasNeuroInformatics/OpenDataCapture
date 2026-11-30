import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { usePluralTranslation } from '../usePluralTranslation';

import '@/services/i18n';

const forms = {
  one: { en: '{} file', es: '{} archivo', fr: '{} fichier' },
  other: { en: '{} files', es: '{} archivos', fr: '{} fichiers' }
};

const translate = (count: number) => {
  const { result } = renderHook(() => usePluralTranslation());
  return result.current(count, forms);
};

describe('usePluralTranslation', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should use the singular form for one', () => {
    expect(translate(1)).toBe('1 file');
  });

  it('should use the plural form for any other count, including zero', () => {
    expect([translate(0), translate(2)]).toStrictEqual(['0 files', '2 files']);
  });

  it('should read zero as singular in French, which does not pluralize it', () => {
    i18n.changeLanguage('fr');
    expect([translate(0), translate(1), translate(2)]).toStrictEqual(['0 fichier', '1 fichier', '2 fichiers']);
  });

  it('should use the plural form for a count Spanish classes as many', () => {
    i18n.changeLanguage('es');
    expect(translate(1_000_000)).toBe('1000000 archivos');
  });

  it('should fill further arguments after the count', () => {
    const { result } = renderHook(() => usePluralTranslation());
    expect(
      result.current(
        3,
        {
          one: { en: '{} of {}', es: '{} de {}', fr: '{} sur {}' },
          other: { en: '{} of {}', es: '{} de {}', fr: '{} sur {}' }
        },
        '5'
      )
    ).toBe('3 of 5');
  });
});
