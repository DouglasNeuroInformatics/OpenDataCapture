import type { PreferencesSlice, SliceCreator } from '../types';

export const createPreferencesSlice: SliceCreator<PreferencesSlice> = (set) => ({
  setStarredGroupId: (starredGroupId) => {
    set({ starredGroupId });
  },
  // Read back by `login` in the auth slice.
  starredGroupId: null
});
