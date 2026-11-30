import { Fragment, useState } from 'react';

import { Badge, Button, Dialog } from '@douglasneuroinformatics/libui/components';
import { useTheme, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { $InstrumentRepoSyncLogsSortBy } from '@opendatacapture/schemas/instrument-repo';
import type {
  InstrumentRepoSyncLog,
  InstrumentRepoSyncLogsSortBy,
  InstrumentRepoSyncStage
} from '@opendatacapture/schemas/instrument-repo';

import { ColorTagCell } from '@/components/ColorTagCell';
import { DataTable } from '@/components/DataTable';
import { SortableHeader } from '@/components/SortableHeader';
import { TruncatedCell } from '@/components/TruncatedCell';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { MIN_TABLE_BODY_HEIGHT, readServerSort } from '@/utils/data-table';
import { getSyncStatus } from '@/utils/instrument-repo-sync';
import type { InstrumentRepoSyncStatus } from '@/utils/instrument-repo-sync';
import { getSyncStatusColor } from '@/utils/tag-colors';

type InstrumentRepoSyncLogSort = {
  sortBy: InstrumentRepoSyncLogsSortBy;
  sortOrder: 'asc' | 'desc';
};

type InstrumentRepoSyncLogTableProps = {
  logs: InstrumentRepoSyncLog[];
  onPageChange: (page: number) => void;
  onSortChange: (sort: InstrumentRepoSyncLogSort) => void;
  pageCount: number;
  sort: InstrumentRepoSyncLogSort;
};

const InstrumentRepoSyncLogTable = ({
  logs,
  onPageChange,
  onSortChange,
  pageCount,
  sort
}: InstrumentRepoSyncLogTableProps) => {
  const { t } = useTranslation();
  const [theme] = useTheme();
  const { formatDate, formatDateTime } = useDateFormatters();
  const [logToView, setLogToView] = useState<InstrumentRepoSyncLog | null>(null);
  // In server mode the table mounts with no sorting state of its own, so the column it is ordered by
  // is told its direction, or it would read as unsorted.
  const sortOrderOf = (sortBy: InstrumentRepoSyncLogsSortBy) => (sort.sortBy === sortBy ? sort.sortOrder : undefined);

  const statusLabels = {
    FAILED: t({ en: 'Failed', es: 'Fallido', fr: 'Échec' }),
    PARTIAL: t({ en: 'Partial Success', es: 'Éxito parcial', fr: 'Succès partiel' }),
    SUCCESS: t({ en: 'Success', es: 'Éxito', fr: 'Succès' })
  } satisfies { [K in InstrumentRepoSyncStatus]: string };

  const actionLabels = {
    IMPORT: t({ en: 'Import', es: 'Importación', fr: 'Importation' }),
    SYNC: t({ en: 'Sync', es: 'Sincronización', fr: 'Synchronisation' })
  } satisfies { [K in InstrumentRepoSyncLog['action']]: string };

  const stageLabels = {
    BUNDLE: t({ en: 'Compile', es: 'Compilación', fr: 'Compilation' }),
    LOAD: t({ en: 'Load', es: 'Carga', fr: 'Chargement' })
  } satisfies { [K in InstrumentRepoSyncStage]: string };

  /**
   * `importedCount` is every instrument the repository provided; `createdCount` is how many of those
   * this run stored for the first time, so the remainder were already in the database. The split rides
   * in this one column because the table is already as wide as the page lets it be — two more columns
   * would take their room from the repository name, whose header cannot truncate.
   *
   * An entry that imported nothing reads as the bare total: a run that was refused outright, or whose
   * every instrument failed, records a `createdCount` of zero, and `0 (0 new)` would dress a row that
   * stored nothing as a split it does not have.
   */
  const describeImported = ({ createdCount, importedCount }: InstrumentRepoSyncLog) => {
    if (createdCount === null || createdCount === undefined || importedCount === 0) {
      return { title: String(importedCount), value: String(importedCount) };
    }
    const existingCount = importedCount - createdCount;
    return {
      title: t({
        en: `${importedCount} imported: ${createdCount} new, ${existingCount} already stored`,
        es: `${importedCount} importados: ${createdCount} nuevos, ${existingCount} ya almacenados`,
        fr: `${importedCount} importés : ${createdCount} nouveaux, ${existingCount} déjà stockés`
      }),
      value: t({
        en: `${importedCount} (${createdCount} new)`,
        es: `${importedCount} (${createdCount} nuevos)`,
        fr: `${importedCount} (${createdCount} nouv.)`
      })
    };
  };

  /** Which import or sync the dialog is showing, since the dialog is detached from its row. */
  const describeLog = (log: InstrumentRepoSyncLog) =>
    `${log.repoName} · ${actionLabels[log.action]} · ${log.createdAt.toLocaleString()}`;

  if (logs.length === 0) {
    // Not an empty DataTable: its own empty state is a fixed 288px tall, taller than five rows.
    return (
      <p
        className="bg-background text-muted-foreground flex min-h-60 items-center justify-center rounded-md border text-sm"
        data-testid="instrument-repo-sync-log"
      >
        {t({
          en: 'No imports or syncs recorded yet.',
          es: 'Aún no se han registrado importaciones ni sincronizaciones.',
          fr: "Aucun import ni synchronisation enregistré pour l'instant."
        })}
      </p>
    );
  }

  return (
    <Fragment>
      <div className={MIN_TABLE_BODY_HEIGHT} data-testid="instrument-repo-sync-log">
        <DataTable
          disableSearch
          columns={[
            {
              accessorKey: 'createdAt',
              cell: (ctx) => (
                // The day, with the moment on hover: the time does not fit beside the other columns at
                // the admin pages' width, and the rows already arrive in order.
                <TruncatedCell
                  title={formatDateTime(ctx.row.original.createdAt)}
                  value={formatDate(ctx.row.original.createdAt)}
                />
              ),
              header: ({ column }) => (
                <SortableHeader
                  column={column}
                  label={t({ en: 'Date', es: 'Fecha', fr: 'Date' })}
                  sortOrder={sortOrderOf('createdAt')}
                />
              ),
              size: 130,
              // The rows already arrive newest first, so the table's first toggle of its unsorted
              // column must go to ascending, or the first click would request what is on screen.
              sortDescFirst: false
            },
            {
              accessorKey: 'repoName',
              cell: (ctx) => (
                <TruncatedCell
                  data-testid="sync-log-repo-name"
                  title={ctx.row.original.repoName}
                  value={ctx.row.original.repoName}
                />
              ),
              header: ({ column }) => (
                <SortableHeader
                  column={column}
                  label={t({ en: 'Repository', es: 'Repositorio', fr: 'Dépôt' })}
                  sortOrder={sortOrderOf('repoName')}
                />
              ),
              // What the pinned columns leave it at the admin pages' 1280px width, so the log fits there.
              minSize: 90
            },
            {
              accessorKey: 'action',
              cell: (ctx) => {
                const label = actionLabels[ctx.row.original.action];
                return <TruncatedCell title={label} value={label} />;
              },
              header: ({ column }) => (
                <SortableHeader
                  column={column}
                  label={t({ en: 'Action', es: 'Acción', fr: 'Action' })}
                  sortOrder={sortOrderOf('action')}
                />
              ),
              size: 95
            },
            {
              accessorFn: getSyncStatus,
              cell: (ctx) => {
                const status = getSyncStatus(ctx.row.original);
                return (
                  <ColorTagCell
                    color={getSyncStatusColor(status, theme === 'dark' ? 'dark' : 'light')}
                    data-testid="sync-log-status"
                    label={statusLabels[status]}
                  />
                );
              },
              header: ({ column }) => (
                <SortableHeader
                  column={column}
                  label={t({ en: 'Status', es: 'Estado', fr: 'Statut' })}
                  sortOrder={sortOrderOf('status')}
                />
              ),
              id: 'status',
              size: 124
            },
            {
              accessorKey: 'importedCount',
              cell: (ctx) => {
                const { title, value } = describeImported(ctx.row.original);
                return <TruncatedCell title={title} value={value} />;
              },
              header: ({ column }) => (
                <SortableHeader
                  column={column}
                  label={t({ en: 'Imported', es: 'Importados', fr: 'Importés' })}
                  sortOrder={sortOrderOf('importedCount')}
                />
              ),
              size: 130
            },
            {
              accessorFn: (log) => log.failures.length,
              cell: (ctx) => {
                const count = String(ctx.row.original.failures.length);
                return <TruncatedCell title={count} value={count} />;
              },
              header: ({ column }) => (
                <SortableHeader
                  column={column}
                  label={t({ en: 'Failed', es: 'Fallidos', fr: 'Échoués' })}
                  sortOrder={sortOrderOf('failedCount')}
                />
              ),
              id: 'failedCount',
              size: 92
            },
            {
              cell: (ctx) => {
                const log = ctx.row.original;
                if (getSyncStatus(log) === 'SUCCESS') {
                  return '-';
                }
                return (
                  <Button
                    className="h-6 px-2"
                    data-testid="sync-log-view-messages"
                    size="sm"
                    type="button"
                    variant="outline"
                    onClick={() => setLogToView(log)}
                  >
                    {t('common.view')}
                  </Button>
                );
              },
              enableSorting: false,
              header: t({ en: 'Messages', es: 'Mensajes', fr: 'Messages' }),
              id: 'messages',
              size: 95
            }
          ]}
          data={logs}
          // `size` is honoured only on a pinned column, so pinning every column but the repository leaves
          // the repository all the room that is left, which a long owner/name needs.
          initialState={{
            columnPinning: {
              left: ['createdAt'],
              right: ['action', 'status', 'importedCount', 'failedCount', 'messages']
            }
          }}
          mode="server"
          pageCount={pageCount}
          tableName="instrument-repo-sync-log"
          onPaginationChange={({ pageIndex }) => onPageChange(pageIndex + 1)}
          onSortingChange={(state) => onSortChange(readServerSort(state, $InstrumentRepoSyncLogsSortBy.options))}
        />
      </div>
      <Dialog open={logToView !== null} onOpenChange={() => setLogToView(null)}>
        {logToView && (
          <Dialog.Content className="sm:max-w-150">
            <Dialog.Header>
              <Dialog.Title>
                {t({ en: 'Error Details', es: 'Detalles del error', fr: "Détails de l'erreur" })}
              </Dialog.Title>
              <Dialog.Description>{describeLog(logToView)}</Dialog.Description>
            </Dialog.Header>
            <div className="flex max-h-[60vh] flex-col gap-4 overflow-auto" data-testid="sync-log-error-details">
              {logToView.message && (
                <pre className="text-destructive font-mono text-xs break-words whitespace-pre-wrap">
                  {logToView.message}
                </pre>
              )}
              {logToView.failures.map(({ instrumentDir, message, stage }) => (
                <div key={instrumentDir}>
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="text-sm font-medium">{instrumentDir}</span>
                    <Badge variant="outline">{stageLabels[stage]}</Badge>
                  </div>
                  <pre className="bg-muted rounded-md p-3 font-mono text-xs break-words whitespace-pre-wrap">
                    {message}
                  </pre>
                </div>
              ))}
            </div>
          </Dialog.Content>
        )}
      </Dialog>
    </Fragment>
  );
};

export { type InstrumentRepoSyncLogSort, InstrumentRepoSyncLogTable };
