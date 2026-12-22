// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { encodeShareURL } from '@opendatacapture/playground-url';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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
    mocks.encodeShareURL.mockClear();
    render(<ShareButton />);
  });

  afterEach(cleanup);

  it('should not build the link when the pointer or the focus passes over it, since that compresses every file', () => {
    const button = screen.getByRole('button');
    fireEvent.focus(button);
    fireEvent.blur(button);
    fireEvent.pointerMove(button);
    fireEvent.pointerLeave(button);
    expect(mocks.encodeShareURL).not.toHaveBeenCalled();
  });

  it('should build the link once when the popover opens', () => {
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe(mocks.encodeShareURL.mock.results[0]!.value.href);
    expect(mocks.encodeShareURL).toHaveBeenCalledOnce();
  });

  it('should keep Preview Mode on when the popover is closed and opened again', () => {
    const button = screen.getByRole('button');
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(button);
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(button);
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toContain('fullscreen=1');
  });
});
