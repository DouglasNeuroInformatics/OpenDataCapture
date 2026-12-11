import type { SliceCreator, WalkthroughSlice } from '../types';

export const createWalkthroughSlice: SliceCreator<WalkthroughSlice> = (set) => ({
  activeWalkthrough: null,
  isWalkthroughComplete: false,
  setActiveWalkthrough: (activeWalkthrough) => {
    set((state) => {
      state.activeWalkthrough = activeWalkthrough;
    });
  },
  setIsWalkthroughComplete: (isWalkthroughComplete) => {
    set((state) => {
      state.isWalkthroughComplete = isWalkthroughComplete;
    });
  }
});
