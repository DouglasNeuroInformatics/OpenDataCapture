import type { FC } from 'react';

import type { InstrumentSubmitHandler } from '@opendatacapture/react-core';
import type { Group } from '@opendatacapture/schemas/group';
import type { $CreateSessionData, Session } from '@opendatacapture/schemas/session';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/_app/session/start-session';
import type { ActiveWalkthrough } from '@/store/types';
import { GroupAccessDeniedError } from '@/utils/group-access';
import { DEMO_SESSION, DEMO_START_SESSION_DATA } from '@/utils/walkthrough';

import '@/services/i18n';

type StartSessionFormProps = {
  currentGroup: Group | null;
  customSubjectIds: string[];
  initialValues: { [key: string]: unknown };
  onSubmit: (data: $CreateSessionData) => Promise<void>;
  readOnly: boolean;
  subjectIdentificationSettings: unknown;
  username?: string;
};

type SessionInstrumentStepProps = {
  instrumentId: string;
  onBack: () => void;
  onSubmit: (result: Parameters<InstrumentSubmitHandler>[0]) => Promise<void>;
};

type Loader = (ctx: {
  context: { queryClient: { ensureQueryData: (options: object) => Promise<unknown> } };
}) => Promise<void>;

type MockState = {
  fetchedGroup: Group | null;
  isDesktop: boolean;
  isPending: boolean;
  offeredMethods: [string, ...string[]];
  store: {
    activeWalkthrough: ActiveWalkthrough;
    currentGroup: Group | null;
    currentSession: null | Session;
    currentUser: null | {
      ability?: { rulesFor: (action: string, subject: string) => { conditions?: object }[] };
      username: string;
    };
    startSession: (session: Session) => void;
  };
};

const mocks = vi.hoisted(() => {
  const state: MockState = {
    fetchedGroup: null,
    isDesktop: true,
    isPending: false,
    offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO', 'CUSTOM_FIELDS'],
    store: {
      activeWalkthrough: null,
      currentGroup: null,
      currentSession: null,
      currentUser: null,
      startSession: vi.fn()
    }
  };
  return {
    ...state,
    mutateAsync: vi.fn(),
    SessionInstrumentStep: vi.fn((_props: SessionInstrumentStepProps) => <div data-testid="session-instrument-step" />),
    StartSessionForm: vi.fn((_props: StartSessionFormProps) => <form data-testid="start-session-form" />),
    useGroupQuery: vi.fn()
  };
});

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  createFileRoute: () => (options: { component: FC; loader: Loader }) => ({ options })
}));
vi.mock('@/components/StartSessionForm', () => ({ StartSessionForm: mocks.StartSessionForm }));
vi.mock('@/components/SessionInstrumentStep', () => ({ SessionInstrumentStep: mocks.SessionInstrumentStep }));
vi.mock('@/hooks/useCreateSessionMutation', () => ({
  useCreateSessionMutation: () => ({ isPending: mocks.isPending, mutateAsync: mocks.mutateAsync })
}));
vi.mock('@/hooks/useGroupQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useGroupQuery')>()),
  useGroupQuery: (groupId: string | undefined, options: unknown) => {
    mocks.useGroupQuery(groupId, options);
    return { data: groupId ? mocks.fetchedGroup : undefined };
  }
}));
vi.mock('@/hooks/useIsDesktop', () => ({ useIsDesktop: () => mocks.isDesktop }));
vi.mock('@/hooks/useSubjectIdentificationSettingsQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSubjectIdentificationSettingsQuery')>()),
  useSubjectIdentificationSettingsQuery: () => ({
    data: { customFields: CUSTOM_FIELDS, isCustomFieldsLocked: false, offeredMethods: mocks.offeredMethods }
  })
}));
vi.mock('@/hooks/useSubjectCustomIdsQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSubjectCustomIdsQuery')>()),
  useSubjectCustomIdsQuery: () => ({ data: ['group-1$CUSTOM-1', 'CUSTOM-2'] })
}));
vi.mock('@/store', () => ({
  useAppStore: Object.assign((selector: (store: typeof mocks.store) => unknown) => selector(mocks.store), {
    getState: () => mocks.store
  })
}));

