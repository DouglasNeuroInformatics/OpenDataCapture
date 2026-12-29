import type { PropsWithChildren } from 'react';

import { LANGUAGES } from '@opendatacapture/schemas/core';
import type { ActiveLanguages } from '@opendatacapture/schemas/core';
import type { BrandingConfig, SetupState } from '@opendatacapture/schemas/setup';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SETUP_STATE_QUERY_KEY } from '@/hooks/useSetupStateQuery';

import { DEFAULT_PANEL_TEXT_COLOR, DEFAULT_SECTIONS_ORDER, MAX_LOGO_BYTES } from '../constants';
import { useBrandingForm } from '../hooks';

import type { BrandingEditor } from '../hooks';

type BlockerOptions = { enableBeforeUnload: () => boolean; shouldBlockFn: () => boolean; withResolver: boolean };

const mockAxios = vi.hoisted(() => ({
  get: vi.fn(),
  isAxiosError: vi.fn(() => false),
  patch: vi.fn<(url: string, body: { branding: BrandingConfig }) => Promise<unknown>>()
}));
const addNotification = vi.hoisted(() => vi.fn());
const useBlocker = vi.hoisted(() => vi.fn((_options: BlockerOptions) => ({ status: 'idle' })));
const readLogoAsWebpDataUrl = vi.hoisted(() => vi.fn<(file: File) => Promise<string>>());

vi.mock('axios', () => ({ default: mockAxios }));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useNotificationsStore: vi.fn((selector) => selector({ addNotification })),
  useTranslation: vi.fn(() => ({
    resolvedLanguage: 'en',
    t: (value: { en: string }) => value.en
  }))
}));

vi.mock('@tanstack/react-router', () => ({ useBlocker }));

vi.mock('../image', () => ({ readLogoAsWebpDataUrl }));

const FULL_BRANDING: BrandingConfig = {
  boldDetails: true,
  boldName: false,
  boldResourceLinks: true,
  boldTagline: true,
  customLogoHeight: 120,
  customLogoSrc: 'data:image/png;base64,AAAA',
  customLogoUrl: 'https://example.com/logo.png',
  customLogoWidth: 240,
  customPrimaryColor: '#111111',
  customSecondaryColor: '#222222',
  detailsFontSize: 14,
  enableBranding: true,
  instanceDetails: { en: 'Details', es: 'Detalles', fr: 'Détails' },
  instanceName: { en: 'Name', es: 'Nombre', fr: 'Nom' },
  instanceTagline: { en: 'Tagline', es: 'Lema', fr: 'Slogan' },
  loginTheme: 'forest',
  logoAlignment: 'center',
  logoSize: 'large',
  logoSource: 'url',
  nameAlignment: 'right',
  nameFontSize: 32,
  panelTextColor: '#333333',
  panelVerticalAlignment: 'bottom',
  resourceLinks: [{ href: 'https://example.com', label: { fr: 'Lien' } }],
  resourceLinksFontSize: 12,
  rightPanelPrimaryColor: '#444444',
  rightPanelSecondaryColor: '#555555',
  rightPanelTheme: 'ocean',
  sectionsOrder: ['resources', 'details', 'tagline', 'name', 'logo'],
  showDetails: false,
  showFooterLinks: false,
  showLogo: false,
  showResourceLinks: true,
  showTagline: false,
  taglineFontSize: 18
};

const FULL_FORM_LINKS = [{ href: 'https://example.com', label: { en: '', es: '', fr: 'Lien' } }];

const VALID_LINK = { href: 'https://example.com', label: { en: 'Docs', fr: '' } };

/** An uploaded SVG is stored as it is, so two that differ in one color are as long as each other. */
const svgLogo = (color: string) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><rect fill="${color}" height="100" width="100"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
};

function createSetupState(branding: BrandingConfig | null, activeLanguages: ActiveLanguages = ['en']): SetupState {
  return {
    activeLanguages,
    branding,
    displayTimeZone: 'UTC',
    isDemo: false,
    isGatewayEnabled: false,
    isMailEnabled: false,
    isSetup: true,
    release: { buildTime: 0, type: 'production', version: '1.0.0' },
    seriesCompletionAnimation: 'confetti',
    tableColorMode: 'tags',
    uptime: 0
  };
}

function renderBrandingForm(branding: BrandingConfig | null = null, activeLanguages?: ActiveLanguages) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData([SETUP_STATE_QUERY_KEY], createSetupState(branding, activeLanguages));
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { ...renderHook(() => useBrandingForm(), { wrapper }), queryClient };
}

function submit(result: { current: BrandingEditor }) {
  const { container } = render(<form onSubmit={(event) => result.current.handleSubmit(event)} />);
  return fireEvent.submit(container.querySelector('form')!);
}

async function submitAndCapture(result: { current: BrandingEditor }) {
  submit(result);
  await waitFor(() => expect(mockAxios.patch).toHaveBeenCalled());
  return mockAxios.patch.mock.lastCall![1].branding;
}

