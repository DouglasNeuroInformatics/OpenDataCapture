import React, { useState } from 'react';

import { snakeToCamelCase } from '@douglasneuroinformatics/libjs';
import { Button, Dialog, Heading, Tooltip } from '@douglasneuroinformatics/libui/components';
import { useTheme, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { User } from '@opendatacapture/schemas/user';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';

import { ColorTagCell } from '@/components/ColorTagCell';
import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { SortableHeader } from '@/components/SortableHeader';
import { useArchiveUserMutation } from '@/hooks/useArchiveUserMutation';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { groupsQueryOptions, useGroupsQuery } from '@/hooks/useGroupsQuery';
import { useUnarchiveUserMutation } from '@/hooks/useUnarchiveUserMutation';
import { usersQueryOptions, useUsersQuery } from '@/hooks/useUsersQuery';
import { useAppStore } from '@/store';
import { resolveTheme } from '@/utils/chart-theme';
import { getArchiveStatusColor } from '@/utils/tag-colors';

type ArchiveAction = { kind: 'archive'; user: User };

const RouteComponent = () => {
  const { t } = useTranslation();
  const { formatDate } = useDateFormatters();
  const [theme] = useTheme();
  const navigate = useNavigate();
  const usersQuery = useUsersQuery();
  const groupsQuery = useGroupsQuery();
  const archiveUserMutation = useArchiveUserMutation();
  const unarchiveUserMutation = useUnarchiveUserMutation();
  const currentUser = useAppStore((store) => store.currentUser);
  const [highlightedRowId, setHighlightedRowId] = useState<null | string>(null);
  const [pendingAction, setPendingAction] = useState<ArchiveAction | null>(null);

  const handleOpenUser = (user: User) => {
    setHighlightedRowId(user.id);
    void navigate({ params: { userId: user.id }, to: '/admin/users/$userId' });
  };

  const groupNamesById = new Map(groupsQuery.data.map((group) => [group.id, group.name]));
  const getGroupNames = (user: User) => {
    return user.groupIds.flatMap((groupId) => groupNamesById.get(groupId) ?? []).sort((a, b) => a.localeCompare(b));
  };

  return (
    <React.Fragment>
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t({
            en: 'Manage Users',
            es: 'Gestionar usuarios',
            fr: 'Gérer les utilisateurs'
          })}
        </Heading>
      </PageHeader>
      <DataTable
        columns={[
          {
            accessorKey: 'username',
            cell: (ctx) => {
              const user = ctx.row.original;
              return (
                <span className="flex items-center">
                  {user.username}
                  <span className="hidden" data-row-selected={highlightedRowId === user.id ? 'true' : 'false'} />
                </span>
              );
            },
            header: ({ column }) => <SortableHeader column={column} label={t('common.username')} />,
            // Each column's share of the width follows its minimum, which fits its English header.
            minSize: 120
          },
          {
            accessorKey: 'basePermissionLevel',
            cell: (ctx) => {
              const basePermissionLevel = ctx.getValue() as User['basePermissionLevel'];
              if (!basePermissionLevel) {
                return t({
                  en: 'None',
                  es: 'Ninguno',
                  fr: 'Aucun'
                });
              }
              return t(`common.${snakeToCamelCase(basePermissionLevel)}`);
            },
            header: ({ column }) => <SortableHeader column={column} label={t('common.basePermissionLevel')} />,
            minSize: 190
          },
          {
            accessorFn: (user) => getGroupNames(user).join(', '),
            cell: ({ row }) => {
              const [firstGroupName, ...otherGroupNames] = getGroupNames(row.original);
              if (!firstGroupName) {
                return <span data-testid="user-groups">{t({ en: 'None', es: 'Ninguno', fr: 'Aucun' })}</span>;
              }
              return (
                <Tooltip>
                  <Tooltip.Trigger
                    className="h-auto max-w-full p-0 font-normal hover:bg-transparent"
                    data-testid="user-groups"
                    size="sm"
                    variant="ghost"
                  >
                    <span className="truncate">
                      {otherGroupNames.length ? `${firstGroupName} +${otherGroupNames.length}` : firstGroupName}
                    </span>
                  </Tooltip.Trigger>
                  <Tooltip.Content>
                    <ul data-testid="user-groups-list">
                      {[firstGroupName, ...otherGroupNames].map((groupName) => (
                        <li key={groupName}>{groupName}</li>
                      ))}
                    </ul>
                  </Tooltip.Content>
                </Tooltip>
              );
            },
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Groups', es: 'Grupos', fr: 'Groupes' })} />
            ),
            id: 'groups'
          },
          {
            accessorFn: (user) => Boolean(user.disabled),
            cell: ({ row }) => (
              <span data-testid="user-login-status">
                {row.original.disabled
                  ? t({ en: 'Disabled', es: 'Desactivado', fr: 'Désactivé' })
                  : t({ en: 'Enabled', es: 'Activado', fr: 'Activé' })}
              </span>
            ),
            header: ({ column }) => (
              <SortableHeader
                column={column}
                label={t({ en: 'Enabled / Disabled', es: 'Activado / Desactivado', fr: 'Activé / Désactivé' })}
              />
            ),
            id: 'disabled',
            minSize: 170
          },
          {
            accessorKey: 'archivedAt',
            cell: (ctx) => {
              const user = ctx.row.original;
              if (user.archivedAt) {
                return (
                  <ColorTagCell
                    color={getArchiveStatusColor(true, resolveTheme(theme))}
                    data-testid="user-status-archived"
                    label={t({
                      en: `Archived on ${formatDate(new Date(user.archivedAt))}`,
                      es: `Archivado el ${formatDate(new Date(user.archivedAt))}`,
                      fr: `Archivé le ${formatDate(new Date(user.archivedAt))}`
                    })}
                  />
                );
              }
              return (
                <ColorTagCell
                  color={getArchiveStatusColor(false, resolveTheme(theme))}
                  data-testid="user-status-active"
                  label={t({ en: 'Active', es: 'Activo', fr: 'Actif' })}
                />
              );
            },
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Status', es: 'Estado', fr: 'Statut' })} />
            ),
            id: 'status'
          }
        ]}
        data={usersQuery.data}
        data-testid="admin-users-table"
        rowActions={[
          {
            label: t('common.manage'),
            onSelect: handleOpenUser
          },
          {
            disabled: (user) => user.username === currentUser?.username || Boolean(user.archivedAt),
            label: t({ en: 'Archive', es: 'Archivar', fr: 'Archiver' }),
            onSelect: (user) => setPendingAction({ kind: 'archive', user })
          },
          {
            disabled: (user) => !user.archivedAt,
            label: t({ en: 'Unarchive', es: 'Desarchivar', fr: 'Désarchiver' }),
            onSelect: (user) => unarchiveUserMutation.mutate({ id: user.id })
          }
        ]}
        tableName="admin-users"
        togglesComponent={() => (
          <Button variant="outline">
            <Link to="/admin/users/create">
              {t({
                en: 'Add User',
                es: 'Agregar usuario',
                fr: 'Ajouter un utilisateur'
              })}
            </Link>
          </Button>
        )}
        onRowClick={(user) => setHighlightedRowId(user.id)}
        onRowDoubleClick={handleOpenUser}
      />
      <Dialog open={pendingAction !== null} onOpenChange={() => setPendingAction(null)}>
        <Dialog.Content>
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: 'Are you absolutely sure?',
                es: '¿Está absolutamente seguro?',
                fr: 'Êtes-vous absolument sûr ?'
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: 'This will archive the account and prevent the user from signing in.',
                es: 'Esto archivará la cuenta e impedirá que el usuario inicie sesión.',
                fr: "Cela archivera le compte et empêchera l'utilisateur de se connecter."
              })}
            </Dialog.Description>
          </Dialog.Header>
          <Dialog.Footer>
            <Button
              className="min-w-16"
              data-testid="confirm-archive-user"
              type="button"
              variant="danger"
              onClick={() => {
                if (!pendingAction) {
                  return;
                }
                archiveUserMutation.mutate({ id: pendingAction.user.id }, { onSuccess: () => setPendingAction(null) });
              }}
            >
              {t('core.yes')}
            </Button>
            <Button className="min-w-16" type="button" variant="outline" onClick={() => setPendingAction(null)}>
              {t('core.no')}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>
    </React.Fragment>
  );
};

export const Route = createFileRoute('/_app/admin/users/')({
  component: RouteComponent,
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(usersQueryOptions()),
      context.queryClient.ensureQueryData(groupsQueryOptions())
    ]);
  }
});
