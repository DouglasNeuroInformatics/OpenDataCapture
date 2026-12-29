import type { FC } from 'react';

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import type { InstrumentSubmitHandler } from '@opendatacapture/react-core';
import type { Group } from '@opendatacapture/schemas/group';
import type { $CreateSessionData, Session } from '@opendatacapture/schemas/session';
import type { Subject } from '@opendatacapture/schemas/subject';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import type { AxiosResponse } from 'axios';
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
  onAbandon: () => void;
  onDraftChange: (hasDraft: boolean) => void;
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
  customIds: string[];
  fetchedGroup: Group | null;
  isCreatingSession: boolean;
  isDesktop: boolean;
  isNameSavingEnabled: boolean;
  offeredMethods: [string, ...string[]];
  store: {
    activeWalkthrough: ActiveWalkthrough;
    currentGroup: Group | null;
    currentSession: null | Session;
    currentUser: null | {
      ability?: { rulesFor: (action: string, subject: string) => { conditions?: object }[] };
      username: string;
    };
    setHasSessionDraft: (hasSessionDraft: boolean) => void;
    startSession: (session: Session) => void;
  };
};

const mocks = vi.hoisted(() => {
  const state: MockState = {
    customIds: [],
    fetchedGroup: null,
    isCreatingSession: false,
    isDesktop: true,
    isNameSavingEnabled: false,
    offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO', 'CUSTOM_FIELDS'],
    store: {
      activeWalkthrough: null,
      currentGroup: null,
      currentSession: null,
      currentUser: null,
      setHasSessionDraft: vi.fn(),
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
// `motion` caches the media query the first time a component reads it, so its hook is mocked instead.
const motionMocks = vi.hoisted(() => ({ prefersReducedMotion: false }));
vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: () => motionMocks.prefersReducedMotion
}));
vi.mock('@/hooks/useCreateSessionMutation', () => ({
  useCreateSessionMutation: () => ({ mutateAsync: mocks.mutateAsync })
}));
vi.mock('@/hooks/useGroupQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useGroupQuery')>()),
  useGroupQuery: (groupId: string | undefined, options: unknown) => {
    mocks.useGroupQuery(groupId, options);
    return { data: groupId ? mocks.fetchedGroup : undefined };
  }
}));
vi.mock('@/hooks/useIsDesktop', () => ({ useIsDesktop: () => mocks.isDesktop }));
vi.mock('@/hooks/useIsCreatingSession', () => ({ useIsCreatingSession: () => mocks.isCreatingSession }));
vi.mock('@/hooks/useIsStartingSession', () => ({ useIsStartingSession: () => false }));
vi.mock('@/hooks/useSubjectIdentificationSettingsQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSubjectIdentificationSettingsQuery')>()),
  useSubjectIdentificationSettingsQuery: () => ({
    data: {
      customFields: CUSTOM_FIELDS,
      isCustomFieldsLocked: false,
      isNameSavingEnabled: mocks.isNameSavingEnabled,
      offeredMethods: mocks.offeredMethods
    }
  })
}));
vi.mock('@/hooks/useSubjectCustomIdsQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSubjectCustomIdsQuery')>()),
  useSubjectCustomIdsQuery: () => ({ data: mocks.customIds })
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
  revision: 'r1',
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

const StartSessionPage = Route.options.component!;

const loader = Route.options.loader as Loader;

const formProps = () => mocks.StartSessionForm.mock.lastCall![0];

const isHidden = (element: HTMLElement) => element.parentElement!.className === 'hidden';

