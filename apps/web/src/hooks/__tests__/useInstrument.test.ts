import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInstrument } from '../useInstrument';

import '@/services/i18n';

type BundleData = { bundle: string; id: string; kind: 'FORM' };

const mocks = vi.hoisted(() => {
  const bundleQuery: { data: BundleData | undefined } = { data: undefined };
  return { bundleQuery };
});

vi.mock('../useInstrumentBundle', () => ({
  useInstrumentBundle: () => mocks.bundleQuery
}));

/** Only what translating an instrument reads, so validating any of these fails. */
function createBundle(id: string, title: { en: string; fr: string }): BundleData {
  const instrument = {
    __runtimeVersion: 1,
    content: {},
    details: { description: { en: '', fr: '' }, title },
    kind: 'FORM',
    language: ['en', 'fr'],
    tags: { en: [], fr: [] }
  };
  return { bundle: `(async () => (${JSON.stringify(instrument)}))()`, id, kind: 'FORM' };
}

const HAPPINESS_BUNDLE = createBundle('happiness-1', { en: 'Happiness', fr: 'Bonheur' });
const SLEEP_BUNDLE = createBundle('sleep-1', { en: 'Sleep', fr: 'Sommeil' });

describe('useInstrument', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    mocks.bundleQuery.data = HAPPINESS_BUNDLE;
    vi.stubEnv('DEV', false);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('should provide no instrument while no bundle is loaded', () => {
    mocks.bundleQuery.data = undefined;
    const { result } = renderHook(() => useInstrument(null));
    expect(result.current).toBeNull();
  });

  it('should translate the interpreted instrument into the interface language', async () => {
    i18n.changeLanguage('fr');
    const { result } = renderHook(() => useInstrument('happiness-1'));
    await waitFor(() => expect(result.current).toMatchObject({ details: { title: 'Bonheur' }, id: 'happiness-1' }));
  });

  it('should translate the loaded instrument again when the interface language changes', async () => {
    const { result } = renderHook(() => useInstrument('happiness-1'));
    await waitFor(() => expect(result.current?.details.title).toBe('Happiness'));
    act(() => i18n.changeLanguage('fr'));
    expect(result.current?.details.title).toBe('Bonheur');
  });

  it('should refuse a malformed instrument in development, so authoring mistakes surface early', async () => {
    vi.stubEnv('DEV', true);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useInstrument('happiness-1'));
    await waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith(new Error('Failed to evaluate instrument bundle'));
    });
    expect(result.current).toBeNull();
  });

  it('should provide no instrument while another bundle is interpreted, rather than the previous one', async () => {
    const { rerender, result } = renderHook(() => useInstrument('happiness-1'));
    await waitFor(() => expect(result.current?.details.title).toBe('Happiness'));
    mocks.bundleQuery.data = SLEEP_BUNDLE;
    rerender();
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current?.details.title).toBe('Sleep'));
  });
});
