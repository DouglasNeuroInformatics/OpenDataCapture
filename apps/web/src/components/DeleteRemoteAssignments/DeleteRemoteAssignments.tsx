import React, { useMemo, useState } from 'react';

import { Button, Card, Checkbox, Dialog } from '@douglasneuroinformatics/libui/components';
import { useTheme, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Assignment } from '@opendatacapture/schemas/assignment';
import type { UnilingualInstrumentInfo } from '@opendatacapture/schemas/instrument';
import { removeSubjectIdScope } from '@opendatacapture/subject-utils';

import { ColorTagCell } from '@/components/ColorTagCell';
import { DataTable } from '@/components/DataTable';
import { SortableHeader } from '@/components/SortableHeader';
import { TruncatedCell } from '@/components/TruncatedCell';
import { useAssignmentsQuery } from '@/hooks/useAssignmentsQuery';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { useDeleteBulkAssignmentsMutation } from '@/hooks/useDeleteBulkAssignmentsMutation';
import { useInstrumentInfoQuery } from '@/hooks/useInstrumentInfoQuery';
import { getExpiryDay } from '@/utils/assignment-expiry';
import { resolveTheme } from '@/utils/chart-theme';
import { getAssignmentStatusColor } from '@/utils/tag-colors';

type AssignmentRow = {
  createdAt: string;
  expiresAt: string;
  id: string;
  instrument: string;
  status: 'EXPIRED' | 'OUTSTANDING';
  subject: string;
};

const StatusCell = ({ status }: { status: 'EXPIRED' | 'OUTSTANDING' }) => {
  const { t } = useTranslation();
  const [theme] = useTheme();
  const labels = {
    EXPIRED: t({ en: 'Expired', es: 'Expirado', fr: 'Expiré' }),
    OUTSTANDING: t({ en: 'Outstanding', es: 'Pendiente', fr: 'En attente' })
  };
  return (
    <ColorTagCell
      color={getAssignmentStatusColor(status, resolveTheme(theme))}
      data-testid="assignment-status"
      label={labels[status]}
    />
  );
};

export type DeleteRemoteAssignmentsProps = {
  groupId: string;
  subjectIdDisplayLength: number;
};

