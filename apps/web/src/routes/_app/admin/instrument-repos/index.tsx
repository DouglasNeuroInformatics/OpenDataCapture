import { useState } from 'react';
import type { FormEvent } from 'react';

import {
  Button,
  Card,
  Dialog,
  Heading,
  Input,
  Label,
  SearchBar,
  Spinner
} from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import type { TranslatedInstrumentInfo } from '@opendatacapture/schemas/instrument';
import { $CreateInstrumentRepoData } from '@opendatacapture/schemas/instrument-repo';
import type { InstrumentRepo, InstrumentRepoSyncLog } from '@opendatacapture/schemas/instrument-repo';
import { createFileRoute } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'motion/react';

import { DataTable } from '@/components/DataTable';
import { InstrumentRepoSyncLogTable } from '@/components/InstrumentRepoSyncLogTable';
import type { InstrumentRepoSyncLogSort } from '@/components/InstrumentRepoSyncLogTable';
import { PageHeader } from '@/components/PageHeader';
import { SectionTabs } from '@/components/SectionTabs';
import { SortableHeader } from '@/components/SortableHeader';
import { TruncatedCell } from '@/components/TruncatedCell';
import { useClearInstrumentRepoSyncLogsMutation } from '@/hooks/useClearInstrumentRepoSyncLogsMutation';
import { useCreateInstrumentRepoMutation } from '@/hooks/useCreateInstrumentRepoMutation';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { useDeleteInstrumentRepoMutation } from '@/hooks/useDeleteInstrumentRepoMutation';
import { groupsQueryOptions, useGroupsQuery } from '@/hooks/useGroupsQuery';
import { useInstrumentInfoQuery } from '@/hooks/useInstrumentInfoQuery';
import { useInstrumentKindLabels } from '@/hooks/useInstrumentKindLabels';
import { instrumentReposQueryOptions, useInstrumentReposQuery } from '@/hooks/useInstrumentReposQuery';
import {
  instrumentRepoSyncLogsQueryOptions,
  useInstrumentRepoSyncLogsQuery
} from '@/hooks/useInstrumentRepoSyncLogsQuery';
import {
  latestInstrumentRepoSyncLogsQueryOptions,
  useLatestInstrumentRepoSyncLogsQuery
} from '@/hooks/useLatestInstrumentRepoSyncLogsQuery';
import { useSyncAllInstrumentReposMutation } from '@/hooks/useSyncAllInstrumentReposMutation';
import { useSyncInstrumentRepoMutation } from '@/hooks/useSyncInstrumentRepoMutation';
import { MIN_TABLE_BODY_HEIGHT } from '@/utils/data-table';

/**
 * The instruments a repository provides, as its last sync recorded them — the same set the activity
 * log counted as imported.
 *
 * Resolved through that id list rather than through each instrument's `sourceRepo`, which names
 * whichever import created it. An instrument already stored when the repository was registered is
 * provided by it but was not created by it, so listing by provenance silently drops every one of
 * those while the log still counts them.
 */
function providedInstruments(instruments: TranslatedInstrumentInfo[], repo: InstrumentRepo) {
  const providedIds = new Set(repo.instrumentIds);
  return instruments.filter((instrument) => providedIds.has(instrument.id));
}

