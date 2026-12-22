// @vitest-environment happy-dom

import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MonacoType } from '@/components/Editor/types';
import type { InstrumentRepository } from '@/models/instrument-repository.model';
import { useAppStore } from '@/store';

import { useEditorModelSync } from '../useEditorModelSync';

vi.mock('idb-keyval', () => ({ del: vi.fn(), get: vi.fn(), set: vi.fn() }));

vi.mock('@/instruments', () => {
  const defaultSelectedInstrument: InstrumentRepository = {
    category: 'Templates',
    files: [
      { content: 'export default {};', name: 'index.ts' },
      { content: 'body {}', name: 'styles.css' }
    ],
    id: 'default',
    kind: 'FORM',
    label: 'Unilingual Form'
  };
  const other: InstrumentRepository = {
    category: 'Templates',
    files: [{ content: 'export default {};', name: 'index.ts' }],
    id: 'other',
    kind: 'FORM',
    label: 'Bilingual Form'
  };
  return { defaultInstruments: [defaultSelectedInstrument, other], defaultSelectedInstrument };
});

const createFakeMonaco = () => {
  const createFakeModel = (value: string, language: string, uri: string) => {
    let version = 1;
    return {
      dispose: () => models.delete(uri),
      getValue: () => value,
      getVersionId: () => version,
      language,
      setValue: vi.fn((nextValue: string) => {
        value = nextValue;
        version++;
      })
    };
  };
  const models = new Map<string, ReturnType<typeof createFakeModel>>();
  return {
    editor: {
      createModel: (value: string, language: string, uri: string) => {
        const model = createFakeModel(value, language, uri);
        models.set(uri, model);
        return model;
      },
      getModel: (uri: string) => models.get(uri) ?? null
    },
    models,
    typescript: { typescriptDefaults: { addExtraLib: vi.fn(() => ({ dispose: () => undefined })) } },
    Uri: { parse: (path: string) => path }
  };
};

const { addFile, addFiles, deleteFile, resetInstruments, setSelectedInstrument, updateFile } = useAppStore.getState();

describe('useEditorModelSync', () => {
  let monaco: ReturnType<typeof createFakeMonaco>;
  let unmount: () => void;

  beforeEach(() => {
    resetInstruments();
    monaco = createFakeMonaco();
    monaco.editor.createModel('', 'typescript', '/runtime/v1/react.d.ts');
    ({ unmount } = renderHook(() => useEditorModelSync(monaco as unknown as MonacoType)));
  });

  afterEach(cleanup);

  it("should give a file created under a deleted file's name its own content, so the first keystroke does not restore the old one", () => {
    addFile({ content: 'export const a = 1;', name: 'helpers.ts' });
    deleteFile('helpers.ts');
    expect(monaco.models.has('default/helpers.ts')).toBe(false);
    addFile({ content: 'export const b = 2;', name: 'helpers.ts' });
    expect(monaco.models.get('default/helpers.ts')!.getValue()).toBe('export const b = 2;');
  });

  it('should dispose the model the editor made for a stylesheet when that file is deleted', () => {
    monaco.editor.createModel('body {}', 'css', 'default/styles.css');
    deleteFile('styles.css');
    expect(monaco.models.has('default/styles.css')).toBe(false);
  });

  it("should give a file uploaded in a deleted one's place another version, or the worker would repeat the errors of the old one", () => {
    addFiles([{ content: 'export const a = ;', name: 'a.js' }]);
    const { getVersionId } = monaco.models.get('default/a.js')!;
    deleteFile('a.js');
    addFiles([{ content: 'export const a = 1;', name: 'a.js' }]);
    expect(monaco.models.get('default/a.js')!.getVersionId()).not.toBe(getVersionId());
    expect(monaco.models.get('default/a.js')!.getValue()).toBe('export const a = 1;');
  });

  it('should create the models of uploaded scripts before they are opened, so their errors are found', () => {
    addFiles([
      { content: '', name: 'a.tsx' },
      { content: '', name: 'b.js' },
      { content: '', name: 'c.png' }
    ]);
    expect(monaco.models.get('default/a.tsx')!.language).toBe('typescript');
    expect(monaco.models.get('default/b.js')!.language).toBe('javascript');
    expect(monaco.models.has('default/c.png')).toBe(false);
  });

  it('should have every file checked again once uploaded ones are there, since each is checked before the next is added', () => {
    const { addExtraLib } = monaco.typescript.typescriptDefaults;
    addExtraLib.mockClear();
    addFiles([
      { content: "import './b';", name: 'a.ts' },
      { content: 'export {};', name: 'b.ts' }
    ]);
    expect(addExtraLib).toHaveBeenCalledOnce();
  });

  it('should not have the files checked again for a new, empty one, which would leave an error in those that import it', () => {
    const { addExtraLib } = monaco.typescript.typescriptDefaults;
    addExtraLib.mockClear();
    addFile({ content: '', name: 'helpers.ts' });
    updateFile('helpers.ts', { content: 'export const a = 1;' });
    expect(addExtraLib).not.toHaveBeenCalled();
  });

  it('should show the original content again when the selected instrument is loaded a second time', () => {
    updateFile('index.ts', { content: 'export default { edited: true };' });
    setSelectedInstrument('default');
    expect(monaco.models.get('default/index.ts')!.getValue()).toBe('export default {};');
  });

  it('should leave a model that already holds an edit alone, so typing does not clear the undo history', () => {
    const model = monaco.models.get('default/index.ts')!;
    model.setValue('export default { edited: true };');
    model.setValue.mockClear();
    updateFile('index.ts', { content: 'export default { edited: true };' });
    expect(model.setValue).not.toHaveBeenCalled();
  });

  it('should give a filename two instruments share a path in each, so the worker does not take one file for the other', () => {
    setSelectedInstrument('other');
    expect([...monaco.models.keys()]).toEqual(['/runtime/v1/react.d.ts', 'other/index.ts']);
  });

  it("should dispose only the models of the instrument's files on unmount, not those of the runtime declarations", () => {
    unmount();
    expect([...monaco.models.keys()]).toEqual(['/runtime/v1/react.d.ts']);
    addFile({ content: '', name: 'helpers.ts' });
    expect(monaco.models.has('default/helpers.ts')).toBe(false);
  });
});
