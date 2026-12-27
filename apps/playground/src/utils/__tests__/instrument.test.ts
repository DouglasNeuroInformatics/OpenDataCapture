import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createUniqueLabel, hasSameFiles } from '../instrument';

describe('createUniqueLabel', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  afterEach(() => {
    i18n.changeLanguage('en');
  });

  it('should keep a label that no other instrument has', () => {
    expect(createUniqueLabel('Mine', [{ label: 'Other' }])).toBe('Mine');
  });

  it('should use the first free suffix, so two instruments never share a label', () => {
    expect(createUniqueLabel('Mine', [{ label: 'Mine' }, { label: 'Mine (1)' }])).toBe('Mine (2)');
  });

  it('should name an instrument whose label is empty, so it does not appear as a blank row in the selector', () => {
    expect(createUniqueLabel('', [{ label: 'Unlabeled' }])).toBe('Unlabeled (1)');
  });

  it('should name an instrument without a label in the interface language, and suffix that name when it is taken', () => {
    i18n.changeLanguage('fr');
    expect(createUniqueLabel('', [])).toBe('Sans nom');
    expect(createUniqueLabel('', [{ label: 'Sans nom' }])).toBe('Sans nom (1)');
  });
});

describe('hasSameFiles', () => {
  const index = { content: 'export default {};', name: 'index.ts' };
  const styles = { content: 'body {}', name: 'styles.css' };

  it('should ignore the order of the files, which does not change the instrument', () => {
    expect(hasSameFiles([index, styles], [styles, index])).toBe(true);
  });

  it.each([
    ['is missing', [index]],
    ['has other content', [index, { ...styles, content: '' }]],
    ['has another name', [index, { ...styles, name: 'main.css' }]]
  ])('should tell instruments apart when a file %s', (_, files) => {
    expect(hasSameFiles([index, styles], files)).toBe(false);
  });
});
