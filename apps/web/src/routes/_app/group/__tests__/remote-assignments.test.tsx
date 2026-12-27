import type { FC } from 'react';

import type { TokenGroup } from '@opendatacapture/schemas/auth';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/_app/group/remote-assignments';
import { GroupAccessDeniedError } from '@/utils/group-access';

import '@/services/i18n';

/** The parts of the route options under test, typed by what this file passes to them. */
type LoaderContext = { context: { queryClient: { ensureQueryData: (options: object) => Promise<unknown> } } };

type CapturedRouteOptions = {
  beforeLoad: (ctx: LoaderContext) => Promise<void>;
  component: FC;
  loader: (ctx: LoaderContext) => void;
  validateSearch: (search: { [key: string]: unknown }) => { mode?: string };
};

type MockState = {
  config: { setup: { isGatewayEnabled: boolean } };
  /** The group as the API has it, which is what the page must filter by. */
  group: undefined | { accessibleInstrumentIds: string[] };
  instrumentInfo: undefined | { details: { title: string }; id: string; kind: 'FILE' | 'FORM' }[];
  search: { mode?: string };
  /** The token's copy of the group, which a test may give a stale instrument list the page must ignore. */
  store: {
    activeWalkthrough: null | string;
    currentGroup: null | (TokenGroup & { accessibleInstrumentIds?: string[] });
    currentUser: null | { ability: { rulesFor: (action: string, subject: string) => { conditions?: object }[] } };
  };
};

const mocks = vi.hoisted(() => {
  const state: MockState = {
    config: { setup: { isGatewayEnabled: true } },
    group: undefined,
    instrumentInfo: undefined,
    search: {},
    store: { activeWalkthrough: null, currentGroup: null, currentUser: null }
  };
  return {
    ...state,
    BulkRemoteAssignmentWizard: vi.fn((_props: object) => <div data-testid="bulk-wizard" />),
    DeleteRemoteAssignments: vi.fn((_props: object) => <div data-testid="delete-assignments" />),
    navigate: vi.fn()
  };
});

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  createFileRoute: () => (options: CapturedRouteOptions) => ({ options, useSearch: () => mocks.search }),
  useNavigate: () => mocks.navigate
}));
vi.mock('@/config', () => ({ config: mocks.config }));
vi.mock('@/components/BulkRemoteAssignmentWizard', () => ({
  BulkRemoteAssignmentWizard: mocks.BulkRemoteAssignmentWizard
}));
vi.mock('@/components/DeleteRemoteAssignments', () => ({ DeleteRemoteAssignments: mocks.DeleteRemoteAssignments }));
vi.mock('@/hooks/useGroupQuery', () => ({ useGroupQuery: () => ({ data: mocks.group }) }));
vi.mock('@/hooks/useInstrumentInfoQuery', () => ({
  useInstrumentInfoQuery: () => ({ data: mocks.instrumentInfo })
}));
vi.mock('@/hooks/useSetupStateQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSetupStateQuery')>()),
  useSetupStateQuery: () => ({ data: { defaultAssignmentDurationDays: 7 } })
}));
vi.mock('@/hooks/useSubjectsQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSubjectsQuery')>()),
  useSubjectsQuery: () => ({ data: [] })
}));
vi.mock('@/store', () => ({
  useAppStore: Object.assign((selector: (store: typeof mocks.store) => unknown) => selector(mocks.store), {
    getState: () => mocks.store
  })
}));

const createGroup = (subjectIdDisplayLength: null | number = null): TokenGroup => ({
  id: 'group-1',
  name: 'Group One',
  settings: { defaultIdentificationMethod: 'CUSTOM_ID', subjectIdDisplayLength },
  type: 'CLINICAL'
});

const RemoteAssignmentsPage = Route.options.component!;

const beforeLoad = Route.options.beforeLoad as CapturedRouteOptions['beforeLoad'];

const loader = Route.options.loader as CapturedRouteOptions['loader'];

const validateSearch = Route.options.validateSearch as CapturedRouteOptions['validateSearch'];

