// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { RestoreDefaultsDialog } from '../RestoreDefaultsDialog';

const store = vi.hoisted(() => {
  const calls: string[] = [];
  return {
    calls,
    persist: { clearStorage: () => calls.push('clearStorage') },
    state: {
      resetInstruments: () => calls.push('resetInstruments'),
      resetSettings: () => calls.push('resetSettings')
    }
  };
});

vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    <TSelected,>(selector: (state: typeof store.state) => TSelected) => selector(store.state),
    { persist: store.persist }
  )
}));

describe('RestoreDefaultsDialog', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  afterEach(() => {
    cleanup();
  });

  it('should delete the saved data before it saves the defaults, which are not saved over data that could not be read', () => {
    render(<RestoreDefaultsDialog isOpen setIsOpen={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(store.calls).toEqual(['clearStorage', 'resetInstruments', 'resetSettings']);
  });
});
