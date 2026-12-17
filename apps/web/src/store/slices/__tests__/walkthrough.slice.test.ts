import { beforeEach, describe, expect, it } from 'vitest';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

import { useAppStore } from '@/store';
import type { AppStore } from '@/store/types';

import { createWalkthroughSlice } from '../walkthrough.slice';

const createStore = () => {
  return create(immer<AppStore>((...a) => ({ ...useAppStore.getState(), ...createWalkthroughSlice(...a) })));
};

describe('createWalkthroughSlice', () => {
  let store: ReturnType<typeof createStore>;

  beforeEach(() => {
    store = createStore();
  });

  it('should start with no walkthrough showing and none yet completed', () => {
    expect(store.getState()).toMatchObject({ activeWalkthrough: null, isWalkthroughComplete: false });
  });

  it('should record that the user completed the welcome walkthrough', () => {
    store.getState().setIsWalkthroughComplete(true);
    expect(store.getState().isWalkthroughComplete).toBe(true);
  });

  it('should show the walkthrough that was asked for, so the menu and the provider agree on which one runs', () => {
    store.getState().setActiveWalkthrough('REMOTE_ASSIGNMENT');
    expect(store.getState().activeWalkthrough).toBe('REMOTE_ASSIGNMENT');
  });

  it('should stop showing a walkthrough once it is closed', () => {
    store.getState().setActiveWalkthrough('PICKER');
    store.getState().setActiveWalkthrough(null);
    expect(store.getState().activeWalkthrough).toBeNull();
  });
});
