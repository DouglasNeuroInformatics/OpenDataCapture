import { useState } from 'react';
import type { ComponentProps } from 'react';

import type { Permissions } from '@opendatacapture/schemas/core';
import type { PermissionSetSummary } from '@opendatacapture/schemas/permission-set';
import type { User } from '@opendatacapture/schemas/user';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UserPermissionsEditor } from '@/components/UserPermissionsEditor/UserPermissionsEditor';
import type { PermissionSource } from '@/components/UserPermissionsEditor/UserPermissionsEditor';
import type { PermissionDraft } from '@/utils/permissions';

import '@/services/i18n';

vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: { tableColorMode: 'tags' } }) }));

const onPermissionsChange = vi.fn();
const onDraftsChange = vi.fn();
const onPermissionSetIdChange = vi.fn();
const onSourceChange = vi.fn();

const PERMISSION_SETS: PermissionSetSummary[] = [
  {
    createdAt: new Date('2026-01-01'),
    holderCount: 3,
    id: 'set-1',
    name: 'Research Assistant',
    rules: [
      { action: 'read', scope: 'HOLDER_GROUPS', subject: 'Subject' },
      { action: 'read', scope: 'ALL_GROUPS', subject: 'Instrument' }
    ],
    updatedAt: new Date('2026-01-01')
  },
  {
    createdAt: new Date('2026-01-01'),
    holderCount: 0,
    id: 'set-2',
    name: 'Coordinator',
    rules: [{ action: 'create', scope: 'HOLDER_GROUPS', subject: 'Session' }],
    updatedAt: new Date('2026-01-01')
  }
];

const Editor = ({
  groups,
  highlightIncomplete,
  permissionSets = PERMISSION_SETS,
  user
}: Pick<ComponentProps<typeof UserPermissionsEditor>, 'groups' | 'highlightIncomplete' | 'user'> & {
  permissionSets?: PermissionSetSummary[];
}) => {
  const [permissions, setPermissions] = useState<Permissions>(user.additionalPermissions);
  const [drafts, setDrafts] = useState<PermissionDraft[]>([
    { scope: user.groupIds.length === 1 ? user.groupIds[0] : undefined }
  ]);
  const [source, setSource] = useState<PermissionSource>(user.permissionSetId ? 'permissionSet' : 'custom');
  const [permissionSetId, setPermissionSetId] = useState(user.permissionSetId ?? undefined);
  return (
    <UserPermissionsEditor
      drafts={drafts}
      groups={groups}
      highlightIncomplete={highlightIncomplete}
      permissions={permissions}
      permissionSetId={permissionSetId}
      permissionSets={permissionSets}
      source={source}
      user={user}
      onDraftsChange={(drafts) => {
        setDrafts(drafts);
        onDraftsChange(drafts);
      }}
      onPermissionsChange={(permissions) => {
        setPermissions(permissions);
        onPermissionsChange(permissions);
      }}
      onPermissionSetIdChange={(permissionSetId) => {
        setPermissionSetId(permissionSetId);
        onPermissionSetIdChange(permissionSetId);
      }}
      onSourceChange={(source) => {
        setSource(source);
        onSourceChange(source);
      }}
    />
  );
};

/** Radix tabs activate on a primary-button mouse down, which happy-dom passes through. */
const chooseSource = (source: PermissionSource) => {
  fireEvent.mouseDown(screen.getByTestId(`user-permissions-source-${source}`), { button: 0, ctrlKey: false });
};

const choosePermissionSet = (id: string) => {
  fireEvent.keyDown(screen.getByTestId('permission-set-select-trigger'), { key: 'Enter' });
  fireEvent.click(screen.getByTestId(`permission-set-select-item-${id}`));
};

/** Opens one of the add-row selects from the keyboard, since happy-dom dispatches no pointer capture. */
const choose = (field: 'action' | 'scope' | 'subject', value: string, rowIndex = 0) => {
  fireEvent.keyDown(screen.getAllByTestId(`${field}-select-trigger`)[rowIndex]!, { key: 'Enter' });
  fireEvent.click(screen.getByTestId(`${field}-select-item-${value}`));
};

