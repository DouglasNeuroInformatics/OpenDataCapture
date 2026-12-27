// @vitest-environment happy-dom

import { Suspense } from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { EditorFile } from '@/models/editor-file.model';

import { Viewer } from '../Viewer';

import type { ViewerProps } from '../Viewer';

const store = vi.hoisted(() => ({
  state: {
    indexFilename: 'index.ts',
    settings: { refreshInterval: 2000 },
    setTranspilerState: vi.fn(),
    transpilerState: { bundle: 'draft bundle', status: 'built' },
    viewer: { key: 0 }
  }
}));

// The server names the editor's own origin, which is what a deployment that points
// PLAYGROUND_PREVIEW_ORIGIN at the editor's host serves.
const config = vi.hoisted(() => Promise.resolve({ previewOrigin: window.location.origin }));

vi.mock('@/preview/config', () => ({ fetchPlaygroundConfig: () => config }));

const bundle = vi.hoisted(() => {
  return vi.fn(({ inputs }: { inputs: EditorFile[] }) => {
    return Promise.resolve(inputs.map(({ content, name }) => `${name}: ${content}`).join());
  });
});

vi.mock('@opendatacapture/instrument-bundler', async (importOriginal) => ({ ...(await importOriginal()), bundle }));

const draft = vi.hoisted(() => [{ content: 'draft', name: 'index.ts' }]);

vi.mock('@/hooks/useFilesRef', () => ({ useFilesRef: () => ({ current: draft }) }));

vi.mock('@/store', () => ({
  useAppStore: <TSelected,>(selector: (state: typeof store.state) => TSelected) => selector(store.state)
}));

async function renderViewer(props: ViewerProps = {}) {
  await act(async () => {
    render(
      <Suspense>
        <Viewer {...props} />
      </Suspense>
    );
    await config;
  });
}

describe('Viewer', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    store.state.settings.refreshInterval = 2000;
  });

  it('should refuse to run the preview when the server names the editor origin, rather than evaluate instruments beside the editor', async () => {
    await renderViewer();
    expect(await screen.findByRole('heading', { name: 'Preview Unavailable' })).toBeDefined();
    expect(screen.queryByTestId('preview-frame')).toBeNull();
  });

  it('should compile the files it is given rather than the draft in the editor, so a preview link runs its own code', async () => {
    const files = [{ content: 'link', name: 'index.ts' }];
    store.state.settings.refreshInterval = 10;
    await renderViewer({ files });
    await waitFor(() => expect(bundle).toHaveBeenCalledWith({ inputs: files }));
    expect(bundle).not.toHaveBeenCalledWith({ inputs: draft });
  });

  it('should put only the bundle of the editor in the store, since the next viewer of the editor starts from it', async () => {
    store.state.settings.refreshInterval = 10;
    await renderViewer({ files: [{ content: 'link', name: 'index.ts' }] });
    await waitFor(() => expect(bundle).toHaveBeenCalled());
    cleanup();
    expect(store.state.setTranspilerState).not.toHaveBeenCalled();
    await renderViewer();
    await waitFor(() => {
      expect(store.state.setTranspilerState).toHaveBeenCalledWith({ bundle: 'index.ts: draft', status: 'built' });
    });
    expect(store.state.setTranspilerState).not.toHaveBeenCalledWith({ bundle: 'index.ts: link', status: 'built' });
  });
});
