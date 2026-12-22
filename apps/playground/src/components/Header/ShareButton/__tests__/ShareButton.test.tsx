// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { decodeShareURL } from '@opendatacapture/playground-url';
import type { encodeShareURL } from '@opendatacapture/playground-url';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { ShareButton } from '../ShareButton';

const mocks = vi.hoisted(() => ({ encodeShareURL: vi.fn<typeof encodeShareURL>() }));

vi.mock('@opendatacapture/playground-url', async (importOriginal) => {
  const original = await importOriginal<typeof import('@opendatacapture/playground-url')>();
  mocks.encodeShareURL.mockImplementation(original.encodeShareURL);
  return { ...original, encodeShareURL: mocks.encodeShareURL };
});

vi.mock('idb-keyval', () => ({ del: vi.fn(), get: vi.fn(), set: vi.fn() }));

vi.mock('@/instruments', () => {
  const defaultSelectedInstrument = {
    category: 'Templates',
    files: [{ content: 'export default {};', name: 'index.ts' }],
    id: 'default',
    kind: 'FORM',
    label: 'Unilingual Form'
  };
  return { defaultInstruments: [defaultSelectedInstrument], defaultSelectedInstrument };
});

describe('ShareButton', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  beforeEach(() => {
    render(<ShareButton />);
  });

  afterEach(cleanup);

  it('should not build the link when the pointer or the focus passes over it, since that compresses every file', () => {
    const button = screen.getByRole('button', { name: 'Share' });
    fireEvent.focus(button);
    fireEvent.blur(button);
    fireEvent.pointerMove(button);
    fireEvent.pointerLeave(button);
    expect(mocks.encodeShareURL).not.toHaveBeenCalled();
  });

  it('should build a link to the code in the editor, saved or not, once when the popover opens', () => {
    const edited = { content: 'export default { edited: true };' };
    act(() => useAppStore.getState().updateFile('index.ts', edited));
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    const { value } = screen.getByRole<HTMLInputElement>('textbox', { name: 'Share Link' });
    expect(decodeShareURL(new URL(value))).toEqual({
      files: [{ ...edited, name: 'index.ts' }],
      label: 'Unilingual Form'
    });
    expect(mocks.encodeShareURL).toHaveBeenCalledOnce();
  });

  it('should keep Preview Mode on when the popover is closed and opened again', () => {
    const button = screen.getByRole('button', { name: 'Share' });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(button);
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(button);
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Share Link' }).value).toContain('fullscreen=1');
  });

  it('should move the focus into the popover but to none of its controls, since the help button would open its tooltip', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByRole('dialog').firstElementChild).toBe(document.activeElement);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('should explain Preview Mode when its help button has the focus, not only when the mouse is over it', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    const help = screen.getByRole('button', { name: 'About Preview Mode' });
    fireEvent.focus(help);
    expect(document.getElementById(help.getAttribute('aria-describedby')!)!.textContent).toContain('fullscreen');
  });
});
