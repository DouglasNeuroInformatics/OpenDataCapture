import type { SessionSlice, SliceCreator } from '../types';

export const createSessionSlice: SliceCreator<SessionSlice> = (set) => ({
  currentSession: null,
  endSession() {
    set((state) => {
      state.currentSession = null;
    });
  },
  hasSessionDraft: false,
  setHasSessionDraft(hasSessionDraft) {
    set((state) => {
      state.hasSessionDraft = hasSessionDraft;
    });
  },
  startSession(session) {
    set((state) => {
      state.currentSession = session;
    });
  }
});
