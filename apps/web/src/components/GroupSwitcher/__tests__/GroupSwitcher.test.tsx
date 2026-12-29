import type { PropsWithChildren } from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterContextProvider,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupSwitcher, useIsGroupSwitcherVisible } from '@/components/GroupSwitcher/GroupSwitcher';
import { GroupAccessDeniedError } from '@/utils/group-access';

import '@/services/i18n';

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), isAxiosError: vi.fn(() => false) }));
const store = vi.hoisted(() => ({
  changeGroup: vi.fn<(group: { id: string; name: string }) => void>(),
  currentGroup: null as null | { id: string; name: string },
  currentUser: null as null | {
    ability: { can: (action: string, subject: string) => boolean };
    groups: { id: string; name: string }[];
  },
  setStarredGroupId: vi.fn(),
  starredGroupId: null as null | string
}));

vi.mock('axios', () => ({ default: mockAxios }));

vi.mock('@/store', () => ({
  useAppStore: vi.fn((selector) => selector(store))
}));

const platformGroup = {
  accessibleInstrumentIds: [],
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  id: 'platform',
  instrumentRepoIds: [],
  name: 'Platform Group',
  settings: { defaultIdentificationMethod: 'CUSTOM_ID' },
  subjectIds: [],
  type: 'CLINICAL',
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  userIds: []
};

const Providers = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

const Wrapper = ({ children }: PropsWithChildren) => (
  <Providers>
    <RouterContextProvider router={createRouter({ history: createMemoryHistory(), routeTree: createRootRoute() })}>
      {children}
    </RouterContextProvider>
  </Providers>
);

const asUser = ({ groups, isAdmin }: { groups: { id: string; name: string }[]; isAdmin: boolean }) => ({
  ability: { can: (action: string, subject: string) => isAdmin && action === 'manage' && subject === 'all' },
  groups
});

