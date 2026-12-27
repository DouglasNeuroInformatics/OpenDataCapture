import { afterEach, describe, expect, it, vi } from 'vitest';

import { getExpiryDay } from '../assignment-expiry';
import {
  availableWalkthroughs,
  clickThrough,
  demoAssignments,
  exampleExpiryDate,
  TARGET_TIMEOUT,
  waitForTarget
} from '../walkthrough';

const addTarget = (html: string) => {
  const container = document.createElement('div');
  container.innerHTML = html;
  const target = container.firstElementChild!;
  document.body.append(target);
  return target;
};

const permissions = {
  canCreateRemoteAssignment: true,
  canManageGroup: true,
  canReadCurrentGroup: true,
  canReadSubjects: true,
  canStartSession: true,
  hasGroup: true,
  isBulkRemoteAssignmentsEnabled: true,
  isGroupEmailEnabled: true
};

describe('waitForTarget', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('should return a target that is already on the page', async () => {
    const target = addTarget('<div id="target"></div>');
    expect(await waitForTarget('#target')).toBe(target);
  });

  it('should return a target that arrives after the wait begins, as one a navigation renders does', async () => {
    const pending = waitForTarget('#target');
    const target = addTarget('<div id="target"></div>');
    expect(await pending).toBe(target);
  });

  it('should give up on a target that never arrives, so a step waits no longer than its deadline', async () => {
    vi.useFakeTimers();
    const pending = waitForTarget('#target');
    await vi.advanceTimersByTimeAsync(TARGET_TIMEOUT);
    expect(await pending).toBeNull();
  });

  it('should stop waiting for a target once the step that wanted it has been left', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const pending = waitForTarget('#target', controller.signal);
    controller.abort();
    await vi.advanceTimersByTimeAsync(TARGET_TIMEOUT);
    expect(await pending).toBeNull();
  });
});

describe('clickThrough', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('should click nothing when the screen it leads to is already there, so arriving twice does not act twice', async () => {
    const control = addTarget('<button id="control"></button>');
    control.addEventListener('click', () => addTarget('<div id="clicked"></div>'));
    addTarget('<div id="arrived"></div>');
    await clickThrough({ clicks: ['#control'], until: '#arrived' });
    expect(document.querySelector('#clicked')).toBeNull();
  });

  it('should stop where the step it belongs to has been left, rather than clicking on a stale page', async () => {
    const control = addTarget('<button id="control"></button>');
    control.addEventListener('click', () => addTarget('<div id="clicked"></div>'));
    await clickThrough({ clicks: ['#control'], signal: AbortSignal.abort(), until: '#arrived' });
    expect(document.querySelector('#clicked')).toBeNull();
  });

  it('should click each control in turn, waiting for one that only the click before it reveals', async () => {
    const first = addTarget('<button id="first"></button>');
    first.addEventListener('click', () => {
      const second = addTarget('<button id="second"></button>');
      second.addEventListener('click', () => addTarget('<div id="arrived"></div>'));
    });
    await clickThrough({ clicks: ['#first', '#second'], until: '#arrived' });
    expect(document.querySelector('#arrived')).toBeTruthy();
  });

  it('should stop between clicks when the step is left part way through the chain', async () => {
    const controller = new AbortController();
    const first = addTarget('<button id="first"></button>');
    first.addEventListener('click', () => controller.abort());
    const second = addTarget('<button id="second"></button>');
    second.addEventListener('click', () => addTarget('<div id="clicked-second"></div>'));
    await clickThrough({ clicks: ['#first', '#second'], signal: controller.signal, until: '#arrived' });
    expect(document.querySelector('#clicked-second')).toBeNull();
  });

  it('should pass over a control that never arrives, so the rest of the chain still runs', async () => {
    vi.useFakeTimers();
    const control = addTarget('<button id="control"></button>');
    control.addEventListener('click', () => addTarget('<div id="arrived"></div>'));
    const pending = clickThrough({ clicks: ['#missing', '#control'], until: '#arrived' });
    await vi.advanceTimersByTimeAsync(TARGET_TIMEOUT);
    await pending;
    expect(document.querySelector('#arrived')).toBeTruthy();
  });
});