const wizardProps = () => mocks.BulkRemoteAssignmentWizard.mock.lastCall?.[0];

const deleteProps = () => mocks.DeleteRemoteAssignments.mock.lastCall?.[0];

const runLoader = (ensureQueryData: (options: object) => Promise<unknown>) => {
  loader({ context: { queryClient: { ensureQueryData } } });
};

describe('Route', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z'), toFake: ['Date'] });
    mocks.config.setup.isGatewayEnabled = true;
    mocks.instrumentInfo = undefined;
    mocks.search = {};
    mocks.group = { accessibleInstrumentIds: ['instrument-1'] };
    mocks.store.activeWalkthrough = null;
    mocks.store.currentGroup = createGroup();
    mocks.store.currentUser = { ability: { rulesFor: () => [{}] } };
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  describe('RemoteAssignmentsPage', () => {
    it('should render nothing without a current group, since assignments are always scoped to one', () => {
      mocks.store.currentGroup = null;
      const { container } = render(<RemoteAssignmentsPage />);
      expect(container.innerHTML).toBe('');
    });

    it('should show the landing choices when no mode is requested', () => {
      render(<RemoteAssignmentsPage />);
      expect(screen.getByRole('heading', { name: 'Remote Assignments' })).toBeTruthy();
      expect(screen.getByTestId('remote-assignments-landing')).toBeTruthy();
    });

    it('should open the creation wizard directly when the url requests create mode', () => {
      mocks.search = { mode: 'create' };
      render(<RemoteAssignmentsPage />);
      expect(screen.getByRole('heading', { name: 'Create Remote Assignments' })).toBeTruthy();
      expect(screen.getByTestId('bulk-wizard')).toBeTruthy();
    });

    it('should open the deletion view directly when the url requests delete mode', () => {
      mocks.search = { mode: 'delete' };
      render(<RemoteAssignmentsPage />);
      expect(screen.getByRole('heading', { name: 'Delete Remote Assignments' })).toBeTruthy();
      expect(screen.getByTestId('delete-assignments')).toBeTruthy();
    });

    it('should mount a fresh wizard when the tutorial driving it ends, so nothing it ticked joins a real batch', () => {
      mocks.search = { mode: 'create' };
      mocks.store.activeWalkthrough = 'BULK_REMOTE_ASSIGNMENTS';
      const { rerender } = render(<RemoteAssignmentsPage />);
      const duringTutorial = screen.getByTestId('bulk-wizard');
      mocks.store.activeWalkthrough = null;
      rerender(<RemoteAssignmentsPage />);
      expect(screen.getByTestId('bulk-wizard')).not.toBe(duringTutorial);
    });

    it('should keep a half-assembled batch while another tutorial runs, which never touches this wizard', () => {
      mocks.search = { mode: 'create' };
      const { rerender } = render(<RemoteAssignmentsPage />);
      const beforeTutorial = screen.getByTestId('bulk-wizard');
      mocks.store.activeWalkthrough = 'WELCOME';
      rerender(<RemoteAssignmentsPage />);
      expect(screen.getByTestId('bulk-wizard')).toBe(beforeTutorial);
    });

    it('should mount a fresh deletion view when the group changes, so nothing selected in one is deleted from another', () => {
      mocks.search = { mode: 'delete' };
      const { rerender } = render(<RemoteAssignmentsPage />);
      const firstGroupView = screen.getByTestId('delete-assignments');
      mocks.store.currentGroup = { ...createGroup(), id: 'group-2' };
      rerender(<RemoteAssignmentsPage />);
      expect(screen.getByTestId('delete-assignments')).not.toBe(firstGroupView);
    });

    it('should follow a later change of the url mode, so navigating from the sidebar resets the view', () => {
      mocks.search = { mode: 'create' };
      const { rerender } = render(<RemoteAssignmentsPage />);
      mocks.search = {};
      rerender(<RemoteAssignmentsPage />);
      expect(screen.getByTestId('remote-assignments-landing')).toBeTruthy();
    });

    it('should ask for the creation wizard in the url when the create card is clicked, so the screen has one record', () => {
      render(<RemoteAssignmentsPage />);
      fireEvent.click(screen.getByTestId('remote-assignments-create'));
      expect(mocks.navigate).toHaveBeenCalledWith({ search: { mode: 'create' }, to: '/group/remote-assignments' });
    });

    it('should ask for the deletion view when the delete card is activated with Enter', () => {
      render(<RemoteAssignmentsPage />);
      fireEvent.keyDown(screen.getByTestId('remote-assignments-delete'), { key: 'Enter' });
      expect(mocks.navigate).toHaveBeenCalledWith({ search: { mode: 'delete' }, to: '/group/remote-assignments' });
    });

    it('should activate a card with the space bar, as a native button would', () => {
      render(<RemoteAssignmentsPage />);
      fireEvent.keyDown(screen.getByTestId('remote-assignments-create'), { key: ' ' });
      expect(mocks.navigate).toHaveBeenCalledWith({ search: { mode: 'create' }, to: '/group/remote-assignments' });
    });

    it('should ignore other keys on a card, so tabbing past it does not trigger it', () => {
      render(<RemoteAssignmentsPage />);
      fireEvent.keyDown(screen.getByTestId('remote-assignments-create'), { key: 'Tab' });
      expect(mocks.navigate).not.toHaveBeenCalled();
      expect(screen.getByTestId('remote-assignments-landing')).toBeTruthy();
    });

    it('should offer the wizard only the instruments the group may administer, as id and title', () => {
      mocks.search = { mode: 'create' };
      mocks.instrumentInfo = [
        { details: { title: 'Allowed' }, id: 'instrument-1', kind: 'FORM' },
        { details: { title: 'Not in group' }, id: 'instrument-2', kind: 'FORM' }
      ];
      render(<RemoteAssignmentsPage />);
      expect(wizardProps()).toMatchObject({ instruments: [{ id: 'instrument-1', title: 'Allowed' }] });
    });

    it('should not offer the wizard a file instrument the group may administer, since the gateway cannot deliver its uploads', () => {
      mocks.search = { mode: 'create' };
      mocks.group = { accessibleInstrumentIds: ['instrument-1', 'instrument-2'] };
      mocks.instrumentInfo = [
        { details: { title: 'Allowed' }, id: 'instrument-1', kind: 'FORM' },
        { details: { title: 'File Upload' }, id: 'instrument-2', kind: 'FILE' }
      ];
      render(<RemoteAssignmentsPage />);
      expect(wizardProps()).toMatchObject({ instruments: [{ id: 'instrument-1', title: 'Allowed' }] });
    });

    it("should offer the wizard the group's instruments as the API has them, not as a copy in the store has them", () => {
      mocks.search = { mode: 'create' };
      mocks.store.currentGroup = { ...createGroup(), accessibleInstrumentIds: ['instrument-2'] };
      mocks.instrumentInfo = [
        { details: { title: 'Allowed' }, id: 'instrument-1', kind: 'FORM' },
        { details: { title: 'Not in group' }, id: 'instrument-2', kind: 'FORM' }
      ];
      render(<RemoteAssignmentsPage />);
      expect(wizardProps()).toMatchObject({ instruments: [{ id: 'instrument-1', title: 'Allowed' }] });
    });

    it('should offer the wizard no instruments while the instrument list is still loading', () => {
      mocks.search = { mode: 'create' };
      render(<RemoteAssignmentsPage />);
      expect(wizardProps()).toMatchObject({ instruments: [] });
    });

    it('should offer the wizard no instruments while the group is still loading, rather than every instrument', () => {
      mocks.search = { mode: 'create' };
      mocks.group = undefined;
      mocks.instrumentInfo = [{ details: { title: 'Allowed' }, id: 'instrument-1', kind: 'FORM' }];
      render(<RemoteAssignmentsPage />);
      expect(wizardProps()).toMatchObject({ instruments: [] });
    });

    it.each([
      ['America/Toronto', '2026-01-07'],
      ['Asia/Tokyo', '2026-01-08']
    ])('should prefill the wizard expiry from the day it is in %s', (timeZone, defaultExpiresAt) => {
      vi.stubEnv('TZ', timeZone);
      mocks.search = { mode: 'create' };
      render(<RemoteAssignmentsPage />);
      expect(wizardProps()).toMatchObject({
        defaultExpiresAt,
        groupId: 'group-1',
        groupName: 'Group One'
      });
    });

    it('should fall back to a display length of nine for the wizard when the group sets none', () => {
      mocks.search = { mode: 'create' };
      render(<RemoteAssignmentsPage />);
      expect(wizardProps()).toMatchObject({ subjectIdDisplayLength: 9 });
    });

    it('should pass the group display length to the wizard when the group sets one', () => {
      mocks.search = { mode: 'create' };
      mocks.store.currentGroup = createGroup(5);
      render(<RemoteAssignmentsPage />);
      expect(wizardProps()).toMatchObject({ subjectIdDisplayLength: 5 });
    });

    it('should fall back to a display length of nine for the deletion view when the group sets none', () => {
      mocks.search = { mode: 'delete' };
      render(<RemoteAssignmentsPage />);
      expect(deleteProps()).toEqual({ groupId: 'group-1', subjectIdDisplayLength: 9 });
    });

    it('should pass the group display length to the deletion view when the group sets one', () => {
      mocks.search = { mode: 'delete' };
      mocks.store.currentGroup = createGroup(5);
      render(<RemoteAssignmentsPage />);
      expect(deleteProps()).toEqual({ groupId: 'group-1', subjectIdDisplayLength: 5 });
    });
  });

  describe('beforeLoad', () => {
    const runGuard = (setupState: { isBulkRemoteAssignmentsEnabled: boolean }) => {
      return beforeLoad({ context: { queryClient: { ensureQueryData: () => Promise.resolve(setupState) } } });
    };

    it('should redirect to the dashboard when the gateway is not deployed', async () => {
      mocks.config.setup.isGatewayEnabled = false;
      await expect(runGuard({ isBulkRemoteAssignmentsEnabled: true })).rejects.toMatchObject({
        options: { to: '/dashboard' }
      });
    });

    it('should redirect to the dashboard when an administrator has turned bulk assignments off', async () => {
      await expect(runGuard({ isBulkRemoteAssignmentsEnabled: false })).rejects.toMatchObject({
        options: { to: '/dashboard' }
      });
    });

    it('should allow the page when the gateway is deployed and bulk assignments are on', async () => {
      await expect(runGuard({ isBulkRemoteAssignmentsEnabled: true })).resolves.toBeUndefined();
    });

    it('should deny a user who cannot read the current group the page, since the page reads the group', async () => {
      mocks.store.currentUser = { ability: { rulesFor: () => [] } };
      await expect(runGuard({ isBulkRemoteAssignmentsEnabled: true })).rejects.toThrow(GroupAccessDeniedError);
    });
  });

  describe('loader', () => {
    it('should prefetch the setup state, so the wizard has its default expiry ready', () => {
      const ensureQueryData = vi.fn(() => Promise.resolve());
      runLoader(ensureQueryData);
      expect(ensureQueryData).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['setup-state'] }));
    });

    it('should prefetch the subjects of the current group', () => {
      const ensureQueryData = vi.fn(() => Promise.resolve());
      runLoader(ensureQueryData);
      expect(ensureQueryData).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: ['subjects', 'group-1', undefined] })
      );
    });

    it('should prefetch subjects without a group when none is selected', () => {
      mocks.store.currentGroup = null;
      const ensureQueryData = vi.fn(() => Promise.resolve());
      runLoader(ensureQueryData);
      expect(ensureQueryData).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: ['subjects', undefined, undefined] })
      );
    });
  });

  describe('validateSearch', () => {
    it.each(['create', 'delete'] as const)('should keep the %s mode', (mode) => {
      expect(validateSearch({ mode })).toEqual({ mode });
    });

    it('should drop an unknown mode, so a mistyped link lands on the choices', () => {
      expect(validateSearch({ mode: 'edit' })).toEqual({ mode: undefined });
    });
  });
});
