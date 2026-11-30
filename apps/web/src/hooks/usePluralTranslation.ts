import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { TranslationValue } from '@douglasneuroinformatics/libui/i18n';

type PluralForms = {
  one: TranslationValue;
  other: TranslationValue;
};

/**
 * Translates whichever form of a message agrees with a count, filling the count in as its first `{}`.
 *
 * The form is chosen by `Intl.PluralRules` against the interface language, not by comparing the count
 * to one: French reads zero as singular, where English and Spanish read it as plural.
 */
export function usePluralTranslation() {
  const { resolvedLanguage, t } = useTranslation();
  return (count: number, forms: PluralForms, ...args: string[]) => {
    const form = new Intl.PluralRules(resolvedLanguage).select(count) === 'one' ? forms.one : forms.other;
    return t(form, { args: [String(count), ...args] });
  };
}
