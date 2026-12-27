// @vitest-environment happy-dom

import { cleanup, renderHook } from '@testing-library/react';
import type { Uri } from 'monaco-editor';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MonacoType } from '@/components/Editor/types';
import type { InstrumentRepository } from '@/models/instrument-repository.model';
import { useAppStore } from '@/store';
import { loadDefaultInstruments } from '@/store/slices/instrument.slice';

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

// Monaco's own class, which needs no browser, because the hook finds a file by the URI monaco gives its model
const { URI } = await vi.importActual<{ URI: typeof Uri }>('monaco-editor/base/common/uri');

const createFakeEvent = <TEvent>() => {
  const listeners = new Set<(event: TEvent) => void>();
  return {
    fire: (event: TEvent) => listeners.forEach((listener) => listener(event)),
    on: (listener: (event: TEvent) => void) => {
      listeners.add(listener);
      return { dispose: () => listeners.delete(listener) };
    }
  };
};

const createFakeMonaco = () => {
  const createFakeModel = (value: string, language: string, uri: Uri) => {
    const contentChange = createFakeEvent<{ isFlush: boolean }>();
    let version = 1;
    const change = (nextValue: string, isFlush: boolean) => {
      value = nextValue;
      version++;
      contentChange.fire({ isFlush });
    };
    return {
      dispose: () => models.delete(uri.toString()),
      /** What typing, undo and Rename Symbol do, whether or not an editor shows the model. */
      edit: (nextValue: string) => change(nextValue, false),
      getValue: () => value,
      getVersionId: () => version,
      language,
      onDidChangeContent: contentChange.on,
      setValue: vi.fn((nextValue: string) => change(nextValue, true)),
      uri
    };
  };
  const modelCreation = createFakeEvent<ReturnType<typeof createFakeModel>>();
  const models = new Map<string, ReturnType<typeof createFakeModel>>();
  return {
    editor: {
      createModel: (value: string, language: string, uri: Uri) => {
        const model = createFakeModel(value, language, uri);
        models.set(uri.toString(), model);
        modelCreation.fire(model);
        return model;
      },
      getModel: (uri: Uri) => models.get(uri.toString()) ?? null,
      onDidCreateModel: modelCreation.on
    },
    models,
    typescript: { typescriptDefaults: { addExtraLib: vi.fn(() => ({ dispose: () => undefined })) } },
    Uri: URI
  };
};

const { addFile, addFiles, deleteFile, renameFile, setSelectedInstrument, updateFile } = useAppStore.getState();

const getContent = (filename: string) => {
  return useAppStore.getState().files.find(({ name }) => name === filename)?.content;
};

