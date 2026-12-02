import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { HelpBubble } from '../HelpBubble';

import '@/services/i18n';

// Not copy: this component renders whatever explanation its caller passes.
const EXPLANATION = 'What this setting does';

describe('HelpBubble', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should name itself for a reader who cannot see the question mark', () => {
    render(<HelpBubble>{EXPLANATION}</HelpBubble>);
    expect(screen.getByRole('button', { name: 'What this does' })).toBeTruthy();
  });

  it('should carry the caller testid, so an e2e test can find one bubble among several', () => {
    render(<HelpBubble data-testid="setting-help">{EXPLANATION}</HelpBubble>);
    expect(screen.getByTestId('setting-help')).toBeTruthy();
  });
});