export const DeleteRemoteAssignments = ({ groupId, subjectIdDisplayLength }: DeleteRemoteAssignmentsProps) => {
  const { t } = useTranslation();
  const { formatISODate } = useDateFormatters();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const assignmentsQuery = useAssignmentsQuery({ params: { groupId } });
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const deleteMutation = useDeleteBulkAssignmentsMutation();

  const rows = useMemo<AssignmentRow[]>(() => {
    const instrumentMap = new Map<string, UnilingualInstrumentInfo>(
      (instrumentInfoQuery.data ?? []).map((info) => [info.id, info])
    );
    const deletableAssignments = (assignmentsQuery.data ?? []).filter(
      (a): a is Assignment & { status: 'EXPIRED' | 'OUTSTANDING' } => {
        // One that expired after part of a series was submitted has records, so the API keeps it.
        return a.status === 'OUTSTANDING' || (a.status === 'EXPIRED' && !a.recordsDate);
      }
    );
    return deletableAssignments.map((assignment) => ({
      createdAt: formatISODate(assignment.createdAt),
      expiresAt: getExpiryDay(assignment),
      id: assignment.id,
      instrument: instrumentMap.get(assignment.instrumentId)?.details.title ?? assignment.instrumentId,
      status: assignment.status,
      subject: removeSubjectIdScope(assignment.subjectId).slice(0, subjectIdDisplayLength)
    }));
  }, [assignmentsQuery.data, formatISODate, instrumentInfoQuery.data, subjectIdDisplayLength]);

  const toggle = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const toggleFiltered = (filteredRows: AssignmentRow[]) => {
    const allSelected = filteredRows.length > 0 && filteredRows.every((row) => selectedIds.has(row.id));
    const next = new Set(selectedIds);
    for (const row of filteredRows) {
      if (allSelected) {
        next.delete(row.id);
      } else {
        next.add(row.id);
      }
    }
    setSelectedIds(next);
  };

  const handleDelete = () => {
    deleteMutation.mutate(
      { ids: [...selectedIds] },
      {
        onSuccess({ failedIds }) {
          setSelectedIds(new Set(failedIds));
          setIsConfirmOpen(false);
        }
      }
    );
  };

  return (
    <Card className="overflow-hidden" data-testid="delete-remote-assignments">
      <div className="flex flex-col gap-3 px-6 py-4">
        <div className="flex flex-col gap-1.5">
          <Card.Title className="text-lg">
            {t({ en: 'Delete Assignments', es: 'Eliminar tareas', fr: 'Supprimer des tâches' })}
          </Card.Title>
          <Card.Description>
            {t({
              en: 'Select outstanding or expired assignments to delete. An assignment with submitted answers that have been imported is kept.',
              es: 'Seleccione las tareas pendientes o expiradas para eliminar. Una tarea cuyas respuestas enviadas ya se importaron se conserva.',
              fr: 'Sélectionnez les tâches en attente ou expirées à supprimer. Une tâche dont les réponses envoyées ont été importées est conservée.'
            })}
          </Card.Description>
        </div>

        {rows.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm italic">
            {t({
              en: 'No assignments in this group can be deleted.',
              es: 'Ninguna tarea de este grupo se puede eliminar.',
              fr: 'Aucune tâche de ce groupe ne peut être supprimée.'
            })}
          </p>
        ) : (
          <DataTable
            columns={[
              {
                cell: ({ row }) => (
                  <Checkbox
                    aria-label={row.original.subject}
                    checked={selectedIds.has(row.original.id)}
                    data-testid={`delete-select-assignment-${row.original.id}`}
                    onCheckedChange={() => toggle(row.original.id)}
                  />
                ),
                enableSorting: false,
                header: ({ table }) => {
                  const filteredRows = table.getFilteredRowModel().rows.map((row) => row.original);
                  const allFilteredSelected =
                    filteredRows.length > 0 && filteredRows.every((row) => selectedIds.has(row.id));
                  return (
                    <Checkbox
                      aria-label={t({
                        en: 'Select All Shown',
                        es: 'Seleccionar todo lo mostrado',
                        fr: 'Tout sélectionner'
                      })}
                      checked={allFilteredSelected}
                      data-testid="delete-select-all-assignments"
                      onCheckedChange={() => toggleFiltered(filteredRows)}
                    />
                  );
                },
                id: 'select',
                size: 40
              },
              {
                accessorKey: 'subject',
                header: ({ column }) => <SortableHeader column={column} label={t('datahub.index.table.subject')} />,
                id: 'subject',
                minSize: 100
              },
              {
                accessorKey: 'instrument',
                cell: ({ getValue }) => {
                  const value = getValue<string>();
                  return (
                    <span className="block truncate" title={value}>
                      {value}
                    </span>
                  );
                },
                header: ({ column }) => (
                  <SortableHeader
                    column={column}
                    label={t({ en: 'Instrument', es: 'Instrumento', fr: 'Instrument' })}
                  />
                ),
                id: 'instrument',
                minSize: 200
              },
              {
                accessorKey: 'createdAt',
                cell: ({ getValue }) => <TruncatedCell title={getValue<string>()} value={getValue<string>()} />,
                header: ({ column }) => (
                  <SortableHeader column={column} label={t({ en: 'Assigned', es: 'Asignado', fr: 'Attribué' })} />
                ),
                id: 'createdAt',
                // An ISO date and the sort icon beside the longest translated header, on one line.
                size: 130
              },
              {
                accessorKey: 'expiresAt',
                cell: ({ getValue }) => <TruncatedCell title={getValue<string>()} value={getValue<string>()} />,
                header: ({ column }) => (
                  <SortableHeader column={column} label={t({ en: 'Expires', es: 'Expira', fr: 'Expire' })} />
                ),
                id: 'expiresAt',
                // An ISO date and the sort icon beside the longest translated header, on one line.
                size: 130
              },
              {
                accessorKey: 'status',
                cell: ({ getValue }) => <StatusCell status={getValue<'EXPIRED' | 'OUTSTANDING'>()} />,
                header: ({ column }) => (
                  <SortableHeader column={column} label={t({ en: 'Status', es: 'Estado', fr: 'Statut' })} />
                ),
                id: 'status',
                size: 140
              }
            ]}
            data={rows}
            // Every column but the subject and the instrument has a width of its own, so those two,
            // which identify an assignment, share the rest.
            initialState={{ columnPinning: { left: ['select'], right: ['createdAt', 'expiresAt', 'status'] } }}
            tableName={`delete-remote-assignments-${groupId}`}
            onRowClick={(row) => toggle(row.id)}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t px-6 py-3">
        {rows.length > 0 && (
          <Button
            data-testid="delete-selected-assignments"
            disabled={selectedIds.size === 0}
            type="button"
            variant="danger"
            onClick={() => setIsConfirmOpen(true)}
          >
            {t({ en: 'Delete Selected', es: 'Eliminar selección', fr: 'Supprimer la sélection' })}
            {selectedIds.size > 0 && ` (${selectedIds.size})`}
          </Button>
        )}
      </div>

      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <Dialog.Content>
          <Dialog.Header>
            <Dialog.Title>
              {t({ en: 'Delete Assignments', es: 'Eliminar tareas', fr: 'Supprimer des tâches' })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: `Delete ${selectedIds.size} assignment${selectedIds.size === 1 ? '' : 's'}? This cannot be undone.`,
                es: `¿Eliminar ${selectedIds.size} tarea${selectedIds.size === 1 ? '' : 's'}? Esta acción no se puede deshacer.`,
                fr: `Supprimer ${selectedIds.size} tâche${selectedIds.size === 1 ? '' : 's'} ? Cette action est irréversible.`
              })}
            </Dialog.Description>
          </Dialog.Header>
          <Dialog.Footer>
            <Button type="button" variant="outline" onClick={() => setIsConfirmOpen(false)}>
              {t({ en: 'Cancel', es: 'Cancelar', fr: 'Annuler' })}
            </Button>
            <Button
              data-testid="confirm-delete-assignments"
              disabled={deleteMutation.isPending}
              type="button"
              variant="danger"
              onClick={handleDelete}
            >
              {deleteMutation.isPending
                ? t({ en: 'Deleting…', es: 'Eliminando…', fr: 'Suppression…' })
                : t({ en: 'Delete', es: 'Eliminar', fr: 'Supprimer' })}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>
    </Card>
  );
};
