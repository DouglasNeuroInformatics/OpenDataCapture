import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { CopyButton } from '../CopyButton';

describe('CopyButton', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
    i18n.changeLanguage('en');
  });

  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) }
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('should expose an accessible name, so the copy action is announced', () => {
    render(<CopyButton text="copy me" />);
    expect(screen.getByRole('button', { name: 'Copy to Clipboard' })).toBeTruthy();
  });

  it('should take its name from the caller, who knows what is copied', () => {
    render(<CopyButton label={{ en: 'Copy Link', es: 'Copiar el enlace', fr: 'Copier le lien' }} text="copy me" />);
    expect(screen.getByRole('button', { name: 'Copy Link' })).toBeTruthy();
  });

  it('should announce a successful copy, which otherwise only changes the icon', async () => {
    render(<CopyButton text="copy me" />);
    expect(screen.getByRole('status').textContent).toBe('');
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Copied'));
  });

  it('should copy again once focus returns to the button, so a keyboard user is not limited to one copy', async () => {
    render(<CopyButton text="copy me" />);
    const button = screen.getByRole('button');
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Copied'));
    fireEvent.focus(button);
    fireEvent.click(button);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- a vitest mock, never invoked as a method
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2);
  });

  it('should copy the given text to the clipboard when clicked', async () => {
    const { container } = render(<CopyButton text="copy me" />);
    fireEvent.click(container.querySelector('button')!);
    await waitFor(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- a vitest mock, never invoked as a method
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('copy me');
    });
  });

  it('should reset to ready when the mouse leaves after a successful copy', async () => {
    const { container } = render(<CopyButton text="copy me" />);
    const button = container.querySelector('button')!;
    fireEvent.click(button);
    await waitFor(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- a vitest mock, never invoked as a method
      expect(navigator.clipboard.writeText).toHaveBeenCalled();
    });
    fireEvent.mouseLeave(button);
    fireEvent.click(button);
    await waitFor(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- a vitest mock, never invoked as a method
      expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2);
    });
  });

  it('should log an error rather than throw when the clipboard write rejects', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }
    });
    const { container } = render(<CopyButton text="copy me" />);
    fireEvent.click(container.querySelector('button')!);
    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalled();
    });
  });

  it('should not copy again while showing success, so repeated clicks do not rewrite the clipboard', async () => {
    const { container } = render(<CopyButton text="copy me" />);
    const button = container.querySelector('button')!;
    const readyIcon = button.innerHTML;
    fireEvent.click(button);
    await waitFor(() => {
      expect(button.innerHTML).not.toBe(readyIcon);
    });
    fireEvent.click(button);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- a vitest mock, never invoked as a method
    expect(navigator.clipboard.writeText).toHaveBeenCalledOnce();
  });
});