describe('useEditorModelSync', () => {
  let monaco: ReturnType<typeof createFakeMonaco>;
  let unmount: () => void;

  beforeEach(() => {
    useAppStore.setState(loadDefaultInstruments);
    monaco = createFakeMonaco();
    monaco.editor.createModel('', 'typescript', URI.parse('/runtime/v1/react.d.ts'));
    ({ unmount } = renderHook(() => useEditorModelSync(monaco as unknown as MonacoType)));
  });

  afterEach(cleanup);

  it("should give a file created under a deleted file's name its own content, so the first keystroke does not restore the old one", () => {
    addFile({ content: 'export const a = 1;', name: 'helpers.ts' });
    deleteFile('helpers.ts');
    expect(monaco.models.has('file:///default/helpers.ts')).toBe(false);
    addFile({ content: 'export const b = 2;', name: 'helpers.ts' });
    expect(monaco.models.get('file:///default/helpers.ts')!.getValue()).toBe('export const b = 2;');
  });

  it('should dispose the model the editor made for a stylesheet when that file is deleted', () => {
    monaco.editor.createModel('body {}', 'css', URI.parse('default/styles.css'));
    deleteFile('styles.css');
    expect(monaco.models.has('file:///default/styles.css')).toBe(false);
  });

  it("should give a file uploaded in a deleted one's place another version, or the worker would repeat the errors of the old one", () => {
    addFiles([{ content: 'export const a = ;', name: 'a.js' }]);
    const { getVersionId } = monaco.models.get('file:///default/a.js')!;
    deleteFile('a.js');
    addFiles([{ content: 'export const a = 1;', name: 'a.js' }]);
    expect(monaco.models.get('file:///default/a.js')!.getVersionId()).not.toBe(getVersionId());
    expect(monaco.models.get('file:///default/a.js')!.getValue()).toBe('export const a = 1;');
  });

  it('should create the models of uploaded scripts before they are opened, so their errors are found', () => {
    addFiles([
      { content: '', name: 'a.tsx' },
      { content: '', name: 'b.js' },
      { content: '', name: 'c.png' }
    ]);
    expect(monaco.models.get('file:///default/a.tsx')!.language).toBe('typescript');
    expect(monaco.models.get('file:///default/b.js')!.language).toBe('javascript');
    expect(monaco.models.has('file:///default/c.png')).toBe(false);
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
    expect(monaco.models.get('file:///default/index.ts')!.getValue()).toBe('export default {};');
  });

  it('should store an edit to a file no editor shows, so Rename Symbol never leaves one of the files as it was', () => {
    addFiles([{ content: 'done();', name: 'helpers.ts' }]);
    monaco.models.get('file:///default/helpers.ts')!.edit('onDone();');
    expect(getContent('helpers.ts')).toBe('onDone();');
  });

  it('should store an edit to a file whose model the editor made', () => {
    monaco.editor.createModel('body {}', 'css', URI.parse('default/styles.css')).edit('body { margin: 0; }');
    expect(getContent('styles.css')).toBe('body { margin: 0; }');
  });

  it.each(['my file.ts', 'my%20file.ts', '100%.ts', 'a#b.ts', 'a%23b.ts'])(
    'should store an edit to a file renamed to %j, since a name may hold characters that a URI encodes',
    (filename) => {
      addFile({ content: '', name: filename === 'my%20file.ts' ? 'my file.ts' : 'my%20file.ts' });
      renameFile(useAppStore.getState().selectedFilename!, filename);
      [...monaco.models.values()].at(-1)!.edit('edited');
      expect(getContent(filename)).toBe('edited');
    }
  );

  it('should give two files a model each when one is named like the encoded name of the other', () => {
    addFiles([
      { content: 'first', name: 'my file.ts' },
      { content: 'second', name: 'my%20file.ts' }
    ]);
    const added = [...monaco.models.values()].slice(-2);
    expect(added.map((model) => model.getValue())).toEqual(['first', 'second']);
  });

  it('should store each edit once and leave its model alone, so typing does not clear the undo history', () => {
    const model = monaco.models.get('file:///default/index.ts')!;
    const onStoreChange = vi.fn();
    const unsubscribe = useAppStore.subscribe(onStoreChange);
    model.edit('export default { edited: true };');
    unsubscribe();
    expect(onStoreChange).toHaveBeenCalledOnce();
    expect(model.setValue).not.toHaveBeenCalled();
  });

  it('should not store the text it puts in a model, whose line endings monaco may have changed', () => {
    const model = monaco.models.get('file:///default/index.ts')!;
    model.getValue = () => 'normalized';
    updateFile('index.ts', { content: 'original' });
    expect(model.setValue).toHaveBeenCalledExactlyOnceWith('original');
    expect(getContent('index.ts')).toBe('original');
  });

  it('should give a filename two instruments share a path in each, so the worker does not take one file for the other', () => {
    setSelectedInstrument('other');
    expect([...monaco.models.keys()]).toEqual(['file:///runtime/v1/react.d.ts', 'file:///other/index.ts']);
  });

  it("should dispose only the models of the instrument's files on unmount, not those of the runtime declarations", () => {
    unmount();
    expect([...monaco.models.keys()]).toEqual(['file:///runtime/v1/react.d.ts']);
    addFile({ content: '', name: 'helpers.ts' });
    expect(monaco.models.has('file:///default/helpers.ts')).toBe(false);
  });
});
