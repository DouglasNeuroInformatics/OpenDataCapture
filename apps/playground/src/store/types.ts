import type { PlaygroundInstrument } from '@opendatacapture/playground-url';
import type { JwtPayload } from 'jwt-decode';
import type { Simplify } from 'type-fest';
import type { StateCreator } from 'zustand';

import type { EditorFile } from '@/models/editor-file.model';
import type { InstrumentRepository } from '@/models/instrument-repository.model';
import type { Settings } from '@/models/settings.model';

type TranspilerBuiltState = {
  bundle: string;
  status: 'built';
};

type TranspilerErrorState = {
  error: Error;
  status: 'error';
};

type TranspilerBuildingState = {
  status: 'building';
};

type TranspilerState = TranspilerBuildingState | TranspilerBuiltState | TranspilerErrorState | TranspilerInitialState;

type EditorActions = {
  addFile: (file: EditorFile) => void;
  addFiles: (files: EditorFile[]) => void;
  closeFile: (name: string) => void;
  deleteFile: (name: string) => void;
  renameFile: (currentName: string, updatedName: string) => RenameFileResult;
  selectFile: (name: string) => void;
  setSelectedFileContent: (content: string) => void;
  updateFile: (name: string, update: Pick<EditorFile, 'content'>) => void;
};

export type EditorState = {
  files: EditorFile[];
  indexFilename: null | string;
  openFilenames: string[];
  selectedFilename: null | string;
};

export type RenameFileResult =
  | { reason: 'already-exists' | 'unsupported-extension'; status: 'error' }
  | { status: 'ok' };

export type TranspilerInitialState = {
  status: 'initial';
};

export type TranspilerSlice = {
  setTranspilerState: (state: TranspilerState) => void;
  transpilerState: TranspilerState;
};

export type AuthSlice = {
  auth: null | {
    accessToken: string;
    payload: JwtPayload;
  };
  login: (accessToken: string) => void;
  revalidateToken: () => void;
};

export type EditorError = {
  filename: string;
  line: number;
  message: string;
};

export type DiagnosticsSlice = {
  editorErrors: EditorError[];
  setEditorErrors: (editorErrors: EditorError[]) => void;
};

export type EditorSlice = Simplify<EditorActions & EditorState>;

export type InstrumentSlice = {
  addInstrument: (item: InstrumentRepository) => void;
  importSharedInstrument: (sharedInstrument: PlaygroundInstrument) => void;
  instruments: InstrumentRepository[];
  removeInstrument: (id: string) => void;
  resetInstruments: () => void;
  selectedInstrument: InstrumentRepository;
  setSelectedInstrument: (id: string) => void;
  updateSelectedInstrument: (update: Pick<InstrumentRepository, 'files'>) => void;
};

export type SettingsSlice = {
  resetSettings: () => void;
  settings: Settings;
  updateSettings: (settings: Partial<Settings>) => void;
};

export type ViewerSlice = {
  viewer: {
    forceRefresh: () => void;
    key: number;
  };
};

export type AppStore = AuthSlice &
  DiagnosticsSlice &
  EditorSlice &
  InstrumentSlice &
  SettingsSlice &
  TranspilerSlice &
  ViewerSlice;

export type SliceCreator<T extends { [key: string]: unknown }> = StateCreator<
  AppStore,
  [['zustand/immer', never], never],
  [['zustand/immer', never]],
  T
>;
