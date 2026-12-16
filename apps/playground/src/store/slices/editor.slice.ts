import { extractInputFileExtension } from '@opendatacapture/instrument-bundler';

import { defaultSelectedInstrument } from '@/instruments';
import type { EditorFile } from '@/models/editor-file.model';
import { resolveIndexFilename } from '@/utils/file';

import type { EditorSlice, EditorState, SliceCreator } from '../types';

const initialEditorState = createEditorState(defaultSelectedInstrument.files);

function closeTab(state: Pick<EditorSlice, 'openFilenames' | 'selectedFilename'>, name: string) {
  const currentIndex = state.openFilenames.indexOf(name);
  if (currentIndex === -1) {
    return;
  }
  state.openFilenames.splice(currentIndex, 1);
  if (state.selectedFilename === name) {
    state.selectedFilename = state.openFilenames.at(currentIndex - 1) ?? null;
  }
}

export function createEditorState(files: EditorFile[]): EditorState {
  const indexFilename = resolveIndexFilename(files);
  return {
    files,
    indexFilename,
    openFilenames: indexFilename ? [indexFilename] : [],
    selectedFilename: indexFilename
  };
}

export const createEditorSlice: SliceCreator<EditorSlice> = (set, get) => ({
  ...initialEditorState,
  addFile: (file) => {
    set((state) => {
      const isExisting = state.files.map((file) => file.name).includes(file.name);
      if (isExisting) {
        console.error(`Cannot add file with existing name '${file.name}'`);
        return;
      }
      state.files.push(file);
      state.indexFilename = resolveIndexFilename(state.files);
      state.openFilenames.push(file.name);
      state.selectedFilename = file.name;
    });
  },
  addFiles(files) {
    set((state) => {
      for (const file of files) {
        const isExisting = state.files.map((file) => file.name).includes(file.name);
        if (isExisting) {
          console.error(`Cannot add file with existing name '${file.name}'`);
          return;
        }
      }
      state.files = state.files.concat(files);
      state.indexFilename = resolveIndexFilename(state.files);
    });
  },
  closeFile: (name) => {
    set((state) => {
      closeTab(state, name);
    });
  },
  deleteFile: (name) => {
    set((state) => {
      state.files = state.files.filter((file) => file.name !== name);
      state.indexFilename = resolveIndexFilename(state.files);
      closeTab(state, name);
    });
  },
  renameFile: (currentName, updatedName) => {
    if (updatedName === currentName) {
      return { status: 'ok' };
    } else if (!extractInputFileExtension(updatedName)) {
      return { reason: 'unsupported-extension', status: 'error' };
    } else if (get().files.some((file) => file.name === updatedName)) {
      return { reason: 'already-exists', status: 'error' };
    }
    set((state) => {
      const file = state.files.find((file) => file.name === currentName);
      if (!file) {
        throw new Error(`Cannot rename file '${currentName}': file does not exist`);
      }
      file.name = updatedName;
      state.indexFilename = resolveIndexFilename(state.files);
      state.openFilenames = state.openFilenames.map((name) => (name === currentName ? updatedName : name));
      if (state.selectedFilename === currentName) {
        state.selectedFilename = updatedName;
      }
    });
    return { status: 'ok' };
  },
  selectFile: (name) => {
    set((state) => {
      const file = state.files.find((file) => file.name === name);
      const isOpen = state.openFilenames.includes(name);
      if (!file) {
        console.error(`Cannot select file '${name}': file does not exist`);
        return;
      } else if (!isOpen) {
        state.openFilenames.push(file.name);
      }
      state.selectedFilename = file.name;
    });
  },
  setSelectedFileContent: (content) => {
    const { selectedFilename, updateFile } = get();
    if (!selectedFilename) {
      console.error('Cannot set content: selected filename is undefined!');
      return;
    }
    updateFile(selectedFilename, { content });
  },
  updateFile: (name, update) => {
    set((state) => {
      const file = state.files.find((file) => file.name === name);
      if (!file) {
        console.error(`Cannot update file '${name}': file does not exist`);
        return;
      }
      file.content = update.content;
    });
  }
});
