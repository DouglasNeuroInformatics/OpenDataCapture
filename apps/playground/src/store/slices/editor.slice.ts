import { merge } from 'lodash-es';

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
      closeTab(state, name);
    });
  },
  renameFile: (currentName, updatedName) => {
    get().updateFile(currentName, { name: updatedName });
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
      const index = state.files.findIndex((file) => file.name === name);
      if (index === -1) {
        console.error(`Cannot update file '${name}': file does not exist`);
        return;
      } else if (update.name && state.files.find((file) => file.name === update.name)) {
        console.error(`Cannot change filename '${name}' to ${update.name}: file already exists`);
        return;
      }
      const file = state.files[index];
      merge(file, update);
    });
  }
});
