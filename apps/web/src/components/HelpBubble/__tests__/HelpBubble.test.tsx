import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

  it('should describe itself with the explanation while it has focus, so a screen reader reads the explanation out', () => {
    render(<HelpBubble>{EXPLANATION}</HelpBubble>);
    const bubble = screen.getByRole('button', { name: 'What this does' });
    fireEvent.focus(bubble);
    expect(document.getElementById(bubble.getAttribute('aria-describedby')!)!.textContent).toBe(EXPLANATION);
  });

  it('should show the explanation when it is pressed, which would close any other tooltip', () => {
    render(<HelpBubble>{EXPLANATION}</HelpBubble>);
    const bubble = screen.getByRole('button', { name: 'What this does' });
    fireEvent.focus(bubble);
    fireEvent.pointerDown(bubble);
    fireEvent.click(bubble);
    expect(screen.getByRole('tooltip').textContent).toBe(EXPLANATION);
  });

  it('should carry the caller testid, so an e2e test can find one bubble among several', () => {
    render(<HelpBubble data-testid="setting-help">{EXPLANATION}</HelpBubble>);
    expect(screen.getByTestId('setting-help')).toBeTruthy();
  });
});
