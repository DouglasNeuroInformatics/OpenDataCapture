// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, render } from '@testing-library/react';
import type { PanelProps } from 'react-resizable-panels';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { MainContent } from '../MainContent';

const Panel = vi.hoisted(() => vi.fn((_props: PanelProps) => null));

vi.mock('@douglasneuroinformatics/libui/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@douglasneuroinformatics/libui/hooks')>()),
  useMediaQuery: () => true
}));

vi.mock('idb-keyval', () => ({ del: vi.fn(), get: vi.fn(), set: vi.fn() }));

// The language workers do not run here, so the type error they would report is fixed.
vi.mock('monaco-editor', () => ({
  editor: {
    createModel: () => ({ getVersionId: () => 1 }),
    getModel: () => null,
    getModelMarkers: ({ resource }: { resource: string }) => [
      { message: `Type error in ${resource}`, owner: 'typescript', severity: 8, startLineNumber: 1 }
    ],
    onDidChangeMarkers: () => ({ dispose: () => undefined }),
    onDidCreateModel: () => ({ dispose: () => undefined })
  },
  MarkerSeverity: { Error: 8 },
  typescript: { typescriptDefaults: { addExtraLib: () => ({ dispose: () => undefined }) } },
  Uri: { parse: (path: string) => path }
}));

vi.mock('@/components/Editor', () => ({ Editor: () => null }));

vi.mock('@/components/Viewer', () => ({ Viewer: () => null }));

vi.mock('@/components/Resizable', () => ({
  Resizable: { Handle: () => null, Panel, PanelGroup: ({ children }: PanelProps) => children }
}));

vi.mock('@/hooks/useRuntime', () => ({ useRuntime: () => ({ libs: {} }) }));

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

describe('MainContent', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  afterEach(cleanup);

  it('should size the desktop panes as percentages, since react-resizable-panels reads a bare number as pixels', () => {
    render(<MainContent />);
    expect(Panel.mock.calls.map(([props]) => props)).toMatchObject([
      { defaultSize: '66%', id: 'editor-pane', minSize: '25%' },
      { defaultSize: '34%', id: 'preview-pane', minSize: '25%' }
    ]);
  });

  it('should report type errors while no editor is mounted, so closing every tab does not let the instrument be uploaded', () => {
    render(<MainContent />);
    expect(useAppStore.getState().editorErrors).toEqual([
      { filename: 'index.ts', line: 1, message: 'Type error in default/index.ts' }
    ]);
  });
});
