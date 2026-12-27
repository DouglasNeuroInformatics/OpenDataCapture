import { union } from 'lodash-es';

import { defaultInstruments, defaultSelectedInstrument } from '@/instruments';
import type { InstrumentRepository } from '@/models/instrument-repository.model';
import { createUniqueLabel, hasSameFiles } from '@/utils/instrument';

import { createEditorState } from './editor.slice';

import type { EditorState, InstrumentSlice, SliceCreator } from '../types';

export function loadInstrument(
  state: EditorState & Pick<InstrumentSlice, 'selectedInstrument'>,
  instrument: InstrumentRepository
) {
  Object.assign(state, createEditorState(instrument.files));
  state.selectedInstrument = instrument;
}

export function loadDefaultInstruments(
  state: EditorState & Pick<InstrumentSlice, 'instruments' | 'selectedInstrument'>
) {
  state.instruments = defaultInstruments;
  loadInstrument(state, defaultSelectedInstrument);
}

export const createInstrumentSlice: SliceCreator<InstrumentSlice> = (set) => ({
  addInstrument: (instrument) => {
    return set((state) => {
      const isExisting = state.instruments.find((item) => instrument.id === item.id);
      if (isExisting) {
        console.error(`Instrument with ID '${instrument.id}' already exists`);
        return;
      }
      state.instruments.push(instrument);
    });
  },
  importSharedInstrument: ({ files, isFullscreen, label, shareKey }) => {
    set((state) => {
      let instrument =
        state.instruments.find((item) => item.shareKeys?.includes(shareKey)) ??
        state.instruments.find((item) => item.label === label && hasSameFiles(item.files, files));
      if (!instrument) {
        instrument = {
          category: 'Saved',
          files,
          id: crypto.randomUUID(),
          kind: null,
          label: createUniqueLabel(label, state.instruments)
        };
        state.instruments.push(instrument);
      }
      instrument.shareKeys = union(instrument.shareKeys, [shareKey]);
      if (instrument.id === state.selectedInstrument.id) {
        // Loading it again would discard the edits that are not saved yet
        state.selectedInstrument = instrument;
      } else if (!isFullscreen) {
        // A preview shows the link's files without the editor, so what the editor holds stays as it is
        loadInstrument(state, instrument);
      }
    });
  },
  instruments: defaultInstruments,
  removeInstrument: (id) => {
    set((state) => {
      state.instruments = state.instruments.filter((item) => item.id !== id);
      if (state.selectedInstrument.id === id) {
        loadInstrument(state, defaultSelectedInstrument);
      }
    });
  },
  resetInstruments: () => {
    set((state) => {
      loadDefaultInstruments(state);
    });
  },
  selectedInstrument: defaultSelectedInstrument,
  setSelectedInstrument: (id) => {
    set((state) => {
      const instrument = state.instruments.find((item) => item.id === id);
      if (!instrument) {
        console.error(`Failed to find instrument with ID: ${id}`);
        return;
      }
      loadInstrument(state, instrument);
    });
  },
  updateSelectedInstrument: (update) => {
    set((state) => {
      const selectedIndex = state.instruments.findIndex((instrument) => instrument.id === state.selectedInstrument.id);
      const updatedInstrument = { ...state.selectedInstrument, ...update };
      state.selectedInstrument = updatedInstrument;
      state.instruments[selectedIndex] = updatedInstrument;
    });
  }
});
