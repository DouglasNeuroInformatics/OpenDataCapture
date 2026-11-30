import type { PropsWithChildren } from 'react';

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import type { Group } from '@opendatacapture/schemas/group';
import type { InstrumentRepo } from '@opendatacapture/schemas/instrument-repo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GROUPS_QUERY_KEY, groupsQueryOptions } from '@/hooks/useGroupsQuery';
import { INSTRUMENT_REPOS_QUERY_KEY, instrumentReposQueryOptions } from '@/hooks/useInstrumentReposQuery';
import { Route } from '@/routes/_app/admin/groups/index';

import '@/services/i18n';

type MutateOptions = { onSuccess?: () => void };

const mocks = vi.hoisted(() => ({
  archiveGroup: vi.fn(),
  groups: [] as Group[],
  patch: vi.fn(),
  repos: [] as InstrumentRepo[],
  unarchiveGroup: vi.fn()
}));

vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: { tableColorMode: 'tags' } }) }));
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return { ...actual, default: { isAxiosError: actual.isAxiosError, patch: mocks.patch } };
});
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to }: PropsWithChildren<{ to: string }>) => <a href={to}>{children}</a>
}));
vi.mock('@/hooks/useArchiveGroupMutation', () => ({
  useArchiveGroupMutation: () => ({ mutate: mocks.archiveGroup })
}));
vi.mock('@/hooks/useUnarchiveGroupMutation', () => ({
  useUnarchiveGroupMutation: () => ({ mutate: mocks.unarchiveGroup })
}));
vi.mock('@/hooks/useGroupsQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useGroupsQuery')>()),
  useGroupsQuery: () => ({ data: mocks.groups })
}));
vi.mock('@/hooks/useInstrumentReposQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useInstrumentReposQuery')>()),
  useInstrumentReposQuery: () => ({ data: mocks.repos })
}));

const groupFixture = (overrides: Partial<Group> = {}): Group => ({
  accessibleInstrumentIds: [],
  createdAt: new Date('2026-01-01'),
  id: 'group-1',
  instrumentRepoIds: [],
  name: 'Depression Clinic',
  settings: { defaultIdentificationMethod: 'CUSTOM_ID', subjectIdDisplayLength: null },
  subjectIds: [],
  type: 'CLINICAL',
  updatedAt: new Date('2026-01-02'),
  userIds: [],
  ...overrides
});

const repoFixture = (overrides: Partial<InstrumentRepo> = {}): InstrumentRepo => ({
  createdAt: new Date('2026-01-01'),
  groupIds: [],
  id: 'repo-1',
  instrumentIds: ['instrument-1', 'instrument-2'],
  name: 'Core Instruments',
  owner: 'DouglasNeuroinformatics',
  repoName: 'core-instruments',
  updatedAt: new Date('2026-01-02'),
  url: 'https://github.com/DouglasNeuroinformatics/core-instruments',
  ...overrides
});

const serverError = (data: unknown) => {
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    config: { headers: new AxiosHeaders() },
    data,
    headers: {},
    status: 400,
    statusText: 'Bad Request'
  });
};

const renderPage = (queryClient = new QueryClient()) => {
  const Component = Route.options.component!;
  render(
    <QueryClientProvider client={queryClient}>
      <Component />
    </QueryClientProvider>
  );
  return queryClient;
};

const rows = () => screen.getAllByTestId('data-table-row');

const headerButton = (name: string) => within(screen.getByTestId('data-table-head')).getByText(name).closest('button')!;

const openSheet = (rowIndex = 0) => {
  fireEvent.doubleClick(rows()[rowIndex]!);
  return screen.getByRole('dialog');
};

const repoCheckbox = (name: string) => {
  const repoRow = screen.getByText(name).closest<HTMLElement>('div.rounded-md')!;
  return within(repoRow).getByRole('checkbox');
};

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

const lastNotification = () => useNotificationsStore.getState().notifications.at(-1);