const NOW = new Date('2026-01-01T12:00:00Z');

const CUSTOM_FIELDS = vi.hoisted(() => ({
  fields: [{ label: { en: 'Animal ID' }, pattern: '[0-9]+' }],
  iterations: 1000,
  label: { en: 'Animal information' },
  salt: '0f'.repeat(32)
}));

const group: Group = {
  accessibleInstrumentIds: [],
  createdAt: NOW,
  id: 'group-1',
  instrumentRepoIds: [],
  name: 'Group One',
  settings: { defaultIdentificationMethod: 'PERSONAL_INFO' },
  subjectIds: [],
  type: 'CLINICAL',
  updatedAt: NOW,
  userIds: []
};

const PERSONAL_INFO_DEFAULTS = { sessionType: 'IN_PERSON', subjectIdentificationMethod: 'PERSONAL_INFO' };

const session: Session = {
  createdAt: NOW,
  date: NOW,
  groupId: 'group-1',
  id: 'session-1',
  subject: null,
  subjectId: 'subject-1',
  type: 'REMOTE',
  updatedAt: NOW
};

/** What the store holds as each tutorial is chosen, opened, taken past its example session and closed. */
const TUTORIAL_STATES: [activeWalkthrough: ActiveWalkthrough, currentSession: null | Session][] = [
  ['PICKER', null],
  ['REMOTE_ASSIGNMENT', null],
  ['REMOTE_ASSIGNMENT', DEMO_SESSION],
  ['WELCOME', null],
  ['WELCOME', DEMO_SESSION],
  [null, null]
];

const StartSessionPage = Route.options.component!;

const loader = Route.options.loader as Loader;

const formProps = () => mocks.StartSessionForm.mock.lastCall![0];

const exampleProps = () => {
  return mocks.StartSessionForm.mock.calls.find(([props]) => props.initialValues === DEMO_START_SESSION_DATA)?.[0];
};

/** In document order: the tutorial's example, while there is one, and then the user's own form. */
const forms = () => screen.getAllByTestId('start-session-form');

const isHidden = (element: HTMLElement) => element.parentElement!.className === 'hidden';

