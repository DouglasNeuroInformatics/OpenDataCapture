// @vitest-environment happy-dom

import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@/services/i18n';

import CapWidget from '../Cap';

vi.mock('@cap.js/widget', () => ({}));

function dispatchSolve(element: Element, token: string) {
  element.dispatchEvent(new CustomEvent('solve', { detail: { token } }));
}

describe('CapWidget', () => {
  afterEach(() => {
    cleanup();
    i18n.changeLanguage('en');
  });

  it('should point the widget at the gateway auth endpoint, where the challenge is issued and redeemed', () => {
    const { container } = render(<CapWidget onSolve={vi.fn()} />);
    expect(container.querySelector('cap-widget')?.getAttribute('data-cap-api-endpoint')).toBe('/api/auth/');
  });

  it("should set every widget label in the page's language, since the widget otherwise reads it from the browser's", () => {
    i18n.changeLanguage('fr');
    const { container } = render(<CapWidget onSolve={vi.fn()} />);
    const { attributes } = container.querySelector('cap-widget')!;
    const labels = Array.from(attributes, ({ name, value }) => [name, value]).filter(([name]) => {
      return name?.startsWith('data-cap-i18n-');
    });
    expect(Object.fromEntries(labels)).toEqual({
      'data-cap-i18n-error-aria-label': "Une erreur s'est produite. Réessayez.",
      'data-cap-i18n-error-label': 'Erreur',
      'data-cap-i18n-group-aria-label': 'Vérification humaine',
      'data-cap-i18n-initial-state': 'Je suis un humain',
      'data-cap-i18n-required-label': 'Vérifiez que vous êtes humain',
      'data-cap-i18n-solved-label': 'Je suis un humain',
      'data-cap-i18n-troubleshooting-label': 'Dépannage',
      'data-cap-i18n-verified-aria-label': 'Nous avons vérifié que vous êtes humain, vous pouvez continuer',
      'data-cap-i18n-verify-aria-label': 'Cliquez pour vérifier que vous êtes humain',
      'data-cap-i18n-verifying-aria-label': 'Vérification que vous êtes humain, veuillez patienter',
      'data-cap-i18n-verifying-label': 'Vérification…',
      'data-cap-i18n-wasm-disabled': 'Activez WASM pour une résolution bien plus rapide'
    });
  });

  it('should pass the token from a solved challenge to the caller', () => {
    const onSolve = vi.fn();
    const { container } = render(<CapWidget onSolve={onSolve} />);
    dispatchSolve(container.querySelector('cap-widget')!, 'token-1');
    expect(onSolve).toHaveBeenCalledWith('token-1');
  });
});
