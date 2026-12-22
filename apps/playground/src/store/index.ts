import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { del, get, set } from 'idb-keyval';
import { jwtDecode } from 'jwt-decode';
import { pick } from 'lodash-es';
import { create } from 'zustand';
import { createJSONStorage, devtools, persist, subscribeWithSelector } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

import { createUniqueLabel } from '@/utils/instrument';

import { createAuthSlice } from './slices/auth.slice';
import { createDiagnosticsSlice } from './slices/diagnostics.slice';
import { createEditorSlice } from './slices/editor.slice';
import { createInstrumentSlice, loadInstrument } from './slices/instrument.slice';
import { createSettingsSlice } from './slices/settings.slice';
import { createTranspilerSlice } from './slices/transpiler.slice';
import { createViewerSlice } from './slices/viewer.slice';

import type { AppStore } from './types';

// The state starts as the defaults, which must not replace saved data that was never read. Deleting that
// data, as the user can ask to, leaves nothing to protect.
let isStorageWritable = false;

const storage: StateStorage = {
  getItem: async (name: string): Promise<null | string> => {
    return (await get(name)) ?? null;
  },
  removeItem: async (name: string): Promise<void> => {
    isStorageWritable = true;
    await del(name);
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (isStorageWritable) {
      await set(name, value);
    }
  }
};

const useAppStore = create(
  devtools(
    persist(
      subscribeWithSelector(
        immer<AppStore>((...a) => ({
          ...createAuthSlice(...a),
          ...createDiagnosticsSlice(...a),
          ...createEditorSlice(...a),
          ...createInstrumentSlice(...a),
          ...createSettingsSlice(...a),
          ...createTranspilerSlice(...a),
          ...createViewerSlice(...a)
        }))
      ),
      {
        merge: (_persistedState, currentState) => {
          const persistedState = _persistedState as
            | (Partial<Pick<AppStore, 'instruments' | 'selectedInstrument' | 'settings'>> & { _accessToken?: string })
            | undefined;
          const savedInstruments = (persistedState?.instruments ?? []).filter((instrument) => {
            return instrument.category === 'Saved';
          });
          const instruments = [...currentState.instruments, ...savedInstruments];
          for (const instrument of savedInstruments) {
            // A share link with an unreadable label used to be saved with a null one, which crashes the page
            instrument.label ||= createUniqueLabel('', instruments);
          }
          const settings = persistedState?.settings ?? currentState.settings;
          const state: AppStore = { ...currentState, instruments, settings };
          const selectedInstrument = instruments.find(({ id }) => id === persistedState?.selectedInstrument?.id);
          if (selectedInstrument) {
            loadInstrument(state, selectedInstrument);
          }
          if (persistedState?._accessToken) {
            try {
              state.auth = {
                accessToken: persistedState._accessToken,
                payload: jwtDecode(persistedState._accessToken)
              };
            } catch (_) {
              // if token is expired, ignore
            }
          }
          return state;
        },
        name: 'app',
        onRehydrateStorage: () => {
          return (_state, error) => {
            if (!error) {
              isStorageWritable = true;
              return;
            }
            console.error(error);
            useNotificationsStore.getState().addNotification({
              message: i18n.t({
                en: 'Your saved instruments could not be loaded. Changes you make now will be lost when you leave this page.',
                fr: "Vos instruments enregistrés n'ont pas pu être chargés. Les modifications que vous apportez maintenant seront perdues lorsque vous quitterez cette page."
              }),
              type: 'error'
            });
          };
        },
        partialize: (state) => {
          return {
            ...pick(state, ['instruments', 'selectedInstrument', 'settings']),
            _accessToken: state.auth?.accessToken
          };
        },
        skipHydration: true,
        storage: createJSONStorage(() => storage),
        version: 1
      }
    )
  )
);

// Whatever imports the store waits here, so nothing can read or change the defaults before they are replaced
await useAppStore.persist.rehydrate();

export { useAppStore };
