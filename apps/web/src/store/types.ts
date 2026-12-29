import type { TokenGroup, TokenPayload } from '@opendatacapture/schemas/auth';
import type { BaseAppAbility } from '@opendatacapture/schemas/core';
import type { Session } from '@opendatacapture/schemas/session';
import type { Simplify } from 'type-fest';
import type { StateCreator } from 'zustand';

export type CurrentUser = Omit<TokenPayload, 'basePermissionLevel' | 'kind' | 'permissions' | 'renewal'> & {
  ability: BaseAppAbility;
};

/** Both times are on this tab's clock, counted from the moment the token arrived. */
export type AccessTokenValidity = {
  expiresAt: number;
  /** False once the token already runs to the end of the sign-in, so activity cannot extend it. */
  isRenewable: boolean;
  receivedAt: number;
};

export type AuthSlice = {
  accessToken: null | string;
  accessTokenValidity: AccessTokenValidity | null;
  changeGroup: (group: null | TokenGroup) => void;
  currentGroup: null | TokenGroup;
  currentUser: CurrentUser | null;
  /** Marks the token in hand as the last this sign-in gets, for when a renewal can never be used. */
  endAccessTokenRenewal: () => void;
  /** Treats the token in hand as run out from now, for when the API has refused to renew it. */
  expireAccessToken: () => void;
  isReauthenticationRequired: boolean;
  login: (accessToken: string) => void;
  logout: () => void;
  /**
   * Swaps in a newer token, keeping the group and session the user is working in. A token is refused,
   * and nothing changes, when it could not carry on that work: it belongs to someone else, or it is
   * confined to resetting a password the tab was not already resetting.
   */
  reauthenticate: (accessToken: string) => 'accepted' | 'differentUser' | 'mustResetPassword';
  /**
   * Replaces the store's copies of a group with a newer one, read from the API: the one in the user's
   * groups, which a later switch to the group restores, and the group being worked in when it is the
   * same one. Unlike `changeGroup` it is not a switch: the session in progress is kept, and a response
   * that arrives after a switch cannot undo it.
   */
  refreshGroup: (group: TokenGroup) => void;
  requireReauthentication: () => void;
};

export type ConnectivitySlice = {
  /** Increment the count of requests currently retrying after a transient network failure. */
  beginRetry: () => void;
  /** Decrement the count once a retrying request has finally resolved or given up. */
  endRetry: () => void;
  /** Whether the browser currently reports a network connection (from the `online`/`offline` events). */
  isOnline: boolean;
  /** Number of requests currently in a retry/backoff cycle; > 0 means connectivity is degraded. */
  pendingRetries: number;
  setIsOnline: (isOnline: boolean) => void;
};

export type DisclaimerSlice = {
  isDisclaimerAccepted: boolean;
  setIsDisclaimerAccepted: (isDisclaimerAccepted: boolean) => void;
};

export type SessionSlice = {
  currentSession: null | Session;
  endSession: () => void;
  /** Whether details have been entered for a session that has yet to start, and any answers given with them. */
  hasSessionDraft: boolean;
  setHasSessionDraft: (hasSessionDraft: boolean) => void;
  startSession: (session: Session) => void;
};

export type PreferencesSlice = {
  setStarredGroupId: (starredGroupId: null | string) => void;
  /** The group starred on this device, selected at login when the user still belongs to it. */
  starredGroupId: null | string;
};

/** A tutorial the user can run from the account menu. */
export type WalkthroughName =
  | 'BULK_REMOTE_ASSIGNMENTS'
  | 'EMAIL_TEMPLATES'
  | 'MANAGE_GROUP'
  | 'REMOTE_ASSIGNMENT'
  | 'WELCOME';

/** What the tutorial layer is showing: one walkthrough, the menu to choose one, or nothing. */
export type ActiveWalkthrough = 'PICKER' | null | WalkthroughName;

export type WalkthroughSlice = {
  activeWalkthrough: ActiveWalkthrough;
  /**
   * Whether the user has finished or dismissed the welcome walkthrough, which is the only one that
   * opens on its own. The other tutorials are started from the menu, so finishing one says nothing
   * about whether the welcome walkthrough should still appear at sign-in.
   */
  isWalkthroughComplete: boolean;
  setActiveWalkthrough: (activeWalkthrough: ActiveWalkthrough) => void;
  setIsWalkthroughComplete: (isWalkthroughComplete: boolean) => void;
};

export type AppStore = Simplify<
  AuthSlice & ConnectivitySlice & DisclaimerSlice & PreferencesSlice & SessionSlice & WalkthroughSlice
>;

export type SliceCreator<T extends { [key: string]: unknown }> = StateCreator<
  AppStore,
  [['zustand/immer', never], never],
  [['zustand/immer', never]],
  T
>;