const AddRepoForm = ({
  isPending,
  onSubmit
}: {
  isPending: boolean;
  onSubmit: (data: $CreateInstrumentRepoData) => void;
}) => {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [error, setError] = useState<null | string>(null);

  if (isPending) {
    return (
      <div className="flex flex-col items-center gap-3 py-6">
        <Spinner />
        <p className="text-muted-foreground text-sm">
          {t({
            en: 'Importing instruments from GitHub...',
            es: 'Importando instrumentos desde GitHub...',
            fr: 'Importation des instruments depuis GitHub...'
          })}
        </p>
      </div>
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const result = $CreateInstrumentRepoData.safeParse({
      accessToken: accessToken.trim() === '' ? undefined : accessToken.trim(),
      url: url.trim()
    });
    if (!result.success) {
      setError(
        t({
          en: 'Enter a valid GitHub repository URL.',
          es: 'Introduzca una URL de repositorio de GitHub válida.',
          fr: 'Entrez une URL de dépôt GitHub valide.'
        })
      );
      return;
    }
    onSubmit(result.data);
  };

  return (
    // autoComplete="off" plus non-semantic field names prevent the browser / password managers from
    // autofilling the URL and token fields.
    <form autoComplete="off" className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="instrument-repo-url">{t({ en: 'GitHub URL', es: 'URL de GitHub', fr: 'URL GitHub' })}</Label>
        <Input
          autoComplete="off"
          id="instrument-repo-url"
          name="instrument-repo-url"
          placeholder="https://github.com/owner/repository"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="instrument-repo-token">
          {t({
            en: 'Personal Access Token (Optional*)',
            es: 'Token de acceso personal (opcional*)',
            fr: "Jeton d'accès personnel (facultatif*)"
          })}
        </Label>
        <Input
          autoComplete="new-password"
          id="instrument-repo-token"
          name="instrument-repo-token"
          type="password"
          value={accessToken}
          onChange={(event) => setAccessToken(event.target.value)}
        />
        <p className="text-muted-foreground text-xs">
          {t({
            en: '*Required only for private repositories. Stored encrypted and reused when syncing.',
            es: '*Solo es necesario para repositorios privados. Se almacena cifrado y se reutiliza al sincronizar.',
            fr: '*Requis uniquement pour les dépôts privés. Stocké de manière chiffrée et réutilisé lors de la synchronisation.'
          })}
        </p>
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      <Button className="w-full" type="submit">
        {t({ en: 'Import', es: 'Importar', fr: 'Importer' })}
      </Button>
    </form>
  );
};

/** Keyed by repository, from the one entry per repository the API answers with. */
function syncLogsByRepoId(logs: InstrumentRepoSyncLog[]) {
  const byRepoId = new Map<string, InstrumentRepoSyncLog>();
  for (const log of logs) {
    if (log.repoId) {
      byRepoId.set(log.repoId, log);
    }
  }
  return byRepoId;
}

type InstrumentReposSection = 'ACTIVITY' | 'REPOSITORIES';

const INITIAL_PAGE = 1;

const INITIAL_SORT: InstrumentRepoSyncLogSort = { sortBy: 'createdAt', sortOrder: 'desc' };

/**
 * One page of the activity log, for every repository or for one. It owns its own paging state, so
 * the dialog's table and the one below the repositories table page independently of each other.
 */
const SyncLogTable = ({ repoId }: { repoId?: string }) => {
  const [page, setPage] = useState<number>(INITIAL_PAGE);
  const [sort, setSort] = useState(INITIAL_SORT);
  const syncLogsQuery = useInstrumentRepoSyncLogsQuery({ params: { page, repoId, ...sort } });
  return (
    <InstrumentRepoSyncLogTable
      logs={syncLogsQuery.data?.data ?? []}
      pageCount={syncLogsQuery.data?.pageCount ?? 0}
      sort={sort}
      onPageChange={setPage}
      onSortChange={(nextSort) => {
        setSort(nextSort);
        setPage(INITIAL_PAGE);
      }}
    />
  );
};

const RouteComponent = () => {
  const { t } = useTranslation();
  const kindLabels = useInstrumentKindLabels();
  const { formatDate } = useDateFormatters();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const reposQuery = useInstrumentReposQuery();
  const groupsQuery = useGroupsQuery();
  const createRepoMutation = useCreateInstrumentRepoMutation();
  const deleteRepoMutation = useDeleteInstrumentRepoMutation();
  const syncRepoMutation = useSyncInstrumentRepoMutation();
  const syncAllReposMutation = useSyncAllInstrumentReposMutation();
  // The same first page the loader prefetched and `SyncLogTable` mounts on, so reading the total
  // here costs no extra request.
  const syncLogsQuery = useInstrumentRepoSyncLogsQuery({
    params: { page: INITIAL_PAGE, ...INITIAL_SORT }
  });
  const latestSyncLogsQuery = useLatestInstrumentRepoSyncLogsQuery();
  const clearSyncLogsMutation = useClearInstrumentRepoSyncLogsMutation();
  // Every edition, because a repository's id list names the exact editions it provides, and the
  // default collapses editions across all sources — which would hide any a repository still provides.
  const instrumentInfoQuery = useInstrumentInfoQuery({ params: { allEditions: true } });
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [repoToView, setRepoToView] = useState<InstrumentRepo | null>(null);
  const [instrumentSearch, setInstrumentSearch] = useState('');
  const [repoToShowLogs, setRepoToShowLogs] = useState<InstrumentRepo | null>(null);
  const [isConfirmClearHistoryOpen, setIsConfirmClearHistoryOpen] = useState(false);
  const [repoToDelete, setRepoToDelete] = useState<InstrumentRepo | null>(null);
  const [highlightedRowId, setHighlightedRowId] = useState<null | string>(null);
  const [section, setSection] = useState<InstrumentReposSection>('REPOSITORIES');

  // Compute which repos are currently assigned to at least one (live) group.
  const inUseRepoIds = new Set(groupsQuery.data.flatMap((group) => group.instrumentRepoIds));
  const latestSyncLogByRepoId = syncLogsByRepoId(latestSyncLogsQuery.data);
  // Tanstack caches a column's value on the row object, so a value that depends on a separately
  // loaded query has to be in the row, or the sort would keep what it read before the query settled.
  const repoRows = reposQuery.data.map((repo) => ({
    ...repo,
    failedCount: latestSyncLogByRepoId.get(repo.id)?.failures.length,
    // The same function the View dialog lists, so the count and the list cannot disagree: an id whose
    // instrument has since been deleted is in neither. Until the instruments load there is nothing to
    // resolve the ids against, and the length of the list itself is the better of the two answers.
    instrumentCount: instrumentInfoQuery.data
      ? providedInstruments(instrumentInfoQuery.data, repo).length
      : repo.instrumentIds.length
  }));

  const sectionHeadings = {
    ACTIVITY: {
      description: t({
        en: 'Every import and sync, newest first. Select View on an entry to see why its instruments failed.',
        es: 'Todas las importaciones y sincronizaciones, las más recientes primero. Seleccione Ver en una entrada para saber por qué fallaron sus instrumentos.',
        fr: "Toutes les importations et synchronisations, les plus récentes d'abord. Sélectionnez Voir sur une entrée pour savoir pourquoi ses instruments ont échoué."
      }),
      title: t({ en: 'Review Activity', es: 'Revisar la actividad', fr: "Consulter l'activité" })
    },
    REPOSITORIES: {
      description: t({
        en: 'The GitHub repositories that instruments are imported from. Sync a repository to pull its latest instruments, or view the instruments it provides.',
        es: 'Los repositorios de GitHub desde los que se importan los instrumentos. Sincronice un repositorio para obtener sus instrumentos más recientes, o vea los instrumentos que proporciona.',
        fr: "Les dépôts GitHub d'où les instruments sont importés. Synchronisez un dépôt pour récupérer ses instruments les plus récents, ou consultez les instruments qu'il fournit."
      }),
      title: t({ en: 'Manage Repositories', es: 'Gestionar los repositorios', fr: 'Gérer les dépôts' })
    }
  } satisfies { [K in InstrumentReposSection]: { description: string; title: string } };

  const handleDeleteClick = (repo: InstrumentRepo) => {
    if (inUseRepoIds.has(repo.id)) {
      addNotification({
        message: t({
          en: `"${repo.name}" is assigned to one or more groups. Remove it from those groups before deleting.`,
          es: `"${repo.name}" está asignado a uno o más grupos. Quítelo de esos grupos antes de eliminarlo.`,
          fr: `« ${repo.name} » est assigné à un ou plusieurs groupes. Retirez-le de ces groupes avant de le supprimer.`
        }),
        type: 'warning'
      });
      return;
    }
    setRepoToDelete(repo);
    setIsConfirmDeleteOpen(true);
  };

  return (
    <Dialog
      open={isDialogOpen || isConfirmDeleteOpen || isViewOpen || isConfirmClearHistoryOpen || repoToShowLogs !== null}
      onOpenChange={() => {
        setIsDialogOpen(false);
        setIsConfirmDeleteOpen(false);
        setIsViewOpen(false);
        setRepoToView(null);
        setRepoToDelete(null);
        setRepoToShowLogs(null);
        setIsConfirmClearHistoryOpen(false);
        setInstrumentSearch('');
      }}
    >
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t({
            en: 'Instrument Repositories',
            es: 'Repositorios de instrumentos',
            fr: "Dépôts d'instruments"
          })}
        </Heading>
      </PageHeader>
      <Card
        // Invisible for now: the Card stays so a configurable card colour has an element to tint.
        className="flex flex-col gap-5 border-transparent bg-transparent px-0 py-7 shadow-none sm:px-8 dark:bg-transparent"
        data-section={section}
        data-testid="instrument-repos-card"
      >
        <div className="flex flex-col gap-1.5">
          <Card.Title className="text-lg" data-testid="instrument-repos-section-title">
            {sectionHeadings[section].title}
          </Card.Title>
          <Card.Description>{sectionHeadings[section].description}</Card.Description>
        </div>
        <SectionTabs
          data-testid="instrument-repos-section"
          tabs={[
            { label: t({ en: 'Repositories', es: 'Repositorios', fr: 'Dépôts' }), value: 'REPOSITORIES' },
            {
              label: t({ en: 'Activity Log', es: 'Registro de actividad', fr: "Journal d'activité" }),
              value: 'ACTIVITY'
            }
          ]}
          value={section}
          onValueChange={setSection}
        />
        {section === 'REPOSITORIES' && (
          <div
            // The inset is dropped on a phone, where the table needs every pixel the page has.
            className={cn(
              'sm:[&_[data-testid=data-table]]:px-6 [&_[data-testid=data-table]]:pt-6',
              MIN_TABLE_BODY_HEIGHT
            )}
          >
            <DataTable
              columns={[
                {
                  accessorKey: 'name',
                  cell: (ctx) => {
                    const repo = ctx.row.original;
                    return (
                      <span className="flex items-center overflow-hidden">
                        <TruncatedCell title={repo.name} value={repo.name} />
                        <span className="hidden" data-row-selected={highlightedRowId === repo.id ? 'true' : 'false'} />
                      </span>
                    );
                  },
                  header: ({ column }) => (
                    <SortableHeader
                      column={column}
                      label={t({
                        en: 'Repository Name',
                        es: 'Nombre del repositorio',
                        fr: 'Nom du dépôt'
                      })}
                    />
                  ),
                  minSize: 170
                },
                {
                  accessorKey: 'url',
                  cell: (ctx) => (
                    <TruncatedCell
                      data-testid="instrument-repo-url"
                      title={ctx.row.original.url}
                      value={ctx.row.original.url}
                    />
                  ),
                  header: ({ column }) => <SortableHeader column={column} label="URL" />,
                  minSize: 110
                },
                {
                  accessorKey: 'instrumentCount',
                  cell: (ctx) => (
                    <span data-testid="instrument-repo-instrument-count">{ctx.row.original.instrumentCount}</span>
                  ),
                  header: ({ column }) => (
                    <SortableHeader
                      column={column}
                      label={t({
                        en: 'Instruments',
                        es: 'Instrumentos',
                        fr: 'Instruments'
                      })}
                    />
                  ),
                  id: 'instrumentCount',
                  size: 145
                },
                {
                  accessorKey: 'failedCount',
                  cell: (ctx) => {
                    const log = latestSyncLogByRepoId.get(ctx.row.original.id);
                    if (!log) {
                      return '-';
                    }
                    return <span data-testid="instrument-repo-failed-count">{log.failures.length}</span>;
                  },
                  header: ({ column }) => (
                    <SortableHeader column={column} label={t({ en: 'Failed', es: 'Fallidos', fr: 'Échoués' })} />
                  ),
                  id: 'failedCount',
                  size: 115,
                  sortUndefined: 'last'
                },
                {
                  accessorFn: (row: InstrumentRepo) => {
                    return row.lastSyncedAt ? new Date(row.lastSyncedAt).getTime() : undefined;
                  },
                  cell: (ctx) => {
                    const lastSyncedAt = ctx.getValue<null | number | undefined>();
                    return lastSyncedAt ? formatDate(lastSyncedAt) : '-';
                  },
                  header: ({ column }) => (
                    <SortableHeader
                      column={column}
                      label={t({
                        en: 'Last Synced',
                        es: 'Sincronizado el',
                        fr: 'Synchronisé le'
                      })}
                    />
                  ),
                  id: 'lastSynced',
                  size: 160,
                  sortUndefined: 'last'
                }
              ]}
              data={repoRows}
              // `size` is honoured only on a pinned column, so the short columns are pinned and the name
              // and URL, which identify a repository, share the room the table has left.
              initialState={{ columnPinning: { right: ['instrumentCount', 'failedCount', 'lastSynced'] } }}
              rowActions={[
                {
                  label: t({
                    en: 'Sync',
                    es: 'Sincronizar',
                    fr: 'Synchroniser'
                  }),
                  onSelect: (repo: InstrumentRepo) => {
                    syncRepoMutation.mutate({ id: repo.id });
                  }
                },
                {
                  label: t({
                    en: 'View',
                    es: 'Ver',
                    fr: 'Voir'
                  }),
                  onSelect: (repo: InstrumentRepo) => {
                    setRepoToView(repo);
                    setIsViewOpen(true);
                  }
                },
                {
                  label: t({ en: 'Logs', es: 'Registros', fr: 'Journaux' }),
                  onSelect: setRepoToShowLogs
                },
                {
                  label: t('core.delete'),
                  onSelect: handleDeleteClick
                }
              ]}
              tableName="admin-instrument-repos"
              togglesComponent={() => (
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setIsDialogOpen(true)}>
                    {t({
                      en: 'Add Repository',
                      es: 'Agregar repositorio',
                      fr: 'Ajouter un dépôt'
                    })}
                  </Button>
                  <Button
                    disabled={syncAllReposMutation.isPending || reposQuery.data.length === 0}
                    variant="outline"
                    onClick={() => syncAllReposMutation.mutate()}
                  >
                    {t({
                      en: 'Sync All',
                      es: 'Sincronizar todo',
                      fr: 'Tout synchroniser'
                    })}
                  </Button>
                </div>
              )}
              onRowClick={(repo) => setHighlightedRowId(repo.id)}
              onRowDoubleClick={(repo) => {
                setHighlightedRowId(repo.id);
                syncRepoMutation.mutate({ id: repo.id });
              }}
            />
          </div>
        )}
        {section === 'ACTIVITY' && (
          <div className="flex flex-col gap-4">
            <div className="flex justify-end">
              <Button
                disabled={!syncLogsQuery.data?.total || clearSyncLogsMutation.isPending}
                variant="outline"
                onClick={() => setIsConfirmClearHistoryOpen(true)}
              >
                {t({ en: 'Clear Log', es: 'Borrar registro', fr: 'Effacer le journal' })}
              </Button>
            </div>
            <SyncLogTable />
          </div>
        )}
      </Card>
      {isConfirmClearHistoryOpen && (
        <Dialog.Content>
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: 'Clear the activity log?',
                es: '¿Borrar el registro de actividad?',
                fr: "Effacer le journal d'activité ?"
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: 'Every entry in the activity log will be permanently deleted from the database, including the reasons instruments failed. This cannot be undone. Repositories and their instruments are not affected.',
                es: 'Todas las entradas del registro de actividad se eliminarán permanentemente de la base de datos, incluidos los motivos por los que fallaron los instrumentos. Esta acción no se puede deshacer. Los repositorios y sus instrumentos no se verán afectados.',
                fr: "Toutes les entrées du journal d'activité seront définitivement supprimées de la base de données, y compris les raisons des échecs des instruments. Cette action est irréversible. Les dépôts et leurs instruments ne sont pas touchés."
              })}
            </Dialog.Description>
          </Dialog.Header>
          <Dialog.Footer>
            <Button
              className="min-w-16"
              type="button"
              variant="danger"
              onClick={() => {
                clearSyncLogsMutation.mutate();
                setIsConfirmClearHistoryOpen(false);
              }}
            >
              {t('core.yes')}
            </Button>
            <Button
              className="min-w-16"
              type="button"
              variant="outline"
              onClick={() => setIsConfirmClearHistoryOpen(false)}
            >
              {t('core.no')}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      )}
      {repoToShowLogs && (
        <Dialog.Content className="sm:max-w-275">
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: `Activity Log of "${repoToShowLogs.name}"`,
                es: `Registro de actividad de "${repoToShowLogs.name}"`,
                fr: `Journal d'activité de « ${repoToShowLogs.name} »`
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: 'Every import and sync of this repository, newest first.',
                es: 'Todas las importaciones y sincronizaciones de este repositorio, las más recientes primero.',
                fr: "Toutes les importations et synchronisations de ce dépôt, les plus récentes d'abord."
              })}
            </Dialog.Description>
          </Dialog.Header>
          <div className="max-h-[70vh] overflow-auto">
            <SyncLogTable repoId={repoToShowLogs.id} />
          </div>
        </Dialog.Content>
      )}
      {isDialogOpen && (
        <Dialog.Content className="sm:max-w-118.75">
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: 'Add Instrument Repository',
                es: 'Agregar repositorio de instrumentos',
                fr: "Ajouter un dépôt d'instruments"
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: 'Enter the GitHub URL of the instrument repository. Importing may take a minute.',
                es: 'Introduzca la URL de GitHub del repositorio de instrumentos. La importación puede tardar un minuto.',
                fr: "Entrez l'URL GitHub du dépôt d'instruments. L'importation peut prendre une minute."
              })}
            </Dialog.Description>
          </Dialog.Header>
          <AddRepoForm
            isPending={createRepoMutation.isPending}
            onSubmit={(data) => {
              createRepoMutation.mutate({ data }, { onSuccess: () => setIsDialogOpen(false) });
            }}
          />
        </Dialog.Content>
      )}
      {isViewOpen && repoToView && (
        <Dialog.Content className="sm:max-w-225">
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: `Instruments in "${repoToView.name}"`,
                es: `Instrumentos de "${repoToView.name}"`,
                fr: `Instruments dans « ${repoToView.name} »`
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t({ en: 'Source: ', es: 'Fuente: ', fr: 'Source : ' })}
              <a
                className="underline underline-offset-4"
                data-testid="instrument-repo-source-link"
                href={repoToView.url}
                rel="noreferrer"
                target="_blank"
              >
                {repoToView.url}
              </a>
            </Dialog.Description>
          </Dialog.Header>
          <SearchBar
            placeholder={t({
              en: 'Search instruments...',
              es: 'Buscar instrumentos...',
              fr: 'Rechercher des instruments...'
            })}
            value={instrumentSearch}
            onValueChange={setInstrumentSearch}
          />
          {(() => {
            const searchTerm = instrumentSearch.trim().toLowerCase();
            const repoInstruments =
              instrumentInfoQuery.data &&
              providedInstruments(instrumentInfoQuery.data, repoToView).filter((instrument) => {
                return instrument.details.title.toLowerCase().includes(searchTerm);
              });
            if (instrumentInfoQuery.isLoading) {
              return (
                <div className="flex justify-center py-6">
                  <Spinner />
                </div>
              );
            }
            if (!repoInstruments?.length) {
              return (
                <p className="text-muted-foreground py-4 text-center text-sm">
                  {searchTerm
                    ? t({
                        en: 'No instruments match your search.',
                        es: 'Ningún instrumento coincide con su búsqueda.',
                        fr: 'Aucun instrument ne correspond à votre recherche.'
                      })
                    : t({
                        en: 'No instruments found in this repository.',
                        es: 'No se encontraron instrumentos en este repositorio.',
                        fr: 'Aucun instrument trouvé dans ce dépôt.'
                      })}
                </p>
              );
            }
            return (
              <div className="flex max-h-[60vh] flex-col gap-5 overflow-auto pr-3">
                <div className="grid grid-cols-[1fr_8rem_5rem] gap-x-6 font-bold">
                  <p>{t({ en: 'Title', es: 'Título', fr: 'Titre' })}</p>
                  <p>{t({ en: 'Kind', es: 'Tipo', fr: 'Type' })}</p>
                  <p>{t({ en: 'Edition', es: 'Edición', fr: 'Édition' })}</p>
                </div>
                <hr />
                <ul className="flex flex-col gap-5">
                  <AnimatePresence mode="popLayout">
                    {repoInstruments.map((instrument, i) => (
                      <motion.li
                        layout
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        initial={{ opacity: 0 }}
                        key={instrument.id}
                        transition={{ bounce: 0.2, delay: 0.15 * i, duration: 1.5, type: 'spring' }}
                      >
                        <div className="grid grid-cols-[1fr_8rem_5rem] gap-x-6">
                          <p className="truncate" title={instrument.details.title}>
                            {instrument.details.title}
                          </p>
                          <p className="text-muted-foreground">{kindLabels[instrument.kind]}</p>
                          <p className="text-muted-foreground">
                            {instrument.kind === 'SERIES' ? '-' : instrument.internal.edition}
                          </p>
                        </div>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </div>
            );
          })()}
        </Dialog.Content>
      )}
      {isConfirmDeleteOpen && repoToDelete && (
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
                en: `This will remove the repository "${repoToDelete.name}" from the system. Deletion is only possible if no groups currently have this repository assigned.`,
                es: `Esto eliminará el repositorio "${repoToDelete.name}" del sistema. Solo se puede eliminar si ningún grupo lo tiene asignado actualmente.`,
                fr: `Cela supprimera le dépôt « ${repoToDelete.name} » du système. La suppression n'est possible que si aucun groupe n'utilise actuellement ce dépôt.`
              })}
            </Dialog.Description>
          </Dialog.Header>
          <Dialog.Footer>
            <Button
              className="min-w-16"
              type="button"
              variant="danger"
              onClick={() => {
                deleteRepoMutation.mutate({ id: repoToDelete.id });
                setIsConfirmDeleteOpen(false);
                setRepoToDelete(null);
              }}
            >
              {t('core.yes')}
            </Button>
            <Button
              className="min-w-16"
              type="button"
              variant="outline"
              onClick={() => {
                setIsConfirmDeleteOpen(false);
                setRepoToDelete(null);
              }}
            >
              {t('core.no')}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      )}
    </Dialog>
  );
};

export const Route = createFileRoute('/_app/admin/instrument-repos/')({
  component: RouteComponent,
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(instrumentReposQueryOptions()),
      context.queryClient.ensureQueryData(groupsQueryOptions()),
      context.queryClient.ensureQueryData(
        instrumentRepoSyncLogsQueryOptions({ params: { page: INITIAL_PAGE, ...INITIAL_SORT } })
      ),
      context.queryClient.ensureQueryData(latestInstrumentRepoSyncLogsQueryOptions())
    ]);
  }
});