// React Query notifies observers on a zero-delay timeout, so the hook sees new server data a macrotask later.
async function receiveServerBranding(
  queryClient: QueryClient,
  branding: BrandingConfig,
  activeLanguages?: ActiveLanguages
) {
  await act(async () => {
    queryClient.setQueryData([SETUP_STATE_QUERY_KEY], createSetupState(branding, activeLanguages));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
}

const blockerOptions = () => useBlocker.mock.lastCall![0];

describe('useBrandingForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The post-save refetch never settles, so a save never rehydrates the form from the server.
    mockAxios.get.mockReturnValue(Promise.withResolvers<never>().promise);
    mockAxios.patch.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('initial state', () => {
    it('should fall back on the defaults when nothing has been saved', () => {
      const { result } = renderBrandingForm(null);
      expect(result.current.form).toEqual({
        boldDetails: false,
        boldName: true,
        boldResourceLinks: false,
        boldTagline: false,
        customLogoHeight: '',
        customLogoSrc: '',
        customLogoUrl: '',
        customLogoWidth: '',
        customPrimaryColor: '#0ea5e9',
        customSecondaryColor: '#0c4a6e',
        detailsFontSize: null,
        enableBranding: false,
        instanceDetails: { en: '', es: '', fr: '' },
        instanceName: { en: '', es: '', fr: '' },
        instanceTagline: { en: '', es: '', fr: '' },
        loginTheme: 'slate',
        logoAlignment: 'left',
        logoSize: 'small',
        logoSource: 'upload',
        nameAlignment: 'left',
        nameFontSize: null,
        panelTextColor: DEFAULT_PANEL_TEXT_COLOR,
        panelVerticalAlignment: 'top',
        resourceLinks: [],
        resourceLinksFontSize: null,
        rightPanelOption: 'none',
        rightPanelPrimaryColor: '#475569',
        rightPanelSecondaryColor: '#0f172a',
        sectionsOrder: DEFAULT_SECTIONS_ORDER,
        showDetails: true,
        showFooterLinks: true,
        showLogo: true,
        showResourceLinks: false,
        showTagline: true,
        taglineFontSize: null
      });
    });

    it('should load every saved value into the form', () => {
      const { result } = renderBrandingForm(FULL_BRANDING);
      expect(result.current.form).toEqual({
        boldDetails: true,
        boldName: false,
        boldResourceLinks: true,
        boldTagline: true,
        customLogoHeight: '120',
        customLogoSrc: 'data:image/png;base64,AAAA',
        customLogoUrl: 'https://example.com/logo.png',
        customLogoWidth: '240',
        customPrimaryColor: '#111111',
        customSecondaryColor: '#222222',
        detailsFontSize: 14,
        enableBranding: true,
        instanceDetails: { en: 'Details', es: 'Detalles', fr: 'Détails' },
        instanceName: { en: 'Name', es: 'Nombre', fr: 'Nom' },
        instanceTagline: { en: 'Tagline', es: 'Lema', fr: 'Slogan' },
        loginTheme: 'forest',
        logoAlignment: 'center',
        logoSize: 'large',
        logoSource: 'url',
        nameAlignment: 'right',
        nameFontSize: 32,
        panelTextColor: '#333333',
        panelVerticalAlignment: 'bottom',
        resourceLinks: FULL_FORM_LINKS,
        resourceLinksFontSize: 12,
        rightPanelOption: 'ocean',
        rightPanelPrimaryColor: '#444444',
        rightPanelSecondaryColor: '#555555',
        sectionsOrder: ['resources', 'details', 'tagline', 'name', 'logo'],
        showDetails: false,
        showFooterLinks: false,
        showLogo: false,
        showResourceLinks: true,
        showTagline: false,
        taglineFontSize: 18
      });
    });

    it('should turn a missing resource link label into an empty string, so the inputs stay controlled', () => {
      const { result } = renderBrandingForm({
        resourceLinks: [{ href: 'https://example.com', label: { fr: 'Lien' } }]
      });
      expect(result.current.form.resourceLinks).toEqual(FULL_FORM_LINKS);
    });

    it('should move a legacy http logo saved in the upload slot into the url slot', () => {
      const { result } = renderBrandingForm({ customLogoSrc: 'https://example.com/logo.png' });
      expect(result.current.form).toMatchObject({
        customLogoSrc: '',
        customLogoUrl: 'https://example.com/logo.png',
        logoSource: 'url'
      });
    });

    it('should keep an uploaded data URI in the upload slot', () => {
      const { result } = renderBrandingForm({ customLogoSrc: 'data:image/png;base64,AAAA' });
      expect(result.current.form).toMatchObject({
        customLogoSrc: 'data:image/png;base64,AAAA',
        customLogoUrl: '',
        logoSource: 'upload'
      });
    });

    it('should leave an http logo in the upload slot alone once a url is saved, since it is no longer legacy', () => {
      const { result } = renderBrandingForm({
        customLogoSrc: 'https://example.com/old.png',
        customLogoUrl: 'https://example.com/new.png'
      });
      expect(result.current.form).toMatchObject({
        customLogoSrc: 'https://example.com/old.png',
        customLogoUrl: 'https://example.com/new.png',
        logoSource: 'upload'
      });
    });

    it('should fall back on the default right panel for a theme the picker does not offer', () => {
      const { result } = renderBrandingForm({ rightPanelTheme: 'sunset' });
      expect(result.current.form.rightPanelOption).toBe('none');
    });

    it('should ignore an incomplete saved section order, so no section goes missing from the panel', () => {
      const { result } = renderBrandingForm({ sectionsOrder: ['name', 'logo'] });
      expect(result.current.form.sectionsOrder).toEqual(DEFAULT_SECTIONS_ORDER);
    });
  });

  describe('textLanguages', () => {
    it('should be the languages the instance offers when no text is saved in another', () => {
      const { result } = renderBrandingForm({ instanceName: { en: 'Clinic', fr: ' ' } });
      expect(result.current.textLanguages).toEqual(['en']);
    });

    it.each<[string, BrandingConfig]>([
      ['details', { instanceDetails: { fr: 'Détails' } }],
      ['name', { instanceName: { fr: 'Nom' } }],
      ['tagline', { instanceTagline: { fr: 'Slogan' } }],
      ['resource link', { resourceLinks: [{ href: 'https://example.com', label: { fr: 'Lien' } }] }]
    ])(
      'should include a language no longer offered that has a saved %s, since the login page falls back on it',
      (_, branding) => {
        const { result } = renderBrandingForm(branding);
        expect(result.current.textLanguages).toEqual(['en', 'fr']);
      }
    );

    it('should keep that language while its text is being cleared, so the input does not vanish under the admin', () => {
      const { result } = renderBrandingForm({ instanceName: { fr: 'Nom' } });
      act(() => result.current.updateText('instanceName', 'fr', ''));
      expect(result.current.textLanguages).toEqual(['en', 'fr']);
    });
  });

  describe('textLanguages after a refresh', () => {
    it('should keep a language whose cleared text is retyped while the save is in flight, so it can still be edited', async () => {
      const { promise, resolve } = Promise.withResolvers<object>();
      mockAxios.patch.mockReturnValue(promise);
      const { queryClient, result } = renderBrandingForm({ instanceName: { es: 'Nombre' } });
      act(() => result.current.updateText('instanceName', 'es', ''));
      submit(result);
      await waitFor(() => expect(result.current.isSubmitDisabled).toBe(true));
      act(() => result.current.updateText('instanceName', 'es', 'Clínica'));
      act(() => resolve({}));
      await waitFor(() => expect(result.current.isSubmitDisabled).toBe(false));
      await receiveServerBranding(queryClient, { instanceName: null });
      expect(result.current.form.instanceName.es).toBe('Clínica');
      expect(result.current.textLanguages).toEqual(['en', 'es']);
    });

    it('should keep a language switched off elsewhere while there are unsaved edits, so none is left without an input', async () => {
      const { queryClient, result } = renderBrandingForm({ loginTheme: 'rose' }, ['en', 'es']);
      act(() => result.current.updateText('instanceName', 'es', 'Clínica'));
      await receiveServerBranding(queryClient, { loginTheme: 'rose' }, ['en']);
      expect(result.current.textLanguages).toEqual(['en', 'es']);
    });

    it('should follow the languages offered when nothing is unsaved, even if the branding is unchanged', async () => {
      const { queryClient, result } = renderBrandingForm({ loginTheme: 'rose' }, ['en', 'es']);
      await receiveServerBranding(queryClient, { loginTheme: 'rose' }, ['en', 'fr']);
      expect(result.current.textLanguages).toEqual(['en', 'fr']);
    });

    it('should add a language switched on elsewhere while there are unsaved edits', async () => {
      const { queryClient, result } = renderBrandingForm({ loginTheme: 'rose' });
      act(() => result.current.updateText('instanceName', 'en', 'Clinic'));
      await receiveServerBranding(queryClient, { loginTheme: 'rose' }, ['en', 'fr']);
      expect(result.current.textLanguages).toEqual(['en', 'fr']);
    });

    it('should drop a language no longer offered once its text is cleared and saved', async () => {
      const { queryClient, result } = renderBrandingForm({ instanceName: { es: 'Nombre' } });
      await receiveServerBranding(queryClient, { instanceName: null });
      expect(result.current.textLanguages).toEqual(['en']);
    });
  });

  describe('editing', () => {
    it('should set a single field with update', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.update('loginTheme', 'rose'));
      expect(result.current.form.loginTheme).toBe('rose');
    });

    it('should change only the given language with updateText', () => {
      const { result } = renderBrandingForm({ instanceName: { en: 'Name', fr: 'Nom' } });
      act(() => result.current.updateText('instanceName', 'fr', 'Instance'));
      expect(result.current.form.instanceName).toEqual({ en: 'Name', es: '', fr: 'Instance' });
    });

    it('should append a blank resource link', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.addResourceLink());
      expect(result.current.form.resourceLinks).toEqual([{ href: '', label: { en: '', es: '', fr: '' } }]);
    });

    it('should change the href of only the given resource link', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.addResourceLink());
      act(() => result.current.addResourceLink());
      act(() => result.current.updateResourceLinkHref(1, 'https://example.org'));
      expect(result.current.form.resourceLinks.map((link) => link.href)).toEqual(['', 'https://example.org']);
    });

    it('should change one language of only the given resource link label', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.addResourceLink());
      act(() => result.current.addResourceLink());
      act(() => result.current.updateResourceLinkLabel(0, 'en', 'Docs'));
      expect(result.current.form.resourceLinks.map((link) => link.label)).toEqual([
        { en: 'Docs', es: '', fr: '' },
        { en: '', es: '', fr: '' }
      ]);
    });

    it('should remove the resource link at the given index', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.addResourceLink());
      act(() => result.current.updateResourceLinkHref(0, 'https://a.com'));
      act(() => result.current.addResourceLink());
      act(() => result.current.removeResourceLink(1));
      expect(result.current.form.resourceLinks.map((link) => link.href)).toEqual(['https://a.com']);
    });

    it('should move a section to the given position', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.moveSection(0, 2));
      expect(result.current.form.sectionsOrder).toEqual(['name', 'tagline', 'logo', 'details', 'resources']);
    });
  });

  describe('handleLogoFile', () => {
    const pngFile = (size = 4) => new File([new Uint8Array(size)], 'logo.png', { type: 'image/png' });

    it('should do nothing when the picker is dismissed without a file', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.handleLogoFile(undefined));
      expect(readLogoAsWebpDataUrl).not.toHaveBeenCalled();
      expect(addNotification).not.toHaveBeenCalled();
    });

    it('should reject a file that is not a supported image, since the accept hint can be overridden', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.handleLogoFile(new File(['x'], 'logo.gif', { type: 'image/gif' })));
      expect(addNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Unsupported File Type' }));
      expect(readLogoAsWebpDataUrl).not.toHaveBeenCalled();
    });

    it('should reject an image larger than the limit before reading it', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.handleLogoFile(pngFile(MAX_LOGO_BYTES + 1)));
      expect(addNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'File Too Large' }));
      expect(readLogoAsWebpDataUrl).not.toHaveBeenCalled();
    });

    it.each(['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'])(
      'should accept a %s logo for encoding',
      (type) => {
        readLogoAsWebpDataUrl.mockReturnValue(Promise.withResolvers<never>().promise);
        const { result } = renderBrandingForm();
        const file = new File(['x'], 'logo', { type });
        act(() => result.current.handleLogoFile(file));
        expect(readLogoAsWebpDataUrl).toHaveBeenCalledWith(file);
      }
    );

    it('should store the encoded image as the uploaded logo', async () => {
      readLogoAsWebpDataUrl.mockResolvedValue('data:image/webp;base64,BBBB');
      const { result } = renderBrandingForm();
      act(() => result.current.handleLogoFile(pngFile()));
      await waitFor(() => expect(result.current.form.customLogoSrc).toBe('data:image/webp;base64,BBBB'));
    });

    it('should report a file that cannot be decoded as an image', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      readLogoAsWebpDataUrl.mockRejectedValue(new Error('decode failed'));
      const { result } = renderBrandingForm();
      act(() => result.current.handleLogoFile(pngFile()));
      await waitFor(() => {
        expect(addNotification).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Invalid Image', type: 'error' })
        );
      });
      expect(consoleError).toHaveBeenCalledWith(new Error('decode failed'));
    });
  });

  describe('custom logo size', () => {
    it('should ignore unparseable dimensions while a preset size is selected', () => {
      const { result } = renderBrandingForm({ logoSize: 'large' });
      act(() => result.current.update('customLogoWidth', 'abc'));
      expect(result.current.isCustomSizeInvalid).toBe(false);
    });

    it('should require at least one dimension for a custom size', () => {
      const { result } = renderBrandingForm({ logoSize: 'custom' });
      expect(result.current.isCustomSizeInvalid).toBe(true);
    });

    it('should accept a custom size with only a width', () => {
      const { result } = renderBrandingForm({ customLogoWidth: 200, logoSize: 'custom' });
      expect(result.current.isCustomSizeInvalid).toBe(false);
      expect(result.current.previewBranding.customLogoWidth).toBe(200);
      expect(result.current.previewBranding.customLogoHeight).toBeNull();
    });

    it.each([
      ['a non-numeric width', 'abc', '100'],
      ['a zero height', '100', '0'],
      ['a width over 5000 px', '6000', '100']
    ])('should flag %s as invalid', (_, width, height) => {
      const { result } = renderBrandingForm({ logoSize: 'custom' });
      act(() => result.current.update('customLogoWidth', width));
      act(() => result.current.update('customLogoHeight', height));
      expect(result.current.isCustomSizeInvalid).toBe(true);
    });

    it('should treat a whitespace-only dimension as blank rather than invalid', () => {
      const { result } = renderBrandingForm({ customLogoHeight: 100, logoSize: 'custom' });
      act(() => result.current.update('customLogoWidth', '  '));
      expect(result.current.isCustomSizeInvalid).toBe(false);
    });

    it('should not block saving on the custom logo size while the login image is hidden, since nothing on screen explains it', () => {
      const { result } = renderBrandingForm({ logoSize: 'custom' });
      act(() => result.current.update('showLogo', false));
      expect(result.current.isCustomSizeInvalid).toBe(false);
      expect(result.current.isSubmitDisabled).toBe(false);
    });
  });

  describe('logo URL validation', () => {
    it.each([
      ['has no scheme', 'www.example.org/logo.png'],
      ['is not http(s)', 'ftp://example.org/logo.png'],
      ['has a port that does not exist', 'https://example.org:99999/logo.png']
    ])('should disable saving while the image URL %s, so the API never rejects the save', (_, url) => {
      const { result } = renderBrandingForm();
      act(() => result.current.update('customLogoUrl', url));
      expect(result.current.isLogoUrlInvalid).toBe(true);
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it.each([
      ['a blank URL', '  '],
      ['surrounding whitespace, since it is trimmed on save', ' https://example.org/logo.png '],
      ['a host without a domain, which an intranet may use', 'http://localhost:8080/logo.png']
    ])('should accept %s', (_, url) => {
      const { result } = renderBrandingForm();
      act(() => result.current.update('customLogoUrl', url));
      expect(result.current.isLogoUrlInvalid).toBe(false);
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it.each<[string, Parameters<BrandingEditor['update']>]>([
      ['the uploaded image is the one in use', ['logoSource', 'upload']],
      ['the login image is hidden', ['showLogo', false]]
    ])('should still check the image URL while %s, since it is saved either way', (_, change) => {
      const { result } = renderBrandingForm({ logoSource: 'url' });
      act(() => result.current.update('customLogoUrl', 'www.example.org/logo.png'));
      act(() => result.current.update(...change));
      expect(result.current.isSubmitDisabled).toBe(true);
    });
  });

  describe('color validation', () => {
    it('should ignore the custom colors while a preset left theme is selected', () => {
      const { result } = renderBrandingForm({ customPrimaryColor: null, loginTheme: 'forest' });
      act(() => result.current.update('customPrimaryColor', 'bad'));
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it.each([
      ['primary', 'customPrimaryColor'],
      ['secondary', 'customSecondaryColor']
    ] as const)('should flag an invalid custom %s left color', (_, key) => {
      const { result } = renderBrandingForm({ loginTheme: 'custom' });
      act(() => result.current.update(key, 'bad'));
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it('should accept valid custom left colors', () => {
      const { result } = renderBrandingForm({ loginTheme: 'custom' });
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it('should ignore the custom right colors while a preset right theme is selected', () => {
      const { result } = renderBrandingForm({ rightPanelTheme: 'ocean' });
      act(() => result.current.update('rightPanelPrimaryColor', 'bad'));
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it.each([
      ['primary', 'rightPanelPrimaryColor'],
      ['secondary', 'rightPanelSecondaryColor']
    ] as const)('should flag an invalid custom %s right color', (_, key) => {
      const { result } = renderBrandingForm({ rightPanelTheme: 'custom' });
      act(() => result.current.update(key, 'bad'));
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it('should accept valid custom right colors', () => {
      const { result } = renderBrandingForm({ rightPanelTheme: 'custom' });
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it('should flag an invalid panel text color, since that field is always shown', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.update('panelTextColor', ''));
      expect(result.current.isSubmitDisabled).toBe(true);
    });
  });

  describe('resource link validation', () => {
    it('should ignore invalid links while the section is hidden', () => {
      const { result } = renderBrandingForm({ showResourceLinks: false });
      act(() => result.current.addResourceLink());
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it.each([
      ['a link with no label', { href: 'https://example.com', label: { en: ' ', fr: '' } }],
      ['a link with a blank href', { href: '  ', label: { en: 'Docs', fr: '' } }],
      ['a link whose href is not an http url', { href: 'javascript:alert(1)', label: { en: 'Docs', fr: '' } }]
    ])('should flag %s while the section is shown', (_, link) => {
      const { result } = renderBrandingForm({ resourceLinks: [VALID_LINK], showResourceLinks: true });
      act(() => result.current.addResourceLink());
      act(() => result.current.updateResourceLinkHref(1, link.href));
      act(() => result.current.updateResourceLinkLabel(1, 'en', link.label.en));
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it.each(LANGUAGES)('should accept a link labelled only in %s', (language) => {
      const { result } = renderBrandingForm({
        resourceLinks: [{ href: 'https://example.com', label: { [language]: 'Docs' } }],
        showResourceLinks: true
      });
      expect(result.current.isSubmitDisabled).toBe(false);
    });
  });

  describe('isSubmitDisabled', () => {
    it('should enable Save for a valid form', () => {
      const { result } = renderBrandingForm();
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it.each<[string, Parameters<BrandingEditor['update']>]>([
      ['the custom left colors are invalid', ['customPrimaryColor', 'bad']],
      ['the custom right colors are invalid', ['rightPanelPrimaryColor', 'bad']],
      ['the panel text color is invalid', ['panelTextColor', 'bad']],
      ['the custom size is invalid', ['customLogoWidth', 'abc']],
      ['a resource link is invalid', ['resourceLinks', [{ href: '', label: { en: '', es: '', fr: '' } }]]]
    ])('should disable Save when %s', (_, [key, value]) => {
      const { result } = renderBrandingForm({
        customLogoWidth: 100,
        loginTheme: 'custom',
        logoSize: 'custom',
        rightPanelTheme: 'custom',
        showResourceLinks: true
      });
      act(() => result.current.update(key, value));
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it('should disable Save while a save is in flight, so it cannot be sent twice', async () => {
      mockAxios.patch.mockReturnValue(Promise.withResolvers<never>().promise);
      const { result } = renderBrandingForm();
      submit(result);
      await waitFor(() => expect(result.current.isSubmitDisabled).toBe(true));
    });
  });

  describe('previewBranding', () => {
    it('should preview every form value in the saved shape', () => {
      const { result } = renderBrandingForm(FULL_BRANDING);
      expect(result.current.previewBranding).toEqual({
        ...FULL_BRANDING,
        resourceLinks: FULL_FORM_LINKS,
        rightPanelPrimaryColor: null,
        rightPanelSecondaryColor: null
      });
    });

    it('should preview an empty logo slot as null, so the panel shows no broken image', () => {
      const { result } = renderBrandingForm();
      expect(result.current.previewBranding).toMatchObject({ customLogoSrc: null, customLogoUrl: null });
    });

    it('should preview the logo slots and parsed dimensions as typed', () => {
      const { result } = renderBrandingForm(FULL_BRANDING);
      expect(result.current.previewBranding).toMatchObject({
        customLogoHeight: 120,
        customLogoSrc: 'data:image/png;base64,AAAA',
        customLogoUrl: 'https://example.com/logo.png',
        customLogoWidth: 240
      });
    });

    it('should preview an invalid panel text color as the default', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.update('panelTextColor', 'bad'));
      expect(result.current.previewBranding.panelTextColor).toBeNull();
    });

    it('should preview the default right panel as having no theme', () => {
      const { result } = renderBrandingForm();
      expect(result.current.previewBranding).toMatchObject({
        rightPanelPrimaryColor: null,
        rightPanelSecondaryColor: null,
        rightPanelTheme: null
      });
    });

    it('should preview custom right panel colors only for the custom theme', () => {
      const { result } = renderBrandingForm({ ...FULL_BRANDING, rightPanelTheme: 'custom' });
      expect(result.current.previewBranding).toMatchObject({
        rightPanelPrimaryColor: '#444444',
        rightPanelSecondaryColor: '#555555',
        rightPanelTheme: 'custom'
      });
    });

    it('should preview a preset right panel theme without custom colors', () => {
      const { result } = renderBrandingForm(FULL_BRANDING);
      expect(result.current.previewBranding).toMatchObject({
        rightPanelPrimaryColor: null,
        rightPanelSecondaryColor: null,
        rightPanelTheme: 'ocean'
      });
    });
  });

  describe('handleSubmit', () => {
    it('should prevent the native form submission, so the page does not reload', () => {
      const { result } = renderBrandingForm();
      expect(submit(result)).toBe(false);
    });

    it.each<[string, BrandingConfig]>([
      ['the custom left colors are invalid', { customPrimaryColor: 'bad', loginTheme: 'custom' }],
      ['the custom right colors are invalid', { rightPanelPrimaryColor: 'bad', rightPanelTheme: 'custom' }],
      ['the panel text color is invalid', { panelTextColor: 'bad' }],
      ['the custom size is invalid', { logoSize: 'custom' }],
      ['the image URL is invalid', { customLogoUrl: 'www.example.org/logo.png' }],
      ['a resource link is invalid', { resourceLinks: [{ href: 'bad', label: {} }], showResourceLinks: true }]
    ])('should not save when %s, even if Enter bypassed the disabled button', async (_, branding) => {
      const { result } = renderBrandingForm(branding);
      submit(result);
      await act(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      });
      expect(mockAxios.patch).not.toHaveBeenCalled();
    });

    it('should save every field of a fully customized form as it was loaded', async () => {
      const customized: BrandingConfig = {
        ...FULL_BRANDING,
        loginTheme: 'custom',
        logoSize: 'custom',
        rightPanelTheme: 'custom'
      };
      const { result } = renderBrandingForm(customized);
      expect(await submitAndCapture(result)).toEqual(customized);
    });

    // `LoginBrandingPanel`'s `tc` drops every theme class once `panelTextColor` is set, so storing
    // the seed the picker is prefilled with would pin a panel nobody styled to one literal colour.
    it('should save a text color left at the default as no override, so the panel keeps its theme classes', async () => {
      const { result } = renderBrandingForm();
      expect((await submitAndCapture(result)).panelTextColor).toBeNull();
    });

    it('should save a text color the admin chose, so an override still reaches the panel', async () => {
      const { result } = renderBrandingForm();
      act(() => result.current.update('panelTextColor', '#abcdef'));
      expect((await submitAndCapture(result)).panelTextColor).toBe('#abcdef');
    });

    it('should send the branding to the setup endpoint', async () => {
      const { result } = renderBrandingForm();
      submit(result);
      await waitFor(() => expect(mockAxios.patch).toHaveBeenCalledWith('/v1/setup', { branding: expect.any(Object) }));
    });

    it('should trim text and leave out blank languages, so the panel falls back on another language or its defaults', async () => {
      const { result } = renderBrandingForm({
        instanceDetails: { en: ' ', fr: ' Détails ' },
        instanceName: { en: ' Name ', fr: '' },
        instanceTagline: { en: '', fr: '' }
      });
      const { instanceDetails, instanceName, instanceTagline } = await submitAndCapture(result);
      expect({ instanceDetails, instanceName, instanceTagline }).toStrictEqual({
        instanceDetails: { fr: 'Détails' },
        instanceName: { en: 'Name' },
        instanceTagline: null
      });
    });

    it('should keep text in a language the instance does not offer, so an edit to another field does not erase it', async () => {
      const { result } = renderBrandingForm({ instanceName: { en: 'Clinic', es: 'Clínica', fr: 'Clinique' } });
      act(() => result.current.updateText('instanceTagline', 'en', 'Research data'));
      expect((await submitAndCapture(result)).instanceName).toEqual({ en: 'Clinic', es: 'Clínica', fr: 'Clinique' });
    });

    it('should save the logo slots trimmed, and an empty slot as null', async () => {
      const { result } = renderBrandingForm({ customLogoUrl: 'https://example.com/logo.png' });
      act(() => result.current.update('customLogoUrl', ' https://example.com/logo.png '));
      expect(await submitAndCapture(result)).toMatchObject({
        customLogoSrc: null,
        customLogoUrl: 'https://example.com/logo.png'
      });
    });

    it('should save the custom dimensions and colors when the custom options are selected', async () => {
      const { result } = renderBrandingForm({ ...FULL_BRANDING, loginTheme: 'custom', logoSize: 'custom' });
      expect(await submitAndCapture(result)).toMatchObject({
        customLogoHeight: 120,
        customLogoWidth: 240,
        customPrimaryColor: '#111111',
        customSecondaryColor: '#222222'
      });
    });

    it('should drop the custom dimensions and colors when preset options are selected', async () => {
      const { result } = renderBrandingForm(FULL_BRANDING);
      expect(await submitAndCapture(result)).toMatchObject({
        customLogoHeight: null,
        customLogoWidth: null,
        customPrimaryColor: null,
        customSecondaryColor: null
      });
    });

    it('should save the right panel theme with its custom colors only for the custom theme', async () => {
      const { result } = renderBrandingForm({ ...FULL_BRANDING, rightPanelTheme: 'custom' });
      expect(await submitAndCapture(result)).toMatchObject({
        rightPanelPrimaryColor: '#444444',
        rightPanelSecondaryColor: '#555555',
        rightPanelTheme: 'custom'
      });
    });

    it('should save a preset right panel theme without custom colors', async () => {
      const { result } = renderBrandingForm(FULL_BRANDING);
      expect(await submitAndCapture(result)).toMatchObject({
        rightPanelPrimaryColor: null,
        rightPanelSecondaryColor: null,
        rightPanelTheme: 'ocean'
      });
    });

    it('should save the default right panel as no theme', async () => {
      const { result } = renderBrandingForm();
      expect((await submitAndCapture(result)).rightPanelTheme).toBeNull();
    });

    it('should save shown resource links with trimmed hrefs and without blank labels', async () => {
      const { result } = renderBrandingForm({
        resourceLinks: [
          { href: ' https://a.com ', label: { en: 'A', fr: ' ' } },
          { href: 'https://b.com', label: { fr: 'B' } },
          { href: 'https://c.com', label: { es: 'C' } }
        ],
        showResourceLinks: true
      });
      expect(await submitAndCapture(result)).toMatchObject({
        resourceLinks: [
          { href: 'https://a.com', label: { en: 'A' } },
          { href: 'https://b.com', label: { fr: 'B' } },
          { href: 'https://c.com', label: { es: 'C' } }
        ],
        showResourceLinks: true
      });
    });

    it('should save no resource links while the section is hidden, however the rows are filled', async () => {
      const { result } = renderBrandingForm({ resourceLinks: [VALID_LINK], showResourceLinks: false });
      act(() => result.current.addResourceLink());
      act(() => result.current.updateResourceLinkHref(1, 'https://c.com'));
      expect(await submitAndCapture(result)).toMatchObject({ resourceLinks: [], showResourceLinks: false });
    });

    it('should save the resource links section as hidden when it has no links to show', async () => {
      const { result } = renderBrandingForm({ showResourceLinks: true });
      expect((await submitAndCapture(result)).showResourceLinks).toBe(false);
    });
  });

  describe('unsaved changes', () => {
    it('should configure the blocker to resolve through the custom dialog', () => {
      renderBrandingForm();
      expect(blockerOptions().withResolver).toBe(true);
    });

    it('should not block navigation before anything is edited', () => {
      renderBrandingForm();
      expect(blockerOptions().shouldBlockFn()).toBe(false);
      expect(blockerOptions().enableBeforeUnload()).toBe(false);
    });

    it('should block navigation and unload once the form is edited', () => {
      const { result } = renderBrandingForm();
      act(() => result.current.update('enableBranding', true));
      expect(blockerOptions().shouldBlockFn()).toBe(true);
      expect(blockerOptions().enableBeforeUnload()).toBe(true);
    });

    it('should stop blocking navigation once the edits are saved', async () => {
      const { result } = renderBrandingForm();
      act(() => result.current.update('enableBranding', true));
      submit(result);
      await waitFor(() => expect(blockerOptions().shouldBlockFn()).toBe(false));
    });

    it('should keep blocking navigation for an edit made while the save was in flight', async () => {
      let resolvePatch!: () => void;
      mockAxios.patch.mockReturnValue(
        new Promise<void>((resolve) => {
          resolvePatch = resolve;
        })
      );
      const { result } = renderBrandingForm();
      act(() => result.current.update('enableBranding', true));
      submit(result);
      act(() => result.current.update('showLogo', false));
      act(() => resolvePatch());
      await waitFor(() => expect(result.current.isSubmitDisabled).toBe(false));
      expect(blockerOptions().shouldBlockFn()).toBe(true);
    });

    it('should keep the edits, still unsaved, when the save fails, so the user can try again', async () => {
      const { promise, reject } = Promise.withResolvers<never>();
      mockAxios.patch.mockReturnValue(promise);
      const { result } = renderBrandingForm();
      act(() => result.current.update('enableBranding', true));
      submit(result);
      await waitFor(() => expect(result.current.isSubmitDisabled).toBe(true));
      act(() => reject(new Error('Request failed with status code 500')));
      await waitFor(() => expect(result.current.isSubmitDisabled).toBe(false));
      expect(result.current.form.enableBranding).toBe(true);
      expect(blockerOptions().shouldBlockFn()).toBe(true);
    });

    it('should block navigation once the logo is replaced by one of the same length that differs only in a color', () => {
      const { result } = renderBrandingForm({ customLogoSrc: svgLogo('#ff0000') });
      act(() => result.current.update('customLogoSrc', svgLogo('#0000ff')));
      expect(blockerOptions().shouldBlockFn()).toBe(true);
    });

    it('should keep such a logo when the server data changes, so a refetch never discards it', async () => {
      const { queryClient, result } = renderBrandingForm({ customLogoSrc: svgLogo('#ff0000') });
      act(() => result.current.update('customLogoSrc', svgLogo('#0000ff')));
      await receiveServerBranding(queryClient, { customLogoSrc: svgLogo('#ff0000'), loginTheme: 'violet' });
      expect(result.current.form.customLogoSrc).toBe(svgLogo('#0000ff'));
    });

    it('should reload the form from the server when it changes and nothing is edited', async () => {
      const { queryClient, result } = renderBrandingForm();
      await receiveServerBranding(queryClient, { loginTheme: 'violet' });
      expect(result.current.form.loginTheme).toBe('violet');
      expect(blockerOptions().shouldBlockFn()).toBe(false);
    });

    it('should keep local edits when the server data changes, so a refetch never discards them', async () => {
      const { queryClient, result } = renderBrandingForm();
      act(() => result.current.update('enableBranding', true));
      await receiveServerBranding(queryClient, { loginTheme: 'violet' });
      expect(result.current.form).toMatchObject({ enableBranding: true, loginTheme: 'slate' });
    });
  });
});