describe('Route', () => {
  beforeEach(() => {
    mocks.customIds = [];
    mocks.fetchedGroup = group;
    mocks.isNameSavingEnabled = false;
    mocks.offeredMethods = ['CUSTOM_ID', 'PERSONAL_INFO', 'CUSTOM_FIELDS'];
    mocks.isCreatingSession = false;
    mocks.isDesktop = true;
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

    it('should lock the form while a session is being created, wherever it was asked for', () => {
      mocks.isCreatingSession = true;
      render(<StartSessionPage />);
      expect(formProps().readOnly).toBe(true);
    });

    it('should tell the user that nothing was started when the form was left before it could submit', () => {
      useNotificationsStore.setState({ notifications: [] });
      render(<StartSessionPage />);
      act(() => formProps().onAbandon());
      expect(useNotificationsStore.getState().notifications).toMatchObject([
        { title: 'Session Not Started', type: 'warning' }
      ]);
    });

    it("should hand the form the instance's custom identifying fields", () => {
      render(<StartSessionPage />);
      expect(formProps().subjectIdentificationSettings).toMatchObject({ customFields: CUSTOM_FIELDS });
    });

    it('should suggest the custom ids of the group with their group scope removed', () => {
      mocks.customIds = ['Group_One$CUSTOM-1', 'Group_One$CUSTOM-2'];
      render(<StartSessionPage />);
      expect(formProps().customSubjectIds).toEqual(['CUSTOM-1', 'CUSTOM-2']);
    });

    // The form puts the group's scope on what is chosen, so any other id would name another subject.
    it('should not suggest an id the form would submit as a different one, such as an unscoped id', () => {
      mocks.customIds = ['A7', 'Other_Group$A8', 'Group_One$A$9', 'Group_One$CUSTOM-1'];
      render(<StartSessionPage />);
      expect(formProps().customSubjectIds).toEqual(['CUSTOM-1']);
    });

    it('should suggest the ids scoped to the default group when there is no group', () => {
      mocks.store.currentGroup = null;
      mocks.customIds = ['A7', 'root$CUSTOM-1'];
      render(<StartSessionPage />);
      expect(formProps().customSubjectIds).toEqual(['CUSTOM-1']);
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

    it('should report what the user enters, so no tutorial is opened over it', () => {
      render(<StartSessionPage />);
      expect(formProps().onDraftChange).toBe(mocks.store.setHasSessionDraft);
    });

    it('should open on the example of the welcome tutorial, so the fields its steps point at are there whatever method the group prefers', () => {
      mocks.store.activeWalkthrough = 'WELCOME';
      render(<StartSessionPage />);
      expect(formProps().initialValues).toEqual(DEMO_START_SESSION_DATA);
    });

    it('should offer the example no subjects, so it never shows the details of a real one with the same id', () => {
      mocks.store.activeWalkthrough = 'WELCOME';
      render(<StartSessionPage />);
      expect(formProps().customSubjectIds).toEqual([]);
    });

    it('should open on the example again when the welcome tutorial goes back from the session it started', () => {
      mocks.store.activeWalkthrough = 'WELCOME';
      mocks.store.currentSession = DEMO_SESSION;
      const { rerender } = render(<StartSessionPage />);
      mocks.store.currentSession = null;
      rerender(<StartSessionPage />);
      expect(mocks.StartSessionForm.mock.calls[0]![0].initialValues).toEqual(DEMO_START_SESSION_DATA);
    });

    it('should open on the defaults on a phone, where a first sign-in makes the welcome tutorial active but shows none', () => {
      mocks.isDesktop = false;
      mocks.store.activeWalkthrough = 'WELCOME';
      render(<StartSessionPage />);
      expect(formProps().initialValues).toEqual(PERSONAL_INFO_DEFAULTS);
    });

    it('should mount a fresh form on the defaults when the welcome tutorial ends, so its example subject is not left in a real one', () => {
      mocks.store.activeWalkthrough = 'WELCOME';
      const { rerender } = render(<StartSessionPage />);
      const duringTutorial = screen.getByTestId('start-session-form');
      mocks.store.activeWalkthrough = null;
      rerender(<StartSessionPage />);
      expect(screen.getByTestId('start-session-form')).not.toBe(duringTutorial);
      expect(formProps().initialValues).toEqual(PERSONAL_INFO_DEFAULTS);
    });

    it.each([
      [null, false],
      ['PICKER', false],
      ['REMOTE_ASSIGNMENT', true],
      ['WELCOME', true]
    ] as const)(
      'should take no input only while a tutorial is shown over the form (%s)',
      (activeWalkthrough, inert) => {
        mocks.store.activeWalkthrough = activeWalkthrough;
        render(<StartSessionPage />);
        expect(screen.getByTestId('start-session-form').parentElement!.hasAttribute('inert')).toBe(inert);
      }
    );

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

    it('should make a session current for an administrator who works in no group', async () => {
      mocks.store.currentGroup = null;
      mocks.fetchedGroup = null;
      render(<StartSessionPage />);
      const formData: $CreateSessionData = {
        date: NOW,
        groupId: null,
        subjectData: { id: 'subject-1' },
        type: 'IN_PERSON'
      };
      await act(() => formProps().onSubmit(formData));
      expect(mocks.store.startSession).toHaveBeenCalledOnce();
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

  describe('with a subject identified by name', () => {
    const details = {
      date: NOW,
      groupId: 'group-1',
      subjectData: { firstName: 'Jane', id: 'subject-1', lastName: 'Doe', sex: 'FEMALE' },
      type: 'IN_PERSON'
    } satisfies $CreateSessionData;

    const storedSubject: Subject = { createdAt: NOW, groupIds: ['group-1'], id: 'subject-1', updatedAt: NOW };

    const startWith = async (subject: Subject) => {
      mocks.mutateAsync.mockResolvedValue({ ...session, subject });
      render(<StartSessionPage />);
      await act(() => formProps().onSubmit(details));
    };

    const startedSubject = () => vi.mocked(mocks.store.startSession).mock.lastCall![0].subject;

    it('should not send the name while names are not saved, but everything else about the subject', async () => {
      await startWith(storedSubject);
      expect(mocks.mutateAsync).toHaveBeenCalledWith({ ...details, subjectData: { id: 'subject-1', sex: 'FEMALE' } });
    });

    it('should send the name while names are saved', async () => {
      mocks.isNameSavingEnabled = true;
      await startWith(storedSubject);
      expect(mocks.mutateAsync).toHaveBeenCalledWith(details);
    });

    it('should keep the name typed for the session in progress, so staff can check who they are with', async () => {
      await startWith({ ...storedSubject, firstName: null, lastName: null });
      expect(startedSubject()).toMatchObject({ firstName: 'Jane', id: 'subject-1', lastName: 'Doe' });
    });

    it('should prefer the name saved over the name typed, which may be spelled without its accents', async () => {
      await startWith({ ...storedSubject, firstName: 'Jané', lastName: 'Doé' });
      expect(startedSubject()).toMatchObject({ firstName: 'Jané', lastName: 'Doé' });
    });

    it.each([{ lastName: 'Smith' }, { firstName: 'Mary' }])(
      'should show the whole name typed when only part of one is saved (%o), never a mixture of the two',
      async (savedPart) => {
        await startWith({ ...storedSubject, ...savedPart });
        expect(startedSubject()).toMatchObject({ firstName: 'Jane', lastName: 'Doe' });
      }
    );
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

    describe('when the session is refused', () => {
      const submitAnswers = async (error: Error) => {
        mocks.mutateAsync.mockRejectedValueOnce(error);
        render(<StartSessionPage />);
        await submitDetails();
        const step = screen.getByTestId('session-instrument-step');
        await act(() => expect(stepProps().onSubmit(answers)).rejects.toBe(error));
        return step;
      };

      it('should return to the details to ask for the custom fields again once they have changed, keeping the answers', async () => {
        const response = { data: { code: 'CUSTOM_FIELDS_CHANGED' }, status: 409 } as AxiosResponse;
        const step = await submitAnswers(new AxiosError('Conflict', undefined, undefined, undefined, response));
        expect(isDetailsFormHidden()).toBe(false);
        expect(isStepHidden()).toBe(true);
        // The same element, so the instrument was never remounted and kept what had been answered.
        expect(screen.getByTestId('session-instrument-step')).toBe(step);
      });

      it('should stay on the instrument for any other failure, so it can be submitted again', async () => {
        await submitAnswers(new AxiosError('Network Error'));
        expect(isDetailsFormHidden()).toBe(true);
        expect(isStepHidden()).toBe(false);
      });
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

    describe('when the group is switched before a slow response arrives', () => {
      const otherGroup: Group = { ...group, id: 'group-2' };

      const switchGroupDuring = async (submit: () => Promise<void>, rerender: () => void) => {
        const response = Promise.withResolvers<Session>();
        mocks.mutateAsync.mockReturnValueOnce(response.promise);
        const submission = submit();
        mocks.store.currentGroup = otherGroup;
        rerender();
        response.resolve(session);
        await act(() => submission);
      };

      beforeEach(() => {
        useNotificationsStore.setState({ notifications: [] });
      });

      it('should not make the session current, and should say it was started in the other group', async () => {
        mocks.fetchedGroup = group;
        const { rerender } = render(<StartSessionPage />);
        await switchGroupDuring(
          () => formProps().onSubmit(details),
          () => rerender(<StartSessionPage />)
        );
        expect(mocks.store.startSession).not.toHaveBeenCalled();
        expect(useNotificationsStore.getState().notifications).toMatchObject([
          { title: 'Session Started in Another Group', type: 'warning' }
        ]);
      });

      it('should not make a session started through the session instrument current either', async () => {
        const { rerender } = render(<StartSessionPage />);
        await submitDetails();
        const { onSubmit } = stepProps();
        await switchGroupDuring(
          () => onSubmit(answers),
          () => rerender(<StartSessionPage />)
        );
        expect(mocks.mutateAsync).toHaveBeenCalledOnce();
        expect(mocks.store.startSession).not.toHaveBeenCalled();
        expect(useNotificationsStore.getState().notifications).toHaveLength(1);
      });

      it('should make the session current if the user has switched back', async () => {
        mocks.fetchedGroup = group;
        const { rerender } = render(<StartSessionPage />);
        await switchGroupDuring(
          () => formProps().onSubmit(details),
          () => {
            mocks.store.currentGroup = group;
            rerender(<StartSessionPage />);
          }
        );
        expect(mocks.store.startSession).toHaveBeenCalledOnce();
      });
    });

    it.each([
      ['with a session instrument', 'form-1'],
      ['without one', undefined]
    ])('should start nothing in a group %s that was left while the subject id was derived', async (_, id) => {
      mocks.fetchedGroup = { ...group, settings: { ...group.settings, sessionInstrumentId: id } };
      useNotificationsStore.setState({ notifications: [] });
      const { rerender } = render(<StartSessionPage />);
      const { onSubmit } = formProps();
      mocks.store.currentGroup = { ...group, id: 'group-2' };
      rerender(<StartSessionPage />);
      await act(() => onSubmit(details));
      expect(screen.queryByTestId('session-instrument-step')).toBeNull();
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
      expect(useNotificationsStore.getState().notifications).toMatchObject([{ title: 'Session Not Started' }]);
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

  describe('the confirmation, once the session has ended', () => {
    const transformWhileLeaving = async () => {
      mocks.store.currentSession = session;
      const { rerender } = render(<StartSessionPage />);
      const confirmation = screen.getByText('Session Successfully Started').closest<HTMLElement>('[style]')!;
      await waitFor(() => expect(confirmation.style.transform).toBe('none'));
      mocks.store.currentSession = null;
      rerender(<StartSessionPage />);
      await waitFor(() => expect(Number(confirmation.style.opacity)).toBeLessThan(1));
      expect(confirmation.isConnected).toBe(true);
      return confirmation.style.transform;
    };

    afterEach(() => {
      motionMocks.prefersReducedMotion = false;
    });

    it('should shrink as it fades', async () => {
      expect(await transformWhileLeaving()).toContain('scale');
    });

    it('should fade at its full size under reduced motion, which would otherwise shrink it before it had faded', async () => {
      motionMocks.prefersReducedMotion = true;
      expect(await transformWhileLeaving()).toBe('none');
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

    it('should deny a user who may start sessions only in another group the page, before they fill in a form the API refuses', () => {
      const rulesFor = (_action: string, subject: string) => {
        return subject === 'Session' ? [{ conditions: { groupId: { in: ['group-2'] } } }] : [{}];
      };
      mocks.store.currentUser = { ability: { rulesFor }, username: 'admin' };
      expect(() => beforeLoad()).toThrow(GroupAccessDeniedError);
    });

    it("should deny a user who may not create the record of the group's session instrument the page, before they complete it", () => {
      mocks.store.currentGroup = { ...group, settings: { ...group.settings, sessionInstrumentId: 'form-1' } };
      const rulesFor = (_action: string, subject: string) => (subject === 'InstrumentRecord' ? [] : [{}]);
      mocks.store.currentUser = { ability: { rulesFor }, username: 'admin' };
      expect(() => beforeLoad()).toThrow(GroupAccessDeniedError);
    });
  });
});