const groups = [
  { id: 'group-1', name: 'Group One' },
  { id: 'group-2', name: 'Group Two' }
];

const user: User = {
  additionalPermissions: [
    { action: 'read', groupId: 'group-1', subject: 'Subject' },
    { action: 'create', groupId: null, subject: 'Instrument' }
  ],
  basePermissionLevel: 'STANDARD',
  createdAt: new Date('2026-01-01'),
  firstName: 'Jane',
  groupIds: ['group-1'],
  id: 'user-1',
  lastName: 'Doe',
  updatedAt: new Date('2026-01-01'),
  username: 'jane.doe'
};

describe('UserPermissionsEditor', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('should list every grant, naming the group a scoped one is confined to', () => {
    render(<Editor groups={groups} user={user} />);
    expect(screen.getAllByTestId('user-permission-row')).toHaveLength(2);
    expect(screen.getByText('Group One')).toBeTruthy();
  });

  it('should mark an unscoped grant as applying to all groups', () => {
    render(<Editor groups={groups} user={user} />);
    expect(screen.getByText('All Groups')).toBeTruthy();
  });

  it('should say that a change waits for the next sign-in, since permissions are frozen into the token', () => {
    render(<Editor groups={groups} user={user} />);
    expect(screen.getByTestId('user-permissions-signin-note')).toBeTruthy();
  });

  it('should stage removal without saving', () => {
    render(<Editor groups={groups} user={user} />);
    fireEvent.click(screen.getAllByTestId('user-permission-remove')[0]!);
    expect(onPermissionsChange).toHaveBeenCalledWith([{ action: 'create', groupId: null, subject: 'Instrument' }]);
  });

  it('should still offer the add row when the user holds no grants', () => {
    render(<Editor groups={groups} user={{ ...user, additionalPermissions: [] }} />);
    expect(screen.queryAllByTestId('user-permission-row')).toHaveLength(0);
    expect(screen.getByTestId('add-permission-row')).toBeTruthy();
  });

  it('should offer no scope until a resource that takes one is chosen', () => {
    render(<Editor groups={groups} user={user} />);
    expect(screen.getByTestId('add-permission-row')).toBeTruthy();
    expect(screen.queryByTestId('scope-select-trigger')).toBeNull();
  });

  it('should add an empty row without committing any permission', () => {
    render(<Editor groups={groups} user={user} />);
    const addButton = screen.getByRole('button', { name: 'Add Permission' });
    fireEvent.click(addButton);
    expect(screen.getAllByTestId('add-permission-row')).toHaveLength(2);
    expect(onPermissionsChange).not.toHaveBeenCalled();
  });

  it('should stage a complete row without requiring the plus button', () => {
    render(<Editor groups={groups} user={user} />);
    choose('action', 'read');
    choose('subject', 'User');
    expect(onDraftsChange.mock.lastCall?.[0]).toEqual([{ action: 'read', scope: 'group-1', subject: 'User' }]);
    expect(onPermissionsChange).not.toHaveBeenCalled();
  });

  it('should stage the group chosen as the scope, so a grant can be confined to any group the user belongs to', () => {
    render(<Editor groups={groups} user={{ ...user, groupIds: ['group-1', 'group-2'] }} />);
    choose('action', 'read');
    choose('subject', 'Subject');
    choose('scope', 'group-2');
    expect(onDraftsChange.mock.lastCall?.[0]).toEqual([{ action: 'read', scope: 'group-2', subject: 'Subject' }]);
  });

  it('should offer as a scope only the groups the user belongs to, since a grant elsewhere would be refused', () => {
    const groupsWithOther = [...groups, { id: 'group-3', name: 'Group Three' }];
    render(<Editor groups={groupsWithOther} user={{ ...user, groupIds: ['group-1', 'group-2'] }} />);
    choose('action', 'read');
    choose('subject', 'Subject');
    fireEvent.keyDown(screen.getByTestId('scope-select-trigger'), { key: 'Enter' });
    expect(screen.getByTestId('scope-select-item-group-1')).toBeTruthy();
    expect(screen.getByTestId('scope-select-item-group-2')).toBeTruthy();
    expect(screen.queryByTestId('scope-select-item-group-3')).toBeNull();
  });

  it('should offer no scope for a resource that cannot be confined to a group', () => {
    render(<Editor groups={groups} user={user} />);
    choose('action', 'create');
    choose('subject', 'Instrument');
    expect(screen.queryByTestId('scope-select-trigger')).toBeNull();
    expect(onDraftsChange.mock.lastCall?.[0]).toMatchObject([{ action: 'create', subject: 'Instrument' }]);
  });

  it('should leave the other drafts untouched when one row changes', () => {
    render(<Editor groups={groups} user={user} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add Permission' }));
    choose('action', 'read', 1);
    expect(onDraftsChange.mock.lastCall?.[0]).toEqual([{ scope: 'group-1' }, { action: 'read', scope: 'group-1' }]);
  });

  it('should show the raw group id for a grant scoped to a group it cannot name, so the grant is still identifiable', () => {
    render(
      <Editor
        groups={groups}
        user={{ ...user, additionalPermissions: [{ action: 'read', groupId: 'group-9', subject: 'Subject' }] }}
      />
    );
    expect(screen.getByTestId('user-permission-scope').textContent).toBe('group-9');
  });

  it('should tag a grant across all groups with an amber dot, so its wider reach stands out', () => {
    render(
      <Editor
        groups={groups}
        user={{ ...user, additionalPermissions: [{ action: 'read', groupId: null, subject: 'Subject' }] }}
      />
    );
    const scope = within(screen.getByTestId('user-permission-scope'));
    expect(scope.getByTestId('color-tag-dot').style.backgroundColor).toBe('#d97706');
  });

  it('should remove a draft without changing existing grants', () => {
    render(<Editor groups={groups} user={user} />);
    fireEvent.click(screen.getByTestId('permission-draft-remove'));
    expect(screen.queryAllByTestId('add-permission-row')).toHaveLength(0);
    expect(onPermissionsChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Add Permission' }));
    expect(screen.getAllByTestId('add-permission-row')).toHaveLength(1);
  });

  it('should flag a started but unfinished row once a save has been refused', () => {
    render(<Editor highlightIncomplete groups={groups} user={{ ...user, groupIds: ['group-1', 'group-2'] }} />);
    expect(screen.queryByTestId('permission-drafts-incomplete')).toBeNull();
    choose('action', 'read');
    choose('subject', 'Subject');
    expect(screen.getByTestId('add-permission-row').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByTestId('permission-drafts-incomplete')).toBeTruthy();
  });

  it('should not flag an unfinished row before any save is attempted', () => {
    render(<Editor groups={groups} user={{ ...user, groupIds: ['group-1', 'group-2'] }} />);
    choose('action', 'read');
    expect(screen.getByTestId('add-permission-row').getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByTestId('permission-drafts-incomplete')).toBeNull();
  });

  describe('a grant stored before it stopped being grantable', () => {
    const holder: User = {
      ...user,
      additionalPermissions: [...user.additionalPermissions, { action: 'update', groupId: null, subject: 'User' }]
    };

    it('should be marked as having no effect, with a note saying it will be removed', () => {
      render(<Editor groups={groups} user={holder} />);
      expect(screen.getAllByTestId('user-permission-ineffective')).toHaveLength(1);
      expect(screen.getByTestId('user-permissions-ineffective-note')).toBeTruthy();
    });

    it('should preserve other grants while staging removal', () => {
      render(<Editor groups={groups} user={holder} />);
      fireEvent.click(screen.getAllByTestId('user-permission-remove')[0]!);
      expect(onPermissionsChange.mock.lastCall?.[0]).toEqual([
        { action: 'create', groupId: null, subject: 'Instrument' },
        { action: 'update', groupId: null, subject: 'User' }
      ]);
    });
  });

  it('should not mark or note anything when every grant has an effect', () => {
    render(<Editor groups={groups} user={user} />);
    expect(screen.queryByTestId('user-permission-ineffective')).toBeNull();
    expect(screen.queryByTestId('user-permissions-ineffective-note')).toBeNull();
  });

  it('should warn that Manage (All) on All makes the user an administrator', () => {
    render(<Editor groups={groups} user={user} />);
    choose('action', 'manage');
    expect(screen.queryByTestId('manage-all-warning')).toBeNull();
    choose('subject', 'all');
    expect(screen.getByTestId('manage-all-warning')).toBeTruthy();
  });

  it('should replace the editor with a notice for an administrator, who already holds everything', () => {
    render(<Editor groups={groups} user={{ ...user, basePermissionLevel: 'ADMIN' }} />);
    expect(screen.getByTestId('user-permissions-admin-notice')).toBeTruthy();
    expect(screen.queryByTestId('user-permissions-table')).toBeNull();
    expect(screen.queryByTestId('add-permission-row')).toBeNull();
    expect(screen.queryByTestId('user-permissions-source')).toBeNull();
    expect(screen.queryByTestId('code-execution-warning')).toBeNull();
  });

  it('should warn that instrument permissions can let their holder execute code, for custom grants and a set alike', () => {
    render(<Editor groups={groups} user={user} />);
    expect(screen.getByTestId('code-execution-warning')).toBeTruthy();
    chooseSource('permissionSet');
    expect(screen.getByTestId('code-execution-warning')).toBeTruthy();
  });

  describe('permission source', () => {
    const custom: User = { ...user, additionalPermissions: [] };

    it('should switch to choosing a permission set, hiding the custom grants', () => {
      render(<Editor groups={groups} user={custom} />);
      expect(screen.getByTestId('user-permissions-custom')).toBeTruthy();
      chooseSource('permissionSet');
      expect(onSourceChange).toHaveBeenCalledWith('permissionSet');
      expect(screen.queryByTestId('user-permissions-custom')).toBeNull();
      expect(screen.getByTestId('permission-set-select-trigger')).toBeTruthy();
    });

    it('should switch back to the custom grants', () => {
      render(<Editor groups={groups} user={{ ...custom, permissionSetId: 'set-1' }} />);
      chooseSource('custom');
      expect(onSourceChange).toHaveBeenCalledWith('custom');
      expect(screen.getByTestId('user-permissions-custom')).toBeTruthy();
    });

    it('should show what the chosen permission set grants, read-only', () => {
      render(<Editor groups={groups} user={custom} />);
      chooseSource('permissionSet');
      choosePermissionSet('set-1');
      expect(onPermissionSetIdChange).toHaveBeenCalledWith('set-1');
      expect(screen.getAllByTestId('permission-set-rule-row')).toHaveLength(2);
      expect(screen.queryByTestId('permission-set-rule-remove')).toBeNull();
    });

    it('should warn that saving with a set discards the custom grants the user holds', () => {
      render(<Editor groups={groups} user={user} />);
      chooseSource('permissionSet');
      expect(screen.getByTestId('user-permissions-discard-warning')).toBeTruthy();
    });

    it('should not warn about discarding grants for a user who holds none', () => {
      render(<Editor groups={groups} user={custom} />);
      chooseSource('permissionSet');
      expect(screen.queryByTestId('user-permissions-discard-warning')).toBeNull();
    });

    it('should say so when no permission set exists to choose from', () => {
      render(<Editor groups={groups} permissionSets={[]} user={custom} />);
      chooseSource('permissionSet');
      expect(screen.getByTestId('user-permission-set-none')).toBeTruthy();
      expect(screen.queryByTestId('permission-set-select-trigger')).toBeNull();
    });

    it('should flag a missing choice once a save has been refused', () => {
      render(<Editor highlightIncomplete groups={groups} user={custom} />);
      chooseSource('permissionSet');
      expect(screen.getByTestId('permission-set-required')).toBeTruthy();
      expect(screen.getByTestId('permission-set-select-trigger').getAttribute('aria-invalid')).toBe('true');
      choosePermissionSet('set-2');
      expect(screen.queryByTestId('permission-set-required')).toBeNull();
    });
  });
});