/** Gives the closing sheet an exit animation, so Radix keeps it mounted after the selection clears. */
const animateSheetExit = () => {
  const style = document.createElement('style');
  style.textContent = '[role="dialog"][data-state="closed"] { animation-name: exit; }';
  document.head.append(style);
  return () => style.remove();
};

describe('Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useNotificationsStore.setState({ notifications: [] });
    mocks.groups = [groupFixture()];
    mocks.repos = [];
    mocks.archiveGroup.mockImplementation((_variables: unknown, options?: MutateOptions) => options?.onSuccess?.());
    mocks.unarchiveGroup.mockImplementation((_variables: unknown, options?: MutateOptions) => options?.onSuccess?.());
    mocks.patch.mockImplementation((_url: string, body: { instrumentRepoIds: string[] }) => {
      return Promise.resolve({ data: { ...groupFixture(), instrumentRepoIds: body.instrumentRepoIds } });
    });
  });

  afterEach(cleanup);

  it('should sort the groups by name, then by type, as each header is clicked', () => {
    mocks.groups = [
      groupFixture({ id: 'b', name: 'Beta', type: 'RESEARCH' }),
      groupFixture({ id: 'a', name: 'Alpha', type: 'CLINICAL' })
    ];
    renderPage();
    fireEvent.click(headerButton('Group Name'));
    expect(rows()[0]!.textContent).toContain('Alpha');
    fireEvent.click(headerButton('Group Name'));
    expect(rows()[0]!.textContent).toContain('Beta');
    fireEvent.click(headerButton('Group Type'));
    expect(rows()[0]!.textContent).toContain('Alpha');
  });

  it('should list archived groups first on the first sort by status, and active ones first on the second', () => {
    mocks.groups = [
      groupFixture({ id: 'a', name: 'Alpha' }),
      groupFixture({ archivedAt: new Date('2026-03-04T12:00:00.000Z'), id: 'b', name: 'Beta' })
    ];
    renderPage();
    fireEvent.click(headerButton('Status'));
    expect(rows()[0]!.textContent).toContain('Beta');
    fireEvent.click(headerButton('Status'));
    expect(rows()[0]!.textContent).toContain('Alpha');
  });

  it('should prefetch the groups and the instrument repositories, so the sheet never suspends', async () => {
    const queryClient = new QueryClient();
    const ensureQueryData = vi.spyOn(queryClient, 'ensureQueryData').mockResolvedValue([]);
    const { loader } = Route.options;
    if (typeof loader !== 'function') {
      throw new Error('Expected the route to define its loader as a function');
    }
    await loader({ context: { queryClient } } as Parameters<typeof loader>[0]);
    expect(ensureQueryData.mock.calls.map(([options]) => options.queryKey)).toEqual([
      groupsQueryOptions().queryKey,
      instrumentReposQueryOptions().queryKey
    ]);
  });

  it.each([
    ['CLINICAL', 'Clinical'],
    ['RESEARCH', 'Research']
  ] as const)('should translate the %s group type into its display name', (type, label) => {
    mocks.groups = [groupFixture({ type })];
    renderPage();
    expect(within(rows()[0]!).getByText(label)).toBeTruthy();
  });

  it.each([
    ['CLINICAL', '#2563eb'],
    ['RESEARCH', '#7c3aed']
  ] as const)('should tag a %s group with its own color', (type, fill) => {
    mocks.groups = [groupFixture({ type })];
    renderPage();
    const dot = within(within(rows()[0]!).getByTestId('group-cell-type')).getByTestId('color-tag-dot');
    expect(dot.style.backgroundColor).toBe(fill);
  });

  it('should highlight only the row that was clicked', () => {
    mocks.groups = [groupFixture(), groupFixture({ id: 'group-2', name: 'Psychosis Lab' })];
    renderPage();
    fireEvent.click(rows()[1]!);
    const selected = rows().map((row) => row.querySelector('[data-row-selected]')!.getAttribute('data-row-selected'));
    expect(selected).toEqual(['false', 'true']);
  });

  it('should link to the page for adding a group', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Add Group' }).getAttribute('href')).toBe('/admin/groups/create');
  });

  it('should open the group sheet on a double click', () => {
    renderPage();
    expect(within(openSheet()).getByText('Depression Clinic')).toBeTruthy();
  });

  it('should open the group sheet from the manage action', () => {
    renderPage();
    fireEvent.keyDown(within(rows()[0]!).getByTestId('row-actions-trigger'), { key: 'Enter' });
    fireEvent.click(within(screen.getByTestId('row-actions-dropdown')).getByRole('menuitem', { name: 'Manage' }));
    expect(within(screen.getByRole('dialog')).getByText('Depression Clinic')).toBeTruthy();
  });

  it('should explain how to add a repository when none exist', () => {
    renderPage();
    openSheet();
    expect(screen.getByText('No instrument repositories available. Add one from the admin menu.')).toBeTruthy();
  });

  it('should list each repository with the number of instruments it provides', () => {
    mocks.repos = [repoFixture()];
    renderPage();
    const sheet = openSheet();
    expect(within(sheet).getByText('Core Instruments').nextElementSibling!.textContent).toBe('(2 instruments)');
  });

  it('should use the singular for a repository that provides one instrument', () => {
    mocks.repos = [repoFixture({ instrumentIds: ['instrument-1'] })];
    renderPage();
    const sheet = openSheet();
    expect(within(sheet).getByText('Core Instruments').nextElementSibling!.textContent).toBe('(1 instrument)');
  });

  it('should check the repositories the group already has access to', () => {
    mocks.groups = [groupFixture({ instrumentRepoIds: ['repo-2'] })];
    mocks.repos = [repoFixture(), repoFixture({ id: 'repo-2', name: 'Extra Instruments' })];
    renderPage();
    openSheet();
    expect(repoCheckbox('Core Instruments').getAttribute('aria-checked')).toBe('false');
    expect(repoCheckbox('Extra Instruments').getAttribute('aria-checked')).toBe('true');
  });

  it('should save a newly checked repository alongside the ones already granted', async () => {
    mocks.groups = [groupFixture({ instrumentRepoIds: ['repo-2'] })];
    mocks.repos = [repoFixture(), repoFixture({ id: 'repo-2', name: 'Extra Instruments' })];
    renderPage();
    openSheet();
    fireEvent.click(repoCheckbox('Core Instruments'));
    save();
    await waitFor(() => {
      expect(mocks.patch).toHaveBeenCalledWith(
        '/v1/groups/group-1',
        { instrumentRepoIds: ['repo-2', 'repo-1'] },
        { meta: { disableDefaultErrorNotification: true } }
      );
    });
  });

  it('should revoke a repository that is unchecked before saving', async () => {
    mocks.groups = [groupFixture({ instrumentRepoIds: ['repo-1'] })];
    mocks.repos = [repoFixture()];
    renderPage();
    openSheet();
    fireEvent.click(repoCheckbox('Core Instruments'));
    save();
    await waitFor(() => {
      expect(mocks.patch).toHaveBeenCalledWith('/v1/groups/group-1', { instrumentRepoIds: [] }, expect.anything());
    });
  });

  it('should close the sheet and confirm success once the repositories are saved', async () => {
    renderPage();
    openSheet();
    save();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(lastNotification()).toMatchObject({ type: 'success' });
  });

  it('should refetch the groups and repositories after a save, since both record the assignment', async () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries');
    renderPage(queryClient);
    openSheet();
    save();
    await waitFor(() => expect(invalidateQueries).toHaveBeenCalledTimes(2));
    expect(invalidateQueries.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      [GROUPS_QUERY_KEY],
      [INSTRUMENT_REPOS_QUERY_KEY]
    ]);
  });

  it('should show the server message and keep the sheet open when a save fails', async () => {
    mocks.patch.mockRejectedValue(serverError({ message: 'Repository is archived' }));
    renderPage();
    openSheet();
    save();
    await waitFor(() => expect(lastNotification()).toMatchObject({ message: 'Repository is archived', type: 'error' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('should fall back to a generic message when a failed save carries none', async () => {
    mocks.patch.mockRejectedValue(new Error('Network down'));
    renderPage();
    openSheet();
    save();
    await waitFor(() => {
      expect(lastNotification()).toMatchObject({ message: 'Failed to update group repositories', type: 'error' });
    });
  });

  it('should mark a group that is not archived as active', () => {
    renderPage();
    expect(within(rows()[0]!).getByTestId('group-status-active').textContent).toBe('Active');
  });

  it('should mark an archived group with the date it was archived, so an admin can tell it apart', () => {
    mocks.groups = [groupFixture({ archivedAt: new Date('2026-03-04T12:00:00.000Z') })];
    renderPage();
    expect(within(rows()[0]!).getByTestId('group-status-archived').textContent).toBe('Archived on Mar 4, 2026');
  });

  it('should ask for confirmation before archiving a group', () => {
    renderPage();
    openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(screen.getByText('Are you absolutely sure?')).toBeTruthy();
    expect(mocks.archiveGroup).not.toHaveBeenCalled();
  });

  it('should archive the group and close the sheet once the archive is confirmed', async () => {
    renderPage();
    openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    fireEvent.click(screen.getByTestId('confirm-archive-group'));
    expect(mocks.archiveGroup).toHaveBeenCalledWith({ id: 'group-1' }, expect.anything());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('should keep the group and return to the sheet when archiving is declined', async () => {
    renderPage();
    openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    await waitFor(() => expect(screen.queryByText('Are you absolutely sure?')).toBeNull());
    expect(mocks.archiveGroup).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('should offer to unarchive an archived group in place of archiving it again', () => {
    mocks.groups = [groupFixture({ archivedAt: new Date('2026-03-04T12:00:00.000Z') })];
    renderPage();
    const sheet = openSheet();
    expect(within(sheet).getByRole('button', { name: 'Unarchive' })).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: 'Archive' })).toBeNull();
  });

  it('should unarchive the group and close the sheet once it is restored', async () => {
    mocks.groups = [groupFixture({ archivedAt: new Date('2026-03-04T12:00:00.000Z') })];
    renderPage();
    openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Unarchive' }));
    expect(mocks.unarchiveGroup).toHaveBeenCalledWith({ id: 'group-1' }, expect.anything());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('should close the sheet when it is dismissed', async () => {
    renderPage();
    fireEvent.keyDown(openSheet(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('should ignore a save from a sheet that is already closing, rather than crash on the cleared selection', () => {
    const removeStyle = animateSheetExit();
    const uncaughtErrors: unknown[] = [];
    const collectError = (event: ErrorEvent) => uncaughtErrors.push(event.error);
    window.addEventListener('error', collectError);
    try {
      renderPage();
      fireEvent.keyDown(openSheet(), { key: 'Escape' });
      save();
      expect(uncaughtErrors).toEqual([]);
      expect(mocks.patch).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('error', collectError);
      removeStyle();
    }
  });

  it('should close the confirmation of an archive it ignores, so the next sheet does not open on it', () => {
    const removeStyle = animateSheetExit();
    try {
      renderPage();
      fireEvent.keyDown(openSheet(), { key: 'Escape' });
      fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
      fireEvent.click(screen.getByTestId('confirm-archive-group'));
      const confirmation = screen.getByText('Are you absolutely sure?').closest('[role="dialog"]')!;
      expect(confirmation.getAttribute('data-state')).toBe('closed');
    } finally {
      removeStyle();
    }
  });

  it('should ignore an archive confirmed from a sheet that is already closing, rather than crash on the cleared selection', () => {
    const removeStyle = animateSheetExit();
    const uncaughtErrors: unknown[] = [];
    const collectError = (event: ErrorEvent) => uncaughtErrors.push(event.error);
    window.addEventListener('error', collectError);
    try {
      renderPage();
      fireEvent.keyDown(openSheet(), { key: 'Escape' });
      fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
      fireEvent.click(screen.getByTestId('confirm-archive-group'));
      expect(uncaughtErrors).toEqual([]);
      expect(mocks.archiveGroup).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('error', collectError);
      removeStyle();
    }
  });
});