describe('demoAssignments', () => {
  const instruments = [{ id: 'instrument-1' }, { id: 'instrument-2' }, { id: 'instrument-3' }];

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('should build one example per status, so a new user sees what each of them looks like', () => {
    expect(demoAssignments(instruments).map(({ status }) => status)).toEqual(['OUTSTANDING', 'COMPLETE', 'EXPIRED']);
  });

  it('should build each example on an instrument the instance has, so the titles are the real ones', () => {
    expect(demoAssignments(instruments).map(({ instrumentId }) => instrumentId)).toEqual([
      'instrument-1',
      'instrument-2',
      'instrument-3'
    ]);
  });

  it('should build no more examples than there are instruments to build them on', () => {
    expect(demoAssignments([{ id: 'instrument-1' }])).toHaveLength(1);
  });

  it('should build none at all where the instance has no instruments, rather than rows with no title', () => {
    expect(demoAssignments([])).toEqual([]);
  });

  it('should expire only the expired example, so its status matches the date beside it', () => {
    const expiries = demoAssignments(instruments).map(({ expiresAt }) => expiresAt.getTime() < Date.now());
    expect(expiries).toEqual([false, false, true]);
  });

  it('should show the outstanding example expiring on the day the other drawn screens show', () => {
    vi.stubEnv('TZ', 'America/Toronto');
    vi.useFakeTimers({ now: new Date('2030-01-16T02:00:00Z'), toFake: ['Date'] });
    expect(getExpiryDay(demoAssignments(instruments)[0]!)).toBe('2030-02-14');
    expect(exampleExpiryDate()).toBe('2030-02-14');
  });

  it('should give a completion date to the complete example alone', () => {
    expect(demoAssignments(instruments).map(({ completedAt }) => completedAt !== null)).toEqual([false, true, false]);
  });

  it('should assign every example in the past, since a row the subject could act on is already sent', () => {
    expect(demoAssignments(instruments).every(({ createdAt }) => createdAt.getTime() < Date.now())).toBe(true);
  });
});

describe('exampleExpiryDate', () => {
  it('should fall ahead of today, so a screen drawn with it never shows an expiry gone by', () => {
    expect(new Date(exampleExpiryDate()).getTime()).toBeGreaterThan(Date.now());
  });

  it('should read as the expiry field holds it, which is a date without a time', () => {
    expect(exampleExpiryDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('availableWalkthroughs', () => {
  it('should always offer the welcome tutorial, which needs nothing of the instance', () => {
    expect(
      availableWalkthroughs({
        canCreateRemoteAssignment: false,
        canManageGroup: false,
        canReadCurrentGroup: true,
        canReadSubjects: false,
        canStartSession: false,
        hasGroup: false,
        isBulkRemoteAssignmentsEnabled: false,
        isGroupEmailEnabled: false
      })
    ).toEqual(['WELCOME']);
  });

  it('should offer every tutorial to a group manager who may create assignments in a group', () => {
    expect(availableWalkthroughs(permissions)).toEqual([
      'WELCOME',
      'REMOTE_ASSIGNMENT',
      'BULK_REMOTE_ASSIGNMENTS',
      'MANAGE_GROUP',
      'EMAIL_TEMPLATES'
    ]);
  });

  it('should withhold every group tutorial from a user who cannot read the group they work in, whose pages refuse them', () => {
    expect(availableWalkthroughs({ ...permissions, canReadCurrentGroup: false })).toEqual(['WELCOME']);
  });

  it('should withhold both assignment tutorials where assignments cannot be created at all', () => {
    expect(availableWalkthroughs({ ...permissions, canCreateRemoteAssignment: false })).toEqual([
      'WELCOME',
      'MANAGE_GROUP',
      'EMAIL_TEMPLATES'
    ]);
  });

  it('should withhold the remote assignment tutorial from a user who cannot start a session', () => {
    expect(availableWalkthroughs({ ...permissions, canStartSession: false })).toEqual([
      'WELCOME',
      'BULK_REMOTE_ASSIGNMENTS',
      'MANAGE_GROUP',
      'EMAIL_TEMPLATES'
    ]);
  });

  it('should withhold the bulk tutorial where the instance has that feature switched off', () => {
    expect(availableWalkthroughs({ ...permissions, isBulkRemoteAssignmentsEnabled: false })).toEqual([
      'WELCOME',
      'REMOTE_ASSIGNMENT',
      'MANAGE_GROUP',
      'EMAIL_TEMPLATES'
    ]);
  });

  it('should withhold the bulk tutorial from a user who cannot read the subjects it lists', () => {
    expect(availableWalkthroughs({ ...permissions, canReadSubjects: false })).toEqual([
      'WELCOME',
      'REMOTE_ASSIGNMENT',
      'MANAGE_GROUP',
      'EMAIL_TEMPLATES'
    ]);
  });

  it('should withhold the bulk and group management tutorials while no group is being worked in', () => {
    expect(availableWalkthroughs({ ...permissions, hasGroup: false })).toEqual(['WELCOME', 'REMOTE_ASSIGNMENT']);
  });

  it('should withhold the email template tutorial where the instance cannot email a link', () => {
    expect(availableWalkthroughs({ ...permissions, isGroupEmailEnabled: false })).toEqual([
      'WELCOME',
      'REMOTE_ASSIGNMENT',
      'BULK_REMOTE_ASSIGNMENTS',
      'MANAGE_GROUP'
    ]);
  });

  it('should withhold the group management tutorial from a user who may not change the group', () => {
    expect(availableWalkthroughs({ ...permissions, canManageGroup: false })).toEqual([
      'WELCOME',
      'REMOTE_ASSIGNMENT',
      'BULK_REMOTE_ASSIGNMENTS'
    ]);
  });
});
