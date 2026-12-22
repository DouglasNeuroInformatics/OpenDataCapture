import { runInNewContext } from 'node:vm';

import type { AnyUnilingualInteractiveInstrument, Language } from '@opendatacapture/runtime-core';
import type { Language as InterfaceLanguage } from '@opendatacapture/schemas/core';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v4';

import { InteractiveContent } from '../InteractiveContent';

import type { InteractiveContentProps } from '../InteractiveContent';

const addNotification = vi.hoisted(() => vi.fn());
const changeLanguage = vi.hoisted(() => vi.fn());
const updateTheme = vi.hoisted(() => vi.fn());

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useNotificationsStore: (selector: (store: { addNotification: typeof addNotification }) => unknown) => {
    return selector({ addNotification });
  },
  useTheme: () => ['light', updateTheme],
  useTranslation: () => ({
    changeLanguage,
    resolvedLanguage: 'en',
    t: (value: string | { [key: string]: string }) => (typeof value === 'string' ? value : value.en)
  })
}));

const lockLanguage = vi.fn();
const requestFullscreen = vi.fn(() => Promise.resolve());
const exitFullscreen = vi.fn(() => Promise.resolve());

/** happy-dom implements no Fullscreen API, so it is installed here with `element` as the fullscreen element. */
function installFullscreen(element: Element | null) {
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: requestFullscreen });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: element });
}

function createInstrument({
  content = {},
  supportedLanguages = ['en']
}: {
  content?: Omit<AnyUnilingualInteractiveInstrument['content'], 'render'>;
  supportedLanguages?: Language[];
} = {}): InteractiveContentProps['instrument'] {
  return {
    __runtimeVersion: 1,
    content: {
      ...content,
      render: vi.fn()
    },
    details: {
      description: 'An interactive instrument under test',
      license: 'Apache-2.0',
      title: 'Interactive Instrument'
    },
    internal: { edition: 1, name: 'STUB_INTERACTIVE' },
    kind: 'INTERACTIVE',
    language: 'en',
    measures: null,
    supportedLanguages,
    tags: ['Test'],
    validationSchema: z.any()
  };
}

function renderInteractiveContent({
  content,
  language = 'en',
  onChangeLanguage = changeLanguage,
  onSubmit = vi.fn(),
  skipLanguageSelect = false,
  supportedLanguages
}: {
  content?: Omit<AnyUnilingualInteractiveInstrument['content'], 'render'>;
  language?: InterfaceLanguage;
  onChangeLanguage?: (language: InterfaceLanguage) => void;
  onSubmit?: InteractiveContentProps['onSubmit'];
  skipLanguageSelect?: boolean;
  supportedLanguages?: Language[];
} = {}) {
  return render(
    <InteractiveContent
      bundle="bundle text"
      instrument={createInstrument({ content, supportedLanguages })}
      language={language}
      skipLanguageSelect={skipLanguageSelect}
      onChangeLanguage={onChangeLanguage}
      onLockLanguage={lockLanguage}
      onSubmit={onSubmit}
    />
  );
}

function renderWithLanguageToggle({ enableLanguageLock }: { enableLanguageLock: boolean }) {
  renderInteractiveContent({
    content: { enableLanguageLock, enableLanguageToggle: true },
    supportedLanguages: ['en', 'fr']
  });
  fireEvent.keyDown(screen.getByRole('button', { name: 'Change Language' }), { key: 'Enter' });
}

/** Dispatches a `CustomEvent` the way an instrument bundle running in the iframe would, on `document`. */
function dispatch<TDetail>(type: string, detail: TDetail) {
  document.dispatchEvent(new CustomEvent(type, { detail }));
}

