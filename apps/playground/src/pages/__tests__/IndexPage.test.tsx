// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { encodeShareURL } from '@opendatacapture/playground-url';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { ViewerProps } from '@/components/Viewer';

import IndexPage from '../IndexPage';

const location = vi.hoisted(() => ({ href: '' }));

vi.mock('esbuild-wasm', async (importOriginal) => ({
  ...(await importOriginal()),
  initialize: () => Promise.resolve()
}));

vi.mock('idb-keyval', () => ({ del: vi.fn(), get: vi.fn(), set: vi.fn() }));

vi.mock('@/instruments', () => {
  const defaultSelectedInstrument = {
    category: 'Templates',
    files: [{ content: 'draft', name: 'index.ts' }],
    id: 'default',
    kind: 'FORM',
    label: 'Unilingual Form'
  };
  return { defaultInstruments: [defaultSelectedInstrument], defaultSelectedInstrument };
});

vi.mock('@/components/Header', () => ({ Header: () => null }));

vi.mock('@/components/MainContent', () => ({ MainContent: () => null }));

vi.mock('@/components/Viewer', () => ({
  Viewer: ({ files }: ViewerProps) => <div data-testid="viewer">{files?.[0]?.content ?? 'editor'}</div>
}));

vi.mock('@/hooks/useLocationHref', () => ({ useLocationHref: () => location.href }));

const { href: previewLink } = encodeShareURL({
  files: [{ content: 'link', name: 'index.ts' }],
  fullscreen: true,
  label: 'Shared'
});

describe('IndexPage', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  afterEach(() => {
    cleanup();
  });

  it("should run a preview link's own files", async () => {
    location.href = previewLink;
    render(<IndexPage />);
    expect((await screen.findByTestId('viewer')).textContent).toBe('link');
  });

  it('should say that a preview link is broken rather than run what the editor holds', async () => {
    vi.spyOn(console, 'error').mockReturnValueOnce();
    location.href = previewLink.replace(/label=[^&]*/, 'label=Demo');
    render(<IndexPage />);
    expect(screen.queryByTestId('viewer')).toBeNull();
    expect(await screen.findByText('This share link could not be opened.')).toBeDefined();
    expect(screen.queryByTestId('viewer')).toBeNull();
  });
});
