import type React from 'react';

import type { FormTypes } from '@opendatacapture/runtime-core';
import type { Assignment } from '@opendatacapture/schemas/assignment';
import type { Session } from '@opendatacapture/schemas/session';
import type { Promisable } from 'type-fest';

import type { StartSessionFormData } from '@/components/StartSessionForm';
import type { WalkthroughName } from '@/store/types';

import { toAssignmentExpiry } from './assignment-expiry';
import { localDayFromToday } from './date-time';

const POLL_INTERVAL = 25;

const CURRENT_DATE = new Date();

/** A day in milliseconds, for the dates the example assignments carry. */
const DAY = 24 * 60 * 60 * 1000;

/** One example per status worth showing: an assignment still to be done, a done one, a lapsed one. */
const DEMO_ASSIGNMENT_STATUSES = ['OUTSTANDING', 'COMPLETE', 'EXPIRED'] as const;

const sleep = async (duration: number) => {
  await new Promise((resolve) => {
    setTimeout(resolve, duration);
  });
};

/** Where the card sits relative to its target: the side of it the card is on, then the edge they share. */
export type WalkthroughStepPosition =
  | 'bottom-center'
  | 'bottom-left'
  | 'bottom-right'
  | 'left-top'
  | 'right-top'
  | 'top-left';

/** One stop of a walkthrough: the page it is on, the element it points at, and what it says there. */
export type WalkthroughStep = {
  content: React.ReactNode;
  /** The page the step describes. The walkthrough goes there unless the user is already on it. */
  navigateOptions: {
    search?: { [key: string]: string };
    to: string;
  };
  /**
   * Brings the screen the step describes into view once its page has been navigated to - a dialog
   * opened, a wizard carried forward - for a screen no URL reaches. It runs every time the step is
   * arrived at, from either direction, so it must do nothing when that screen is already on display,
   * and it waits for the controls it acts on, which the navigation may still be rendering. The signal
   * is aborted once the step is left, and anything it waits on must stop there.
   */
  onBeforeQuery?: (signal: AbortSignal) => Promisable<void>;
  /**
   * A drawing of a screen the tutorial does not open for real, shown where the page's own content
   * is, so the step reads as though that screen were up. The element the step points at is inside
   * it; nothing in it can be clicked, and nothing it shows is created.
   */
  stage?: React.ReactNode;
  /**
   * Whether the example session begins at this step. It is started ahead of the navigation, since the
   * remote assignment page sends a user with no session in progress back to start one, and ended by
   * going back from here, since the start session page has no form to point at while there is one.
   */
  startsDemoSession?: true;
  title: string;
} & (
  | {
      position: WalkthroughStepPosition;
      target: string;
    }
  /** A step that points at nothing, whose card is centred: the card a tutorial closes on. */
  | {
      position?: never;
      target?: never;
    }
);

/** How long a step waits for its target, which a navigation or a click may still be rendering. */
export const TARGET_TIMEOUT = 1000;

/** The subject every walkthrough works with, invented so that no real record is touched. */
export const DEMO_SUBJECT_ID = '123';

/** Prefills the start session form, so a step shows a filled-in example rather than a blank one. */
export const DEMO_START_SESSION_DATA: FormTypes.PartialNullableData<StartSessionFormData> = {
  sessionType: 'IN_PERSON',
  subjectId: DEMO_SUBJECT_ID,
  subjectIdentificationMethod: 'CUSTOM_ID'
};

/** Stands in for a session in progress, so the steps that need one do not start a real session. */
export const DEMO_SESSION: Session = {
  createdAt: CURRENT_DATE,
  date: CURRENT_DATE,
  groupId: null,
  id: DEMO_SUBJECT_ID,
  subject: {
    createdAt: CURRENT_DATE,
    groupIds: [],
    id: DEMO_SUBJECT_ID,
    updatedAt: CURRENT_DATE
  },
  subjectId: DEMO_SUBJECT_ID,
  type: 'IN_PERSON',
  updatedAt: CURRENT_DATE
};

/**
 * Example rows for the assignments table. The invented subject the tutorials work with has no
 * assignments, and an empty table tells a new user nothing about what a row holds or what a status
 * means. Each row is built on an instrument the instance really has, so the titles are the ones the
 * user will meet; nothing is created, and the rows are gone as soon as the tutorial ends.
 */
