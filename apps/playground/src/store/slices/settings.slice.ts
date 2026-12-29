import { merge } from 'lodash-es';

import type { Settings } from '@/models/settings.model';

import type { SettingsSlice, SliceCreator } from '../types';

export const defaultSettings: Settings = {
  refreshInterval: 2000
};

export const createSettingsSlice: SliceCreator<SettingsSlice> = (set) => ({
  settings: defaultSettings,
  updateSettings: (updatedSettings) => {
    set((state) => {
      merge(state.settings, updatedSettings);
    });
  }
});
