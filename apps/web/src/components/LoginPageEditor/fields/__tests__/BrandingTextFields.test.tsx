import type { ComponentProps } from 'react';

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderWithBrandingEditor } from '../../sections/__tests__/SectionCards.harness';
import { BrandingTextFields } from '../BrandingTextFields';

import '@/services/i18n';

const renderFields = (props: Omit<ComponentProps<typeof BrandingTextFields>, 'editor' | 'field'>) => {
  return renderWithBrandingEditor((editor) => <BrandingTextFields editor={editor} field="instanceName" {...props} />);
};

const englishInput = () => screen.getByRole<HTMLInputElement | HTMLTextAreaElement>('textbox', { name: 'English' });

describe('BrandingTextFields', () => {
  afterEach(cleanup);

  it('should offer a single-line input, with its placeholder, when no number of rows is given', async () => {
    await renderFields({ maxLength: 60, placeholder: 'Open Data Capture' });
    expect(englishInput().tagName).toBe('INPUT');
    expect(englishInput().placeholder).toBe('Open Data Capture');
  });

  it('should offer a text area of the given number of rows', async () => {
    await renderFields({ maxLength: 300, rows: 3 });
    expect(englishInput().tagName).toBe('TEXTAREA');
    expect(englishInput().getAttribute('rows')).toBe('3');
  });

  it.each([undefined, 3])(
    'should limit the length of the text (rows: %s), since the API refuses more',
    async (rows) => {
      await renderFields({ maxLength: 300, rows });
      expect(englishInput().maxLength).toBe(300);
    }
  );
});