export const demoAssignments = (instruments: readonly { id: string }[]): Assignment[] => {
  return DEMO_ASSIGNMENT_STATUSES.flatMap((status, index) => {
    const instrument = instruments[index];
    if (!instrument) {
      return [];
    }
    const assignedAt = new Date(CURRENT_DATE.getTime() - (index + 1) * 7 * DAY);
    return [
      {
        completedAt: status === 'COMPLETE' ? new Date(CURRENT_DATE.getTime() - DAY) : null,
        createdAt: assignedAt,
        ...toAssignmentExpiry(localDayFromToday(status === 'EXPIRED' ? -1 : 30)),
        id: `demo-assignment-${status}`,
        instrumentId: instrument.id,
        status,
        subjectId: DEMO_SUBJECT_ID,
        updatedAt: assignedAt,
        url: `https://example.org/assignments/${status.toLowerCase()}`
      }
    ];
  });
};

/** A month from today, as an expiry field holds it: a drawn screen never shows a date gone by. */
export const exampleExpiryDate = (): string => {
  return localDayFromToday(30);
};

/**
 * Waits for the first element matching `selector`, which a navigation or a click may still be
 * rendering. Nothing is returned once `signal` is aborted: the step that wanted it has been left,
 * and in a test the document it would read is already gone.
 */
export const waitForTarget = async (selector: string, signal?: AbortSignal): Promise<HTMLElement | null> => {
  const deadline = Date.now() + TARGET_TIMEOUT;
  let element = document.querySelector<HTMLElement>(selector);
  while (!element && Date.now() < deadline) {
    await sleep(POLL_INTERVAL);
    if (signal?.aborted) {
      return null;
    }
    element = document.querySelector<HTMLElement>(selector);
  }
  return element;
};

/**
 * Clicks the given controls in turn to reach the screen `until` marks, waiting for each to be on the
 * page - a control that stays disabled until the one before it has been used is named with
 * `:not([disabled])`. Does nothing when that screen is already there, so stepping back to an earlier
 * step and forward again does not act twice, and a control that never arrives is passed over rather
 * than abandoning the rest of the chain.
 */
export const clickThrough = async ({
  clicks,
  signal,
  until
}: {
  clicks: string[];
  signal?: AbortSignal;
  until: string;
}): Promise<void> => {
  // The abort is checked first, since a caller may have awaited something else before this and the
  // page it would read is gone once the step is left.
  if (signal?.aborted || document.querySelector(until)) {
    return;
  }
  for (const selector of clicks) {
    if (signal?.aborted) {
      return;
    }
    (await waitForTarget(selector, signal))?.click();
  }
};

/**
 * The tutorials this user can run, in the order the menu offers them. One is offered only when the
 * pages it visits can be reached: both remote assignment tutorials drive a feature an instance can
 * have switched off, and for which a user may hold no permission, and their first navigation would
 * otherwise land back on the dashboard. Each of their pages reads the current group from the API,
 * which refuses a user whose rules do not cover it, so a tutorial of theirs would walk into the
 * Access Denied notice `requireGroupAccess` throws. The group management and email template
 * tutorials visit pages a group manager and an administrator hold between them, which is what
 * managing a group is.
 */
export const availableWalkthroughs = ({
  canCreateRemoteAssignment,
  canManageGroup,
  canReadCurrentGroup,
  canReadSubjects,
  canStartSession,
  hasGroup,
  isBulkRemoteAssignmentsEnabled,
  isGroupEmailEnabled
}: {
  /** Whether this instance serves assignments at all, and the user may create and read them. */
  canCreateRemoteAssignment: boolean;
  /** Whether the user may change the group they are working in, as a group manager or an admin may. */
  canManageGroup: boolean;
  /** Whether the pages both assignment tutorials visit are open to this user for the current group. */
  canReadCurrentGroup: boolean;
  canReadSubjects: boolean;
  canStartSession: boolean;
  hasGroup: boolean;
  isBulkRemoteAssignmentsEnabled: boolean;
  /** Whether this instance emails assignment links at all, which is all the templates are for. */
  isGroupEmailEnabled: boolean;
}): WalkthroughName[] => {
  const names: WalkthroughName[] = ['WELCOME'];
  if (!canReadCurrentGroup) {
    return names;
  }
  if (canCreateRemoteAssignment && canStartSession) {
    names.push('REMOTE_ASSIGNMENT');
  }
  if (canCreateRemoteAssignment && canReadSubjects && hasGroup && isBulkRemoteAssignmentsEnabled) {
    names.push('BULK_REMOTE_ASSIGNMENTS');
  }
  // Every page it visits is a group's own, so there is nothing for it to show a user working in none.
  if (canManageGroup && hasGroup) {
    names.push('MANAGE_GROUP');
    // The templates page exists only where the instance can send email and a gateway serves the
    // links the messages carry: without both the sidebar has no item, and without the gateway the
    // route redirects away.
    if (isGroupEmailEnabled) {
      names.push('EMAIL_TEMPLATES');
    }
  }
  return names;
};