describe('GroupSwitcher', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    vi.clearAllMocks();
    mockAxios.get.mockResolvedValue({ data: [platformGroup] });
  });

  afterEach(cleanup);

  it('should prompt an admin who belongs to no group to select one, so they can reach any group on the platform', async () => {
    store.currentGroup = null;
    store.currentUser = asUser({ groups: [], isAdmin: true });
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    expect((await screen.findByTestId('group-switcher')).textContent).toContain('Select a group');
  });

  it('should render nothing for a non-admin who belongs to no group, since there is nothing to switch to', () => {
    store.currentGroup = null;
    store.currentUser = asUser({ groups: [], isAdmin: false });
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    expect(screen.queryByTestId('group-switcher')).toBeNull();
  });

  it('should show the only group a non-admin belongs to as static text, since there is nothing to switch to', () => {
    const group = { id: 'own', name: 'Own Group' };
    store.currentGroup = group;
    store.currentUser = asUser({ groups: [group], isAdmin: false });
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    const switcher = screen.getByTestId('group-switcher');
    expect(switcher.tagName).toBe('DIV');
    expect(switcher.textContent).toContain('Own Group');
  });

  it('should offer a select to a non-admin with one group but none selected, so they can pick it', () => {
    store.currentGroup = null;
    store.currentUser = asUser({ groups: [{ id: 'own', name: 'Own Group' }], isAdmin: false });
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    expect(screen.getByTestId('group-switcher').textContent).toContain('Select a group');
  });

  it('should show the current group in the select when there are several to choose from', () => {
    const groups = [
      { id: 'a', name: 'Group A' },
      { id: 'b', name: 'Group B' }
    ];
    store.currentGroup = groups[1]!;
    store.currentUser = asUser({ groups, isAdmin: false });
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    expect(screen.getByTestId('group-switcher').textContent).toContain('Group B');
  });

  it('should change to the group chosen in the select', () => {
    const groups = [
      { id: 'a', name: 'Group A' },
      { id: 'b', name: 'Group B' }
    ];
    store.currentGroup = groups[0]!;
    store.currentUser = asUser({ groups, isAdmin: false });
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    fireEvent.click(screen.getByTestId('group-switcher'));
    fireEvent.click(screen.getByRole('option', { name: 'Group B' }));
    expect(store.changeGroup).toHaveBeenCalledWith(groups[1]);
  });

  // What a page may be used for depends on the group, and the page stays open while the group changes.
  it.each([
    { from: 'a', shown: 'Denied', to: 'b', why: 'closing one the user may not use there' },
    { from: 'b', shown: 'Page', to: 'a', why: 'opening one that the group before had denied' }
  ])(
    'should have the open page checked for the group switched to ($from to $to), $why',
    async ({ from, shown, to }) => {
      const groups = [
        { id: 'a', name: 'Group a' },
        { id: 'b', name: 'Group b' }
      ];
      store.currentGroup = groups.find(({ id }) => id === from)!;
      store.currentUser = asUser({ groups, isAdmin: false });
      store.changeGroup.mockImplementationOnce((group) => {
        store.currentGroup = group;
      });
      const rootRoute = createRootRoute({
        component: () => (
          <>
            <GroupSwitcher surface="sidebar" />
            <Outlet />
          </>
        )
      });
      const pageRoute = createRoute({
        beforeLoad: () => {
          if (store.currentGroup?.id === 'b') {
            throw new GroupAccessDeniedError();
          }
        },
        component: () => 'Page',
        errorComponent: () => 'Denied',
        getParentRoute: () => rootRoute,
        path: '/'
      });
      const router = createRouter({ history: createMemoryHistory(), routeTree: rootRoute.addChildren([pageRoute]) });
      await act(() => router.load());
      render(<RouterProvider router={router} />, { wrapper: Providers });

      fireEvent.click(screen.getByTestId('group-switcher'));
      fireEvent.click(screen.getByRole('option', { name: `Group ${to}` }));

      expect(await screen.findByText(shown)).toBeTruthy();
    }
  );

  it('should draw the drawer switcher light with dark variants, so it follows the theme the sidebar ignores', () => {
    const group = { id: 'own', name: 'Own Group' };
    store.currentGroup = group;
    store.currentUser = asUser({ groups: [group], isAdmin: false });
    render(<GroupSwitcher surface="drawer" />, { wrapper: Wrapper });
    const { classList } = screen.getByTestId('group-switcher');
    expect([classList.contains('bg-white'), classList.contains('dark:bg-slate-800')]).toEqual([true, true]);
  });

  it('should star the current group when it is not starred, so ODC opens it at the next login', () => {
    const groups = [
      { id: 'a', name: 'Group A' },
      { id: 'b', name: 'Group B' }
    ];
    store.currentGroup = groups[1]!;
    store.currentUser = asUser({ groups, isAdmin: false });
    store.starredGroupId = 'a';
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    const toggle = screen.getByTestId('starred-group-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(store.setStarredGroupId).toHaveBeenCalledWith('b');
  });

  it('should unstar the current group when it is already starred', () => {
    const groups = [
      { id: 'a', name: 'Group A' },
      { id: 'b', name: 'Group B' }
    ];
    store.currentGroup = groups[0]!;
    store.currentUser = asUser({ groups, isAdmin: false });
    store.starredGroupId = 'a';
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    const toggle = screen.getByTestId('starred-group-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(store.setStarredGroupId).toHaveBeenCalledWith(null);
  });

  it('should offer no star while no group is selected, since there is nothing to star', () => {
    store.currentGroup = null;
    store.currentUser = asUser({ groups: [{ id: 'own', name: 'Own Group' }], isAdmin: false });
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    expect(screen.queryByTestId('starred-group-toggle')).toBeNull();
  });

  it('should offer an admin no star on a group they do not belong to, since login restores only their own', async () => {
    store.currentGroup = platformGroup;
    store.currentUser = asUser({ groups: [{ id: 'own', name: 'Own Group' }], isAdmin: true });
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    expect((await screen.findByTestId('group-switcher')).textContent).toContain('Platform Group');
    expect(screen.queryByTestId('starred-group-toggle')).toBeNull();
  });

  it('should render nothing while signed out, since there is no user to switch groups for', () => {
    store.currentGroup = null;
    store.currentUser = null;
    render(<GroupSwitcher surface="sidebar" />, { wrapper: Wrapper });
    expect(screen.queryByTestId('group-switcher')).toBeNull();
  });

  it('should report the switcher as hidden when there is no group to switch to, so callers skip its chrome', () => {
    store.currentUser = asUser({ groups: [], isAdmin: false });
    const { result } = renderHook(() => useIsGroupSwitcherVisible(), { wrapper: Wrapper });
    expect(result.current).toBe(false);
  });

  it('should report the switcher as visible when the user has a group', () => {
    store.currentUser = asUser({ groups: [{ id: 'own', name: 'Own Group' }], isAdmin: false });
    const { result } = renderHook(() => useIsGroupSwitcherVisible(), { wrapper: Wrapper });
    expect(result.current).toBe(true);
  });
});
