import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNavItems } from '../useNavItems';

import type { NavItem } from '../useNavItems';

import '@/services/i18n';

const mocks = vi.hoisted(() => {
  const can = vi.fn((_action: string, _subject: string) => true);
  const rulesFor = vi.fn((_action: string, _subject: string): { conditions?: object }[] => [{}]);
  const store: {
    currentGroup: null | { id: string; settings: { sessionInstrumentId?: string } };
    currentSession: null | { subjectId: string };
    currentUser: unknown;
  } = {
    currentGroup: { id: 'group-1', settings: {} },
    currentSession: null,
    currentUser: { ability: { can, rulesFor } }
  };
  return {
    can,
    config: { setup: { isGatewayEnabled: true } },
    rulesFor,
    setupState: { isBulkRemoteAssignmentsEnabled: true, isExperimentalFeaturesEnabled: false, isMailEnabled: false },
    store
  };
});

const rootRoute = createRootRoute();
const router = createRouter({
  history: createMemoryHistory(),
  routeTree: rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/datahub/subjects/$subjectId/table' })
  ])
});

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useRouter: () => router
}));

vi.mock('@/config', () => ({ config: mocks.config }));

vi.mock('@/store', () => ({
  useAppStore: vi.fn((selector) => selector(mocks.store))
}));

vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({ data: mocks.setupState })
}));

/** Every reachable url, including those nested inside a collapsible group. */
const navUrls = () => {
  const collect = (items: NavItem[]): (string | undefined)[] => {
    return items.flatMap((item) => [item.url, ...collect(item.children ?? [])]);
  };
  return collect(renderHook(() => useNavItems()).result.current.flat());
};

const navLabels = () => {
  return renderHook(() => useNavItems())
    .result.current.flat()
    .map((item) => item.label);
};

const navItemAt = (url: string) => {
  return renderHook(() => useNavItems())
    .result.current.flat()
    .find((item) => item.url === url);
};