describe('Route', () => {
  beforeEach(() => {
    mocks.fetchedGroup = group;
    mocks.offeredMethods = ['CUSTOM_ID', 'PERSONAL_INFO', 'CUSTOM_FIELDS'];
    mocks.isDesktop = true;
    mocks.isPending = false;
    mocks.store.activeWalkthrough = null;
    mocks.store.currentGroup = group;
    mocks.store.currentSession = null;
    mocks.store.currentUser = { username: 'admin' };
    mocks.mutateAsync.mockResolvedValue(session);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe('StartSessionPage', () => {
    it('should show the page title', () => {
      render(<StartSessionPage />);
      expect(screen.getByRole('heading', { name: 'Start Session' })).toBeTruthy();
    });

    it('should send only a failed first read of the group to the error boundary, so a failed refetch keeps what was entered', () => {
      render(<StartSessionPage />);
      const [, options] = mocks.useGroupQuery.mock.lastCall as [
        string,
        { throwOnError: (...args: unknown[]) => boolean }
      ];
      const queryHolding = (data: unknown) => ({ state: { data } });
      expect(options.throwOnError(new Error('Offline'), queryHolding(undefined))).toBe(true);
      expect(options.throwOnError(new Error('Offline'), queryHolding(group))).toBe(false);
    });

    it('should offer the form, editable, when no session is active', () => {
      render(<StartSessionPage />);
      expect(formProps()).toMatchObject({ currentGroup: group, readOnly: false, username: 'admin' });
    });

    it('should lock the form while the session is being created, so it cannot be submitted twice', () => {
      mocks.isPending = true;
      render(<StartSessionPage />);
      expect(formProps().readOnly).toBe(true);
    });

    it("should hand the form the instance's custom identifying fields", () => {
      render(<StartSessionPage />);
      expect(formProps().subjectIdentificationSettings).toMatchObject({ customFields: CUSTOM_FIELDS });
    });

    it('should suggest the custom ids of the group with their group scope removed', () => {
      render(<StartSessionPage />);
      expect(formProps().customSubjectIds).toEqual(['CUSTOM-1', 'CUSTOM-2']);
    });

    it('should pass no username when nobody is logged in', () => {
      mocks.store.currentUser = null;
      render(<StartSessionPage />);
      expect(formProps().username).toBeUndefined();
    });

    it('should default to an in-person session identified by the method the group prefers', () => {
      render(<StartSessionPage />);
      expect(formProps().initialValues).toEqual(PERSONAL_INFO_DEFAULTS);
    });

    it("should open on the first offered method when the group's preferred one is not offered", () => {
      mocks.offeredMethods = ['CUSTOM_FIELDS'];
      render(<StartSessionPage />);
      expect(formProps().initialValues).toMatchObject({ subjectIdentificationMethod: 'CUSTOM_FIELDS' });
    });

    it('should default to identifying by custom id when there is no group', () => {
      mocks.store.currentGroup = null;
      render(<StartSessionPage />);
      expect(formProps().initialValues).toEqual({ sessionType: 'IN_PERSON', subjectIdentificationMethod: 'CUSTOM_ID' });
    });

    describe('while the welcome tutorial is shown', () => {
      beforeEach(() => {
        mocks.store.activeWalkthrough = 'WELCOME';
      });

      it('should show its example, so the fields its steps point at are there whatever method the group prefers', () => {
        render(<StartSessionPage />);
        expect(exampleProps()?.initialValues).toEqual(DEMO_START_SESSION_DATA);
        // The tutorial points at the first field it finds, so the example has to come first.
        expect(forms().map(isHidden)).toEqual([false, true]);
      });

      it('should offer the example no subjects, so it never shows the details of a real one with the same id', () => {
        render(<StartSessionPage />);
        expect(exampleProps()?.customSubjectIds).toEqual([]);
      });

      it('should start nothing when the example is submitted', async () => {
        render(<StartSessionPage />);
        const details: $CreateSessionData = {
          date: NOW,
          groupId: 'group-1',
          subjectData: { id: '123' },
          type: 'IN_PERSON'
        };
        await act(() => exampleProps()!.onSubmit(details));
        expect(mocks.mutateAsync).not.toHaveBeenCalled();
      });

      it('should show the example again when the tutorial goes back from the session it started', () => {
        mocks.store.currentSession = DEMO_SESSION;
        const { rerender } = render(<StartSessionPage />);
        mocks.store.currentSession = null;
        rerender(<StartSessionPage />);
        expect(exampleProps()).toBeDefined();
        expect(forms().map(isHidden)).toEqual([false, true]);
      });
    });

    it('should show no example on a phone, where a first sign-in makes the welcome tutorial active but shows none', () => {
      mocks.isDesktop = false;
      mocks.store.activeWalkthrough = 'WELCOME';
      render(<StartSessionPage />);
      expect(forms().map(isHidden)).toEqual([false]);
      expect(formProps().initialValues).toEqual(PERSONAL_INFO_DEFAULTS);
    });

    it('should keep the details entered so far behind any tutorial, the example session it starts included', () => {
      const { rerender } = render(<StartSessionPage />);
      const beforeTutorial = forms().at(-1)!;
      for (const [activeWalkthrough, currentSession] of TUTORIAL_STATES) {
        Object.assign(mocks.store, { activeWalkthrough, currentSession });
        rerender(<StartSessionPage />);
        expect(forms().at(-1)).toBe(beforeTutorial);
        expect(isHidden(beforeTutorial)).toBe(activeWalkthrough === 'WELCOME' || currentSession !== null);
      }
    });

    it('should start the created session with the type chosen in the form', async () => {
      render(<StartSessionPage />);
      const formData: $CreateSessionData = {
        date: NOW,
        groupId: 'group-1',
        subjectData: { id: 'subject-1' },
        type: 'IN_PERSON'
      };
      await act(() => formProps().onSubmit(formData));
      expect(mocks.mutateAsync).toHaveBeenCalledWith(formData);
      expect(mocks.store.startSession).toHaveBeenCalledWith({ ...session, type: 'IN_PERSON' });
    });

    it('should replace the form with a confirmation while a session is active', () => {
      mocks.store.currentSession = session;
      render(<StartSessionPage />);
      expect(screen.queryByTestId('start-session-form')).toBeNull();
      expect(screen.getByText('Session Successfully Started')).toBeTruthy();
    });

    it.each(['CUSTOM_FIELDS', 'CUSTOM_ID', 'PERSONAL_INFO'] as const)(
      'should not carry details identified by %s to another group, where they would describe another person',
      (defaultIdentificationMethod) => {
        mocks.store.currentGroup = { ...group, settings: { defaultIdentificationMethod } };
        const { rerender } = render(<StartSessionPage />);
        const beforeSwitch = screen.getByTestId('start-session-form');
        mocks.store.currentGroup = { ...group, id: 'group-2', settings: { defaultIdentificationMethod } };
        rerender(<StartSessionPage />);
        expect(screen.getByTestId('start-session-form')).not.toBe(beforeSwitch);
      }
    );

    it('should keep the details while the group they were entered in is only refreshed', () => {
      const { rerender } = render(<StartSessionPage />);
      const beforeRefresh = screen.getByTestId('start-session-form');
      mocks.store.currentGroup = { ...group, name: 'Group One, Renamed' };
      rerender(<StartSessionPage />);
      expect(screen.getByTestId('start-session-form')).toBe(beforeRefresh);
    });

    it('should mount the form with the method of the group switched to, since the switch also ends the session', () => {
      mocks.store.currentSession = session;
      const { rerender } = render(<StartSessionPage />);
      mocks.store.currentGroup = { ...group, id: 'group-2', settings: { defaultIdentificationMethod: 'CUSTOM_ID' } };
      mocks.store.currentSession = null;
      rerender(<StartSessionPage />);
      expect(mocks.StartSessionForm.mock.calls[0]![0].initialValues).toEqual({
        sessionType: 'IN_PERSON',
        subjectIdentificationMethod: 'CUSTOM_ID'
      });
    });
  });

  describe('with a session instrument', () => {
    const details: $CreateSessionData = {
      date: NOW,
      groupId: 'group-1',
      subjectData: { id: 'subject-1' },
      type: 'IN_PERSON'
    };

    const answers = {
      data: { score: 1 },
      instrumentId: 'form-1',
      kind: 'FORM'
    } as Parameters<InstrumentSubmitHandler>[0];

    const stepProps = () => mocks.SessionInstrumentStep.mock.lastCall![0];

    const isDetailsFormHidden = () => isHidden(screen.getByTestId('start-session-form'));

    const isStepHidden = () => isHidden(screen.getByTestId('session-instrument-step'));

    const submitDetails = async (data = details) => {
      await act(() => formProps().onSubmit(data));
    };

    beforeEach(() => {
      mocks.fetchedGroup = { ...group, settings: { ...group.settings, sessionInstrumentId: 'form-1' } };
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("should show the group's session instrument once the details are submitted, without starting the session", async () => {
      render(<StartSessionPage />);
      await submitDetails();
      expect(stepProps().instrumentId).toBe('form-1');
      expect(isDetailsFormHidden()).toBe(true);
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should return to the details as they were entered when the clinician goes back, starting nothing', async () => {
      render(<StartSessionPage />);
      const detailsForm = screen.getByTestId('start-session-form');
      await submitDetails();
      act(() => stepProps().onBack());
      expect(isStepHidden()).toBe(true);
      expect(isDetailsFormHidden()).toBe(false);
      // The same element, so the form was never remounted and kept what had been typed into it.
      expect(screen.getByTestId('start-session-form')).toBe(detailsForm);
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should keep the answers given so far when the clinician goes back and submits the details again', async () => {
      render(<StartSessionPage />);
      await submitDetails();
      const step = screen.getByTestId('session-instrument-step');
      act(() => stepProps().onBack());
      await submitDetails({ ...details, subjectData: { id: 'subject-2' } });
      // The same element, so the instrument was never remounted and kept what had been answered.
      expect(screen.getByTestId('session-instrument-step')).toBe(step);
      expect(isStepHidden()).toBe(false);
      await act(() => stepProps().onSubmit(answers));
      expect(mocks.mutateAsync.mock.lastCall?.[0].subjectData).toStrictEqual({ id: 'subject-2' });
    });

    it('should start one session however often the instrument is submitted while it starts', async () => {
      let resolveStart!: (created: Session) => void;
      mocks.mutateAsync.mockReturnValueOnce(
        new Promise<Session>((resolve) => {
          resolveStart = resolve;
        })
      );
      render(<StartSessionPage />);
      await submitDetails();
      const first = stepProps().onSubmit(answers);
      const second = stepProps().onSubmit(answers);
      resolveStart(session);
      await act(() => Promise.all([first, second]));
      expect(mocks.mutateAsync).toHaveBeenCalledOnce();
    });

    it('should start the session with the answers once the instrument is submitted', async () => {
      render(<StartSessionPage />);
      await submitDetails({ ...details, type: 'RETROSPECTIVE' });
      await act(() => stepProps().onSubmit(answers));
      expect(mocks.mutateAsync).toHaveBeenCalledWith({
        ...details,
        sessionInstrumentAnswers: { data: { score: 1 }, instrumentId: 'form-1' },
        type: 'RETROSPECTIVE'
      });
      expect(mocks.store.startSession).toHaveBeenCalledWith({ ...session, type: 'RETROSPECTIVE' });
    });

    it('should date an in-person session when the instrument is submitted, since that is when it is created', async () => {
      render(<StartSessionPage />);
      await submitDetails();
      const submittedAt = new Date(NOW.getTime() + 60 * 60 * 1000);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(submittedAt);
      await act(() => stepProps().onSubmit(answers));
      expect(mocks.mutateAsync.mock.lastCall?.[0].date).toStrictEqual(submittedAt);
    });

    it('should offer the details again, not the instrument, for the next session', async () => {
      const { rerender } = render(<StartSessionPage />);
      await submitDetails();
      await act(() => stepProps().onSubmit(answers));
      mocks.store.currentSession = session;
      rerender(<StartSessionPage />);
      mocks.store.currentSession = null;
      rerender(<StartSessionPage />);
      expect(screen.queryByTestId('session-instrument-step')).toBeNull();
      expect(isDetailsFormHidden()).toBe(false);
    });

    it('should keep the details together with the answers given for them behind any tutorial', async () => {
      const { rerender } = render(<StartSessionPage />);
      const detailsForm = screen.getByTestId('start-session-form');
      await submitDetails();
      const step = screen.getByTestId('session-instrument-step');
      act(() => stepProps().onBack());
      for (const [activeWalkthrough, currentSession] of TUTORIAL_STATES) {
        Object.assign(mocks.store, { activeWalkthrough, currentSession });
        rerender(<StartSessionPage />);
        expect(forms().at(-1)).toBe(detailsForm);
        expect(screen.getByTestId('session-instrument-step')).toBe(step);
        expect(isStepHidden()).toBe(true);
      }
      expect(isDetailsFormHidden()).toBe(false);
    });

    it('should hide a session instrument being answered behind the example, then show it again', async () => {
      const { rerender } = render(<StartSessionPage />);
      await submitDetails();
      mocks.store.activeWalkthrough = 'WELCOME';
      rerender(<StartSessionPage />);
      expect([...forms().map(isHidden), isStepHidden()]).toEqual([false, true, true]);
      mocks.store.activeWalkthrough = null;
      rerender(<StartSessionPage />);
      expect([isDetailsFormHidden(), isStepHidden()]).toEqual([true, false]);
    });

    // The store holds the group from the sign-in token, which predates a session instrument chosen since.
    it('should require the session instrument the group has now, not the one it had at sign-in', async () => {
      mocks.store.currentGroup = group;
      render(<StartSessionPage />);
      await submitDetails();
      expect(stepProps().instrumentId).toBe('form-1');
    });

    it('should start the session at once when the group requires no session instrument', async () => {
      mocks.fetchedGroup = group;
      render(<StartSessionPage />);
      await submitDetails();
      expect(screen.queryByTestId('session-instrument-step')).toBeNull();
      expect(mocks.mutateAsync).toHaveBeenCalledWith(details);
    });

    it('should drop the details entered for another group when the clinician switches group', async () => {
      const { rerender } = render(<StartSessionPage />);
      await submitDetails();
      mocks.store.currentGroup = { ...mocks.store.currentGroup!, id: 'group-2' };
      rerender(<StartSessionPage />);
      expect(screen.queryByTestId('session-instrument-step')).toBeNull();
    });
  });

  describe('loader', () => {
    it('should prefetch the custom ids of the current group', async () => {
      const ensureQueryData = vi.fn(() => Promise.resolve());
      await loader({ context: { queryClient: { ensureQueryData } } });
      expect(ensureQueryData).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: ['subjects', 'custom-ids', 'group-1'] })
      );
    });

    it('should prefetch the default group custom ids when no group is selected', async () => {
      mocks.store.currentGroup = null;
      const ensureQueryData = vi.fn(() => Promise.resolve());
      await loader({ context: { queryClient: { ensureQueryData } } });
      expect(ensureQueryData).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: ['subjects', 'custom-ids', undefined] })
      );
    });

    it('should prefetch the current group, so its session instrument is known before the details are submitted', async () => {
      const ensureQueryData = vi.fn(() => Promise.resolve());
      await loader({ context: { queryClient: { ensureQueryData } } });
      expect(ensureQueryData).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['group', 'group-1'] }));
    });

    it('should fetch no group when none is selected', async () => {
      mocks.store.currentGroup = null;
      const ensureQueryData = vi.fn(() => Promise.resolve());
      await loader({ context: { queryClient: { ensureQueryData } } });
      expect(ensureQueryData).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['group', undefined] }));
      expect(ensureQueryData).toHaveBeenCalledTimes(2);
    });

    it('should prefetch the subject identification settings, which the form identifies subjects by', async () => {
      const ensureQueryData = vi.fn(() => Promise.resolve());
      await loader({ context: { queryClient: { ensureQueryData } } });
      expect(ensureQueryData).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: ['subject-identification-settings'] })
      );
    });
  });

  describe('beforeLoad', () => {
    const beforeLoad = Route.options.beforeLoad as () => void;

    it('should let a user who can read groups start a session', () => {
      mocks.store.currentUser = { ability: { rulesFor: () => [{}] }, username: 'admin' };
      expect(() => beforeLoad()).not.toThrow();
    });

    it('should deny a user who cannot read the current group the page, since the page reads the group', () => {
      mocks.store.currentUser = { ability: { rulesFor: () => [] }, username: 'admin' };
      expect(() => beforeLoad()).toThrow(GroupAccessDeniedError);
    });
  });
});