describe('InteractiveContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
    Reflect.deleteProperty(document, 'exitFullscreen');
    Reflect.deleteProperty(document, 'fullscreenElement');
    vi.restoreAllMocks();
  });

  it('should render the iframe directly when there is at most one supported language', () => {
    renderInteractiveContent({ supportedLanguages: ['en'] });
    expect(document.querySelector('iframe[data-bundle="bundle text"]')).toBeTruthy();
  });

  it('should show a language selection screen first when language selection is enabled for more than one language', () => {
    renderInteractiveContent({
      content: { enableLanguageSelect: true },
      supportedLanguages: ['en', 'fr']
    });
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText('Select Language')).toBeTruthy();
  });

  it('should skip the language selection screen when the host has already settled the language', () => {
    renderInteractiveContent({
      content: { enableLanguageSelect: true },
      language: 'fr',
      skipLanguageSelect: true,
      supportedLanguages: ['en', 'fr']
    });
    expect(screen.queryByText('Select Language')).toBeNull();
    expect(screen.getByTitle('Open Data Capture - Interactive Instrument').getAttribute('lang')).toBe('fr');
  });

  it('should reveal the iframe once a language is chosen from the selection screen', () => {
    renderInteractiveContent({
      content: { enableLanguageSelect: true },
      supportedLanguages: ['en', 'fr']
    });
    fireEvent.click(screen.getAllByRole('button')[0]!);
    expect(changeLanguage).toHaveBeenCalled();
    expect(document.querySelector('iframe')).toBeTruthy();
  });

  it('should ask the host to hold the language a lock engages on as the instrument starts, so nothing outside can move it', () => {
    renderInteractiveContent({
      content: { enableLanguageLock: true },
      language: 'fr',
      supportedLanguages: ['en', 'fr']
    });
    expect(lockLanguage).toHaveBeenCalledExactlyOnceWith('fr');
  });

  it('should ask the host to hold the language picked on the selection screen, once a lock engages on it', () => {
    renderInteractiveContent({
      content: { enableLanguageLock: true, enableLanguageSelect: true },
      supportedLanguages: ['en', 'fr']
    });
    expect(lockLanguage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Français/ }));
    expect(lockLanguage).toHaveBeenCalledExactlyOnceWith('fr');
  });

  it('should not ask the host to hold the language of an instrument that leaves it unlocked', () => {
    renderInteractiveContent({ supportedLanguages: ['en', 'fr'] });
    expect(lockLanguage).not.toHaveBeenCalled();
  });

  it("should call onSubmit with the event's parsed JSON detail when the bundle dispatches 'done'", async () => {
    const onSubmit = vi.fn();
    renderInteractiveContent({ onSubmit });
    await act(async () => {
      dispatch('done', { message: 'Hello' });
      await Promise.resolve();
    });
    expect(onSubmit).toHaveBeenCalledWith({ data: { message: 'Hello' }, kind: 'INTERACTIVE' });
  });

  it('should submit a done payload holding non-finite numbers or undefined properties in its JSON form, so a finished task is not silently dropped', () => {
    const onSubmit = vi.fn();
    renderInteractiveContent({ onSubmit });
    dispatch('done', { comment: undefined, meanRt: NaN, rate: Infinity });
    expect(onSubmit.mock.lastCall).toStrictEqual([{ data: { meanRt: null, rate: null }, kind: 'INTERACTIVE' }]);
  });

  it.each([
    ['a BigInt, which JSON cannot hold', { count: 1n }],
    ['a function, which JSON would drop', { score: () => 1 }],
    ["another window's Set, which JSON would empty", { symptoms: runInNewContext("new Set(['cough'])") as unknown }]
  ])('should log and show an error when done is called with %s, rather than fail silently', (_, detail) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onSubmit = vi.fn();
    renderInteractiveContent({ onSubmit });
    errorSpy.mockClear();
    dispatch('done', detail);
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
    expect(addNotification).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'error' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should change the language when the bundle dispatches a 'changeLanguage' event for a supported language", () => {
    renderInteractiveContent();
    act(() => {
      dispatch('changeLanguage', 'fr');
    });
    expect(changeLanguage).toHaveBeenCalledWith('fr');
  });

  it("should notify an error rather than change the language when 'changeLanguage' requests an unsupported language", () => {
    renderInteractiveContent();
    act(() => {
      dispatch('changeLanguage', 'klingon');
    });
    expect(changeLanguage).not.toHaveBeenCalled();
    expect(addNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
  });

  it('should open the lock dialog instead of changing language when the language is locked', () => {
    renderInteractiveContent({ content: { enableLanguageLock: true } });
    act(() => {
      dispatch('changeLanguage', 'fr');
    });
    expect(changeLanguage).not.toHaveBeenCalled();
    expect(screen.getByText('Cannot Change Language')).toBeTruthy();
  });

  it("should update the theme when the bundle dispatches a valid 'changeTheme' event", () => {
    renderInteractiveContent();
    act(() => {
      dispatch('changeTheme', 'dark');
    });
    expect(updateTheme).toHaveBeenCalledWith('dark');
  });

  it("should log an error rather than update the theme when 'changeTheme' carries an invalid value", () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderInteractiveContent();
    act(() => {
      dispatch('changeTheme', 'sepia');
    });
    expect(updateTheme).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
  });

  it('should show an error in place of the iframe when the static assets cannot be set up, since it would stay blank', () => {
    renderInteractiveContent();
    act(() => {
      dispatch('staticAssetsError', { isRendered: false });
    });
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText('Failed to Load Instrument')).toBeTruthy();
  });

  it('should keep the iframe and notify an error when the static assets are lost while the instrument runs', () => {
    renderInteractiveContent();
    act(() => {
      dispatch('staticAssetsError', { isRendered: true });
    });
    expect(document.querySelector('iframe')).toBeTruthy();
    expect(addNotification).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'error' }));
  });

  it("should forward an 'addNotification' event's detail to the notifications store", () => {
    renderInteractiveContent();
    act(() => {
      dispatch('addNotification', { message: 'From the bundle', type: 'success' });
    });
    expect(addNotification).toHaveBeenCalledWith({ message: 'From the bundle', type: 'success' });
  });

  it('should run the iframe in the language the host holds, whatever the interface language', () => {
    renderInteractiveContent({
      language: 'fr',
      onChangeLanguage: vi.fn(),
      supportedLanguages: ['en', 'fr']
    });
    expect(screen.getByTitle('Open Data Capture - Interactive Instrument').getAttribute('lang')).toBe('fr');
  });

  it("should hand a bundle's language change to the host holding the language, leaving the interface alone", () => {
    const onChangeLanguage = vi.fn();
    renderInteractiveContent({
      onChangeLanguage,
      supportedLanguages: ['en', 'fr']
    });
    act(() => {
      dispatch('changeLanguage', 'fr');
    });
    expect(onChangeLanguage).toHaveBeenCalledWith('fr');
    expect(changeLanguage).not.toHaveBeenCalled();
  });

  it('should zoom the iframe in and out within its lower bound', () => {
    renderInteractiveContent();
    expect(screen.getByText('100%')).toBeTruthy();
    const zoomOut = screen.getByRole('button', { name: 'Zoom Out' });
    fireEvent.click(screen.getByRole('button', { name: 'Zoom In' }));
    expect(screen.getByText('125%')).toBeTruthy();
    fireEvent.click(zoomOut);
    fireEvent.click(zoomOut);
    fireEvent.click(zoomOut);
    fireEvent.click(zoomOut);
    // Clamped at 25: this fifth click in a row would otherwise take it to 0.
    fireEvent.click(zoomOut);
    expect(screen.getByText('25%')).toBeTruthy();
  });

  it('should offer a language toggle only when more than one language is supported and toggling is enabled', () => {
    renderInteractiveContent({
      content: { enableLanguageToggle: true },
      supportedLanguages: ['en', 'fr']
    });
    expect(screen.getByRole('button', { name: 'Change Language' })).toBeTruthy();
  });

  it('should close the lock dialog when its OK button is clicked', () => {
    renderInteractiveContent({ content: { enableLanguageLock: true } });
    act(() => {
      dispatch('changeLanguage', 'fr');
    });
    expect(screen.getByText('Cannot Change Language')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(screen.queryByText('Cannot Change Language')).toBeNull();
  });

  it('should change the language from the toggle menu when the language is not locked', async () => {
    renderWithLanguageToggle({ enableLanguageLock: false });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'French' }));
    expect(changeLanguage).toHaveBeenCalledWith('fr');
  });

  it('should open the lock dialog instead of changing language from the toggle menu when locked', async () => {
    renderWithLanguageToggle({ enableLanguageLock: true });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'French' }));
    expect(changeLanguage).not.toHaveBeenCalled();
    expect(await screen.findByText('Cannot Change Language')).toBeTruthy();
  });

  it('should leave fullscreen before it opens the lock dialog, which a fullscreen iframe would cover, and keep the focus in it', () => {
    renderInteractiveContent({ content: { enableLanguageLock: true } });
    installFullscreen(document.querySelector('iframe'));
    act(() => {
      dispatch('changeLanguage', 'fr');
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(exitFullscreen).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
    installFullscreen(null);
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'OK' }));
  });

  it('should leave the focus in the lock dialog when the iframe loads behind it', () => {
    renderInteractiveContent({ content: { enableLanguageLock: true } });
    act(() => {
      dispatch('changeLanguage', 'fr');
    });
    const focus = vi.spyOn(HTMLIFrameElement.prototype, 'focus');
    fireEvent.load(document.querySelector('iframe')!);
    expect(focus).not.toHaveBeenCalled();
  });

  it('should focus the OK button of the lock dialog, and the language button once it closes, since the menu item is gone', async () => {
    renderWithLanguageToggle({ enableLanguageLock: true });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'French' }));
    const okButton = await screen.findByRole('button', { name: 'OK' });
    expect(document.activeElement).toBe(okButton);
    fireEvent.click(okButton);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change Language' }));
    });
  });

  it('should enter fullscreen on mount when the instrument asks to start fullscreen', () => {
    installFullscreen(null);
    renderInteractiveContent({ content: { defaultFullscreen: true } });
    expect(requestFullscreen.mock.contexts[0]).toBe(document.querySelector('iframe'));
  });

  it('should log an error and keep rendering when entering fullscreen on mount is refused', async () => {
    const rejection = new DOMException('Fullscreen error', 'NotAllowedError');
    requestFullscreen.mockRejectedValueOnce(rejection);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    installFullscreen(null);
    renderInteractiveContent({ content: { defaultFullscreen: true } });
    await act(async () => {
      await Promise.resolve();
    });
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith(rejection);
    expect(document.querySelector('iframe')).toBeTruthy();
  });

  it('should not enter fullscreen on mount unless the instrument asks to', () => {
    installFullscreen(null);
    renderInteractiveContent();
    expect(requestFullscreen).not.toHaveBeenCalled();
  });

  it('should put the iframe in fullscreen from the fullscreen button when nothing is fullscreen', () => {
    installFullscreen(null);
    renderInteractiveContent();
    fireEvent.click(screen.getByRole('button', { name: 'Full Screen' }));
    expect(requestFullscreen.mock.contexts[0]).toBe(document.querySelector('iframe'));
  });

  it('should focus the iframe and its document once it loads, so key presses reach the instrument without a click', () => {
    renderInteractiveContent();
    const iFrame = document.querySelector('iframe')!;
    const focus = vi.spyOn(iFrame, 'focus');
    const focusWindow = vi.fn();
    Object.defineProperty(iFrame, 'contentWindow', { value: { focus: focusWindow } });
    fireEvent.load(iFrame);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(focusWindow).toHaveBeenCalled();
  });

  it('should focus the iframe and its document when it enters fullscreen, which otherwise leaves focus here', () => {
    renderInteractiveContent();
    const iFrame = document.querySelector('iframe')!;
    const focus = vi.spyOn(iFrame, 'focus');
    const focusWindow = vi.fn();
    Object.defineProperty(iFrame, 'contentWindow', { value: { focus: focusWindow } });
    installFullscreen(iFrame);
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(focusWindow).toHaveBeenCalled();
  });

  it('should focus the iframe when it leaves fullscreen, so escape does not strand focus here', () => {
    renderInteractiveContent();
    const iFrame = document.querySelector('iframe')!;
    const focus = vi.spyOn(iFrame, 'focus');
    installFullscreen(null);
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('should leave focus alone when something other than the iframe goes fullscreen', () => {
    renderInteractiveContent();
    const focus = vi.spyOn(HTMLIFrameElement.prototype, 'focus');
    installFullscreen(document.createElement('div'));
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(focus).not.toHaveBeenCalled();
  });

  it('should leave fullscreen from the fullscreen button when already fullscreen', () => {
    renderInteractiveContent();
    installFullscreen(document.querySelector('iframe'));
    fireEvent.click(screen.getByRole('button', { name: 'Full Screen' }));
    expect(exitFullscreen).toHaveBeenCalledOnce();
    expect(requestFullscreen).not.toHaveBeenCalled();
  });
});