describe('useNavItems', () => {
  beforeEach(() => {
    // There are no vitest setup files in this repo, so RTL never auto-unmounts between tests.
    cleanup();
    vi.clearAllMocks();
    mocks.can.mockReturnValue(true);
    mocks.rulesFor.mockReturnValue([{}]);
    mocks.config.setup.isGatewayEnabled = true;
    mocks.setupState.isMailEnabled = false;
    mocks.setupState.isBulkRemoteAssignmentsEnabled = true;
    mocks.setupState.isExperimentalFeaturesEnabled = false;
    mocks.store.currentGroup = { id: 'group-1', settings: {} };
    mocks.store.currentSession = null;
    mocks.store.currentUser = { ability: { can: mocks.can, rulesFor: mocks.rulesFor } };
  });

  it('should offer remote assignment when the gateway is deployed', () => {
    expect(navUrls()).toContain('/session/remote-assignment');
  });

  // Assignments are served through the gateway, and the API only loads AssignmentsModule when
  // GATEWAY_ENABLED, so an instance without it must not advertise a page that cannot work.
  it('should omit remote assignment when the gateway is not deployed', () => {
    mocks.config.setup.isGatewayEnabled = false;
    expect(navUrls()).not.toContain('/session/remote-assignment');
  });

  it('should omit remote assignment when the user cannot create one', () => {
    mocks.can.mockImplementation((action, subject) => !(action === 'create' && subject === 'Assignment'));
    expect(navUrls()).not.toContain('/session/remote-assignment');
  });

  it('should offer email templates when mail is configured and the gateway is deployed', () => {
    mocks.setupState.isMailEnabled = true;
    expect(navUrls()).toContain('/group/email-templates');
  });

  // The templates are only ever used to email a remote assignment link, and the endpoint that sends
  // that mail lives in the gateway-gated AssignmentsModule.
  it('should omit email templates when the gateway is not deployed, even with mail configured', () => {
    mocks.setupState.isMailEnabled = true;
    mocks.config.setup.isGatewayEnabled = false;
    expect(navUrls()).not.toContain('/group/email-templates');
  });

  it('should group the group-scoped pages under a single parent', () => {
    expect(navLabels()).toContain('Group Actions');
  });

  // The datahub is a parent over its views rather than a link of its own, so the subject listing is
  // reachable only as a child and the group itself carries no url to navigate to.
  const datahubItem = () => {
    return renderHook(() => useNavItems())
      .result.current.flat()
      .find((item) => item.label === 'Data Hub');
  };

  it('should nest both views under the data hub parent, which is itself not a destination', () => {
    const datahub = datahubItem();
    expect(datahub?.url).toBeUndefined();
    expect(datahub?.children?.map((child) => child.url)).toStrictEqual(['/datahub/subjects', '/datahub/instruments']);
  });

  // The two halves are gated independently, so a user who may read records but not the instrument
  // catalog still gets a working menu rather than an empty group or no datahub at all.
  it('should offer the subject view alone to a user who cannot read instruments', () => {
    mocks.can.mockImplementation((action, subject) => !(action === 'read' && subject === 'Instrument'));
    expect(datahubItem()?.children?.map((child) => child.url)).toStrictEqual(['/datahub/subjects']);
  });

  it('should omit the data hub entirely when the user cannot read both subjects and records', () => {
    mocks.can.mockImplementation((action, subject) => !(action === 'read' && subject === 'InstrumentRecord'));
    expect(navLabels()).not.toContain('Data Hub');
    expect(navUrls()).not.toContain('/datahub/subjects');
  });

  it('should offer bulk remote assignments to a user holding the abilities that page needs', () => {
    expect(navUrls()).toContain('/group/remote-assignments');
  });

  it('should omit bulk remote assignments when the gateway is not deployed', () => {
    mocks.config.setup.isGatewayEnabled = false;
    expect(navUrls()).not.toContain('/group/remote-assignments');
  });

  it('should omit bulk remote assignments when the user cannot create an assignment', () => {
    mocks.can.mockImplementation((action, subject) => !(action === 'create' && subject === 'Assignment'));
    expect(navUrls()).not.toContain('/group/remote-assignments');
  });

  // Each child is gated on its own requirements: losing assignment-create must not take the
  // existing manage-group link down with it.
  it('should keep manage group available to a user who cannot create assignments', () => {
    mocks.can.mockImplementation((action, subject) => !(action === 'create' && subject === 'Assignment'));
    expect(navUrls()).toContain('/group/manage');
    expect(navUrls()).not.toContain('/group/remote-assignments');
  });

  // With the instance toggle off, the group links must stay exactly where they were, so an
  // instance that never enables this sees no change to its menu at all.
  it('should leave the group links flat and hide the bulk page when the toggle is off', () => {
    mocks.setupState.isBulkRemoteAssignmentsEnabled = false;
    expect(navUrls()).toContain('/group/manage');
    expect(navUrls()).not.toContain('/group/remote-assignments');
    expect(navLabels()).not.toContain('Group Actions');
  });

  it('should keep email templates flat and reachable when the toggle is off', () => {
    mocks.setupState.isBulkRemoteAssignmentsEnabled = false;
    mocks.setupState.isMailEnabled = true;
    expect(navUrls()).toContain('/group/email-templates');
    expect(navLabels()).not.toContain('Group Actions');
  });

  // An admin holds `manage all`, so the group links are gated on having a group rather than on the
  // permission level. An admin assigned to one sees exactly what a group manager sees.
  it('should offer the group actions to an admin who is assigned to a group', () => {
    mocks.can.mockReturnValue(true);
    expect(navLabels()).toContain('Group Actions');
    expect(navUrls()).toContain('/group/manage');
    expect(navUrls()).toContain('/group/remote-assignments');
  });

  it('should offer no group actions to a user with no current group, whatever their permissions', () => {
    mocks.store.currentGroup = null;
    expect(navLabels()).not.toContain('Group Actions');
    expect(navUrls()).not.toContain('/group/remote-assignments');
    mocks.store.currentGroup = { id: 'group-1', settings: {} };
  });

  it('should still render the group when only bulk assignments is available', () => {
    mocks.can.mockImplementation((action, subject) => !(action === 'manage' && subject === 'Group'));
    expect(navUrls()).toContain('/group/remote-assignments');
    expect(navUrls()).not.toContain('/group/manage');
    expect(navLabels()).toContain('Group Actions');
  });

  it('should omit the upload page unless experimental features are enabled', () => {
    expect(navUrls()).not.toContain('/upload');
  });

  it('should offer the upload page when experimental features are enabled', () => {
    mocks.setupState.isExperimentalFeaturesEnabled = true;
    expect(navUrls()).toContain('/upload');
  });

  // The API refuses what is created outside the groups the rule is for, once a form has been filled in.
  describe('for a user who may create sessions and records in one of their groups only', () => {
    beforeEach(() => {
      mocks.setupState.isExperimentalFeaturesEnabled = true;
      mocks.rulesFor.mockImplementation((action) => {
        return action === 'create' ? [{ conditions: { groupId: { in: ['group-1'] } } }] : [{}];
      });
    });

    const createUrls = ['/session/start-session', '/instruments/accessible-instruments', '/upload'];

    it('should offer the pages that create them in that group', () => {
      expect(navUrls()).toEqual(expect.arrayContaining(createUrls));
    });

    it.each([{ id: 'group-2', settings: {} }, null])(
      'should omit those pages in another group and in none',
      (currentGroup) => {
        mocks.store.currentGroup = currentGroup;
        expect(navUrls().filter((url) => createUrls.includes(url!))).toEqual([]);
      }
    );

    it('should omit those pages as soon as the user switches to another group', () => {
      const { rerender, result } = renderHook(() => useNavItems());
      mocks.store.currentGroup = { id: 'group-2', settings: {} };
      rerender();
      expect(result.current.flat().filter(({ url }) => createUrls.includes(url!))).toEqual([]);
    });
  });

  it("should omit starting a session from a user who may not create the record of the group's session instrument", () => {
    mocks.store.currentGroup = { id: 'group-1', settings: { sessionInstrumentId: 'form-1' } };
    mocks.rulesFor.mockImplementation((_action, subject) => (subject === 'InstrumentRecord' ? [] : [{}]));
    expect(navUrls()).not.toContain('/session/start-session');
  });

  it('should offer the permission sets beside the users to an administrator', () => {
    const urls = navUrls();
    expect(urls.indexOf('/admin/permission-sets')).toBe(urls.indexOf('/admin/users') + 1);
  });

  const adminPanel = () => {
    return renderHook(() => useNavItems())
      .result.current.flat()
      .find((item) => item.label === 'Admin Panel');
  };

  it('should open the admin panel with the audit logs, ahead of the access, instruments and instance groups', () => {
    expect(adminPanel()?.children?.map((child) => child.label)).toStrictEqual([
      'Audit Logs',
      'Access',
      'Instruments',
      'Instance'
    ]);
  });

  describe('in Spanish', () => {
    beforeEach(() => {
      act(() => i18n.changeLanguage('es'));
    });

    afterEach(() => {
      act(() => i18n.changeLanguage('en'));
    });

    // The admin nav is written as inline `t()` strings rather than namespace keys, where a missing
    // Spanish entry would render in English without any error.
    it('should name the admin panel, its groups and its pages in Spanish', () => {
      const panel = renderHook(() => useNavItems())
        .result.current.flat()
        .find((item) => item.label === 'Panel de administración');
      expect(panel?.children?.map((child) => child.label)).toStrictEqual([
        'Registros de auditoría',
        'Acceso',
        'Instrumentos',
        'Instancia'
      ]);
      const instance = panel?.children?.find((child) => child.label === 'Instancia');
      expect(instance?.children?.find((child) => child.url === '/admin/settings')?.label).toBe('Configuración');
      const branding = instance?.children?.find((child) => child.label === 'Imagen de marca');
      expect(branding?.children?.map((child) => child.label)).toStrictEqual(['Página de inicio de sesión']);
    });
  });

  // The audit logs record activity on every entity, not only access changes, so they sit beside the
  // groups rather than inside one, one click from the panel.
  it('should link the audit logs directly from the admin panel rather than from inside a group', () => {
    const auditLogs = adminPanel()?.children?.[0];
    expect(auditLogs?.url).toBe('/admin/audit/logs');
    expect(auditLogs?.children).toBeUndefined();
  });

  it('should gather the pages that decide who can do what under access', () => {
    const access = adminPanel()?.children?.find((child) => child.label === 'Access');
    expect(access?.children?.map((child) => child.url)).toStrictEqual([
      '/admin/groups',
      '/admin/users',
      '/admin/permission-sets'
    ]);
  });

  // Both views of the instruments page are one route told apart by its search, so each link has to
  // carry its view or both would open the same table.
  it('should gather the instrument views and the repositories under instruments', () => {
    const instruments = adminPanel()?.children?.find((child) => child.label === 'Instruments');
    expect(instruments?.children?.map(({ search, url }) => ({ search, url }))).toStrictEqual([
      { search: { view: 'forms' }, url: '/admin/instruments' },
      { search: { view: 'series' }, url: '/admin/instruments' },
      { search: undefined, url: '/admin/instrument-repos' }
    ]);
  });

  // The mail server is a tab of the settings page, so it has no link of its own.
  it('should gather the instance-wide configuration pages under instance', () => {
    const instance = adminPanel()?.children?.find((child) => child.label === 'Instance');
    expect(instance?.children?.map((child) => child.label)).toStrictEqual(['Settings', 'Branding']);
  });

  // Branding carries no url of its own: an item with children renders as a collapsible group, so a
  // url on it would never be reachable.
  it('should open branding as a group listing the pages it brands, rather than as a link', () => {
    const instance = adminPanel()?.children?.find((child) => child.label === 'Instance');
    const branding = instance?.children?.find((child) => child.label === 'Branding');
    expect(branding?.url).toBeUndefined();
    expect(branding?.children?.map(({ label, url }) => ({ label, url }))).toStrictEqual([
      { label: 'Login Page', url: '/admin/branding/login-page' }
    ]);
  });

  it('should leave no admin page at the top level of the sidebar, so admin links never mix with clinical ones', () => {
    const topLevelUrls = renderHook(() => useNavItems())
      .result.current.flat()
      .map((item) => item.url);
    expect(topLevelUrls.filter((url) => url?.startsWith('/admin/'))).toStrictEqual([]);
  });

  it('should hide the permission sets from anyone short of an administrator', () => {
    mocks.can.mockImplementation((action, subject) => !(action === 'manage' && subject === 'all'));
    expect(navUrls()).not.toContain('/admin/permission-sets');
  });

  // Only an account with no base permission level can lack `read Group`, and each of these pages
  // reads the current group from the API, so it would only meet the API's refusal.
  it('should hide every page that reads the current group from a user who cannot read groups', () => {
    mocks.rulesFor.mockReturnValue([]);
    const urls = navUrls();
    for (const url of [
      '/dashboard',
      '/session/start-session',
      '/instruments/accessible-instruments',
      '/session/remote-assignment',
      '/group/remote-assignments'
    ]) {
      expect(urls).not.toContain(url);
    }
  });

  it('should keep the pages that do not read the group for a user who cannot read groups', () => {
    mocks.rulesFor.mockReturnValue([]);
    expect(navUrls()).toContain('/datahub/subjects');
  });

  it('should offer those pages to a user who cannot read groups while no group is selected, since they then read none', () => {
    mocks.rulesFor.mockImplementation((_action, subject) => (subject === 'Group' ? [] : [{}]));
    mocks.store.currentGroup = null;
    expect(navUrls()).toContain('/session/start-session');
  });

  it('should offer no navigation to a user without any permissions', () => {
    mocks.can.mockReturnValue(false);
    mocks.rulesFor.mockReturnValue([]);
    expect(renderHook(() => useNavItems()).result.current).toEqual([]);
  });

  it('should offer no navigation before a user is logged in', () => {
    mocks.store.currentUser = null;
    expect(renderHook(() => useNavItems()).result.current).toEqual([]);
  });

  it('should only allow starting a session while none is in progress', () => {
    expect(navItemAt('/session/start-session')?.disabled).toBe(false);
    expect(navItemAt('/instruments/accessible-instruments')?.disabled).toBe(true);
    expect(navItemAt('/session/remote-assignment')?.disabled).toBe(true);
  });

  it('should enable the session pages and link to the subject once a session is in progress', () => {
    mocks.store.currentSession = { subjectId: 'subject-1' };
    expect(navItemAt('/session/start-session')?.disabled).toBe(true);
    expect(navItemAt('/instruments/accessible-instruments')?.disabled).toBe(false);
    expect(navItemAt('/datahub/subjects/subject-1/table')?.disabled).toBe(false);
  });

  it.each(['PEPP$2024/001', 'PEPP$P#12', 'PEPP$12?', 'PEPP$A%41', '$Lab$001', 'Équipe$001'])(
    'should link to subject %s at the pathname the router then reports, so the item reads as active there',
    async (subjectId) => {
      mocks.store.currentSession = { subjectId };
      const url = navUrls().find((url) => url?.endsWith('/table'));
      await router.navigate({ to: url });
      expect(router.state.location.pathname).toBe(url);
      expect(router.state.matches.at(-1)?.params).toEqual({ subjectId });
    }
  );
});
