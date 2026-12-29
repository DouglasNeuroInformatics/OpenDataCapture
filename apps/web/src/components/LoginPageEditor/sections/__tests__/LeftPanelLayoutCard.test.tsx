import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { BrandingConfig } from '@opendatacapture/schemas/setup';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LeftPanelLayoutCard } from '../LeftPanelLayoutCard';
import { renderWithBrandingEditor } from './SectionCards.harness';

import type { BrandingEditor } from '../../hooks';

import '@/services/i18n';

async function renderCard(branding: BrandingConfig | null = null) {
  let latestEditor: BrandingEditor | undefined;
  await renderWithBrandingEditor((editor) => {
    latestEditor = editor;
    return <LeftPanelLayoutCard editor={editor} />;
  }, branding);
  return { form: () => latestEditor!.form };
}

const alignmentPicker = () => screen.getByRole('combobox', { name: 'Content Vertical Alignment' });

describe('LeftPanelLayoutCard', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should show the top alignment when nothing is saved, since that is where the content starts', async () => {
    await renderCard();
    expect(alignmentPicker().textContent).toBe('Top');
  });

  it('should show the saved alignment, so the admin sees what the login page is drawing', async () => {
    await renderCard({ panelVerticalAlignment: 'bottom' });
    expect(alignmentPicker().textContent).toBe('Bottom');
  });

  it('should set the alignment the admin picks', async () => {
    const { form } = await renderCard();
    fireEvent.click(alignmentPicker());
    fireEvent.click(screen.getByRole('option', { name: 'Center' }));
    expect(form().panelVerticalAlignment).toBe('center');
  });

  it('should offer every alignment the panel can draw', async () => {
    await renderCard();
    fireEvent.click(alignmentPicker());
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Top', 'Center', 'Bottom']);
  });
});
