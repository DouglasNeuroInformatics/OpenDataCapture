import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { InstrumentRendererContainer } from '../InstrumentRendererContainer';

import type { NavigationBlockerProps } from '../../NavigationBlockerDialog';

const CHILD_TEST_ID = 'instrument-body';

describe('InstrumentRendererContainer', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
    i18n.changeLanguage('en');
  });

  afterEach(() => {
    cleanup();
    i18n.changeLanguage('en');
  });

  it('should render all three step labels and update them when the language changes', () => {
    render(
      <InstrumentRendererContainer index={0}>
        <div data-testid={CHILD_TEST_ID} />
      </InstrumentRendererContainer>
    );

    expect(screen.getByText('Overview')).toBeTruthy();
    expect(screen.getByText('Content')).toBeTruthy();
    expect(screen.getByText('Summary')).toBeTruthy();
    expect(screen.getByTestId(CHILD_TEST_ID)).toBeTruthy();

    act(() => {
      i18n.changeLanguage('fr');
    });

    expect(screen.getByText('Aperçu')).toBeTruthy();
    expect(screen.getByText('Contenu')).toBeTruthy();
    expect(screen.getByText('Résumé')).toBeTruthy();
  });

  it('should lay out connectors relative to icon edges without inline pixel offsets, so container resizes cannot stale them', () => {
    render(
      <InstrumentRendererContainer index={1}>
        <div data-testid={CHILD_TEST_ID} />
      </InstrumentRendererContainer>
    );

    const icons = screen.getAllByTestId('stepper-icon');
    const connectors = screen.getAllByTestId('stepper-connector');

    expect(icons).toHaveLength(3);
    expect(connectors).toHaveLength(2);

    for (const connector of connectors) {
      expect(connector.style.left).toBe('');
      expect(connector.style.width).toBe('');
      expect(connector.className).toContain('left-[calc(50%+1.5rem)]');
      expect(connector.className).toContain('w-[calc(100%-3rem)]');
      expect(connector.parentElement?.className).toContain('flex-1');
    }
  });

  it('should mark completed and upcoming steps and connectors based on the active index', () => {
    const { rerender } = render(
      <InstrumentRendererContainer index={0}>
        <div data-testid={CHILD_TEST_ID} />
      </InstrumentRendererContainer>
    );

    let icons = screen.getAllByTestId('stepper-icon');
    let connectors = screen.getAllByTestId('stepper-connector');

    expect(icons[0]?.className).not.toContain('bg-slate-200');
    expect(icons[1]?.className).toContain('bg-slate-200');
    expect(icons[2]?.className).toContain('bg-slate-200');
    expect(connectors[0]?.className).toContain('border-slate-200');
    expect(connectors[1]?.className).toContain('border-slate-200');

    rerender(
      <InstrumentRendererContainer index={1}>
        <div data-testid={CHILD_TEST_ID} />
      </InstrumentRendererContainer>
    );

    icons = screen.getAllByTestId('stepper-icon');
    connectors = screen.getAllByTestId('stepper-connector');

    expect(icons[1]?.className).not.toContain('bg-slate-200');
    expect(icons[2]?.className).toContain('bg-slate-200');
    expect(connectors[0]?.className).toContain('border-sky-700');
    expect(connectors[1]?.className).toContain('border-slate-200');

    rerender(
      <InstrumentRendererContainer index={2}>
        <div data-testid={CHILD_TEST_ID} />
      </InstrumentRendererContainer>
    );

    icons = screen.getAllByTestId('stepper-icon');
    connectors = screen.getAllByTestId('stepper-connector');

    expect(icons[2]?.className).not.toContain('bg-slate-200');
    expect(connectors[0]?.className).toContain('border-sky-700');
    expect(connectors[1]?.className).toContain('border-sky-700');
  });

  it('should activate NavigationBlocker only while on the content step', () => {
    const NavigationBlocker = vi.fn((_props: NavigationBlockerProps) => null);

    const { rerender } = render(
      <InstrumentRendererContainer index={0} NavigationBlocker={NavigationBlocker}>
        <div data-testid={CHILD_TEST_ID} />
      </InstrumentRendererContainer>
    );
    expect(NavigationBlocker.mock.lastCall?.[0].active).toBe(false);

    rerender(
      <InstrumentRendererContainer index={1} NavigationBlocker={NavigationBlocker}>
        <div data-testid={CHILD_TEST_ID} />
      </InstrumentRendererContainer>
    );
    expect(NavigationBlocker.mock.lastCall?.[0].active).toBe(true);

    rerender(
      <InstrumentRendererContainer index={2} NavigationBlocker={NavigationBlocker}>
        <div data-testid={CHILD_TEST_ID} />
      </InstrumentRendererContainer>
    );
    expect(NavigationBlocker.mock.lastCall?.[0].active).toBe(false);
  });
});
