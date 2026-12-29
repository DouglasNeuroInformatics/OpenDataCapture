import React, { useMemo, useState } from 'react';

import { Button, DropdownMenu } from '@douglasneuroinformatics/libui/components';
import type { TanstackTable } from '@douglasneuroinformatics/libui/components';
import { useDownload, useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { InstrumentKind } from '@opendatacapture/runtime-core';
import { ChevronDownIcon } from 'lucide-react';
import { unparse } from 'papaparse';

import { CollectedFilterMenu } from '@/components/CollectedFilterMenu';
import { DataTable } from '@/components/DataTable';
import { FilterMenuField } from '@/components/FilterMenuField';
import { InstrumentKindCell } from '@/components/InstrumentKindCell';
import { InstrumentPreviewDialog } from '@/components/InstrumentPreviewDialog';
import type { InstrumentPreviewItem } from '@/components/InstrumentPreviewDialog';
import { SortableHeader } from '@/components/SortableHeader';
import { TruncatedCell } from '@/components/TruncatedCell';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { useInstrumentKindLabels } from '@/hooks/useInstrumentKindLabels';
import { useSuspenseInstrumentInfoQuery } from '@/hooks/useSuspenseInstrumentInfoQuery';
import { DEFAULT_COLLECTED_FILTER, matchesCollectedFilter } from '@/utils/collected-filter';
import type { CollectedFilter } from '@/utils/collected-filter';
import { downloadSubjectTableExcel } from '@/utils/excel';
import { compareInstrumentTitles } from '@/utils/instrument-order';

/** Listed in the order a reader is most likely to meet them, not the enum's own order. */
const INSTRUMENT_KINDS = ['FORM', 'INTERACTIVE', 'FILE', 'SERIES'] as const satisfies readonly InstrumentKind[];

const LISTING_FORMATS = ['CSV', 'JSON', 'Excel'] as const;

/**
 * Both shapes of each format. Wide carries every instrument's measures as columns, so a record
 * leaves blank whatever its own instrument does not measure; long carries one row per measured
 * value instead, which stays narrow however many instruments the series spans.
 */
const RECORD_FORMATS = [
  { label: 'TSV', option: 'TSV' },
  { label: 'TSV Long', option: 'TSV Long' },
  { label: 'JSON', option: 'JSON' },
  { label: 'CSV', option: 'CSV' },
  { label: 'CSV Long', option: 'CSV Long' },
  { label: 'Excel', option: 'Excel' },
  { label: 'Excel Long', option: 'Excel Long' }
] as const satisfies readonly { label: string; option: RecordExportOption }[];

/** The formats a record export offers, matching the set every other record table already offers */
type RecordExportOption = 'CSV' | 'CSV Long' | 'Excel' | 'Excel Long' | 'JSON' | 'TSV' | 'TSV Long';

type InstrumentRow = {
  edition: null | number;
  id: string;
  kind: InstrumentKind;
  lastCollectedAt: Date | null;
  recordCount: number;
  source: null | string;
  subjectCount: number;
  title: string;
};

type KindFilter = InstrumentKind[];

/**
 * The toolbar every instrument listing shares: filter by kind and by how much was collected, then
 * export exactly the rows left on screen.
 */
const Toolbar = ({
  minRecords: controlledMinRecords,
  onMinRecordsChange,
  recordExport,
  rows,
  table
}: {
  minRecords?: number;
  onMinRecordsChange?: (value: number) => void;
  recordExport?: (option: RecordExportOption) => void;
  rows: InstrumentRow[];
  table: TanstackTable.Table<InstrumentRow>;
}) => {
  const { t } = useTranslation();
  const { formatTimestamp } = useDateFormatters();
  const download = useDownload();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const kindLabels = useInstrumentKindLabels();
  const recordsLabel = t({ en: 'Records', es: 'Registros', fr: 'Enregistrements' });
  const [isOpen, setIsOpen] = useState(false);
  const [minRecords, setMinRecords] = useState(controlledMinRecords ? String(controlledMinRecords) : '');

  // Each column is declared below with these ids, and `initialState.columnFilters` seeds all three.
  const columnsById = new Map(table.getAllColumns().map((column) => [column.id, column]));
  const kindColumn = columnsById.get('kind')!;
  const kindFilter = kindColumn.getFilterValue() as KindFilter;
  const recordColumn = columnsById.get('recordCount')!;
  const collectedColumn = columnsById.get('lastCollectedAt')!;
  const collectedFilter = collectedColumn.getFilterValue() as CollectedFilter;

  /** Export what the table is listing, so a filtered view and its download agree. */
  const listed = useMemo(() => {
    const visible = new Set(table.getFilteredRowModel().rows.map((row) => row.original.id));
    return rows.filter((row) => visible.has(row.id));
  }, [rows, table.getFilteredRowModel().rows]);

  const handleExport = (option: (typeof LISTING_FORMATS)[number]) => {
    if (listed.length === 0) {
      addNotification({
        message: t({
          en: 'There is nothing to export.',
          es: 'No hay nada que exportar.',
          fr: "Il n'y a rien à exporter."
        }),
        type: 'error'
      });
      return;
    }
    // Built imperatively, in the order the table shows these columns: the key order is the header
    // order, and `perfectionist/sort-objects` would alphabetize an object literal into a different
    // one than the reader just looked at.
    const exported = listed.map((row) => {
      const exportedRow: { [key: string]: unknown } = {};
      exportedRow.Instrument = row.title;
      exportedRow.Subjects = row.subjectCount;
      exportedRow.Records = row.recordCount;
      exportedRow.LastCollected = row.lastCollectedAt ? formatTimestamp(row.lastCollectedAt) : 'None';
      exportedRow.Kind = row.kind;
      exportedRow.Edition = row.edition ?? 'None';
      exportedRow.Source = row.source ?? 'manual';
      return exportedRow;
    });
    const filename = `instruments_${new Date().toISOString()}`;
    switch (option) {
      case 'CSV':
        void download(`${filename}.csv`, () => unparse(exported));
        break;
      case 'Excel':
        downloadSubjectTableExcel(`${filename}.xlsx`, exported, 'Instruments');
        break;
      case 'JSON':
        void download(`${filename}.json`, () => JSON.stringify(exported, null, 2));
        break;
    }
  };

  return (
    <div className="flex gap-3">
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <DropdownMenu.Trigger asChild>
          <Button
            className="flex items-center justify-between gap-2"
            data-testid="instrument-table-filters-trigger"
            variant="outline"
          >
            {t('common.filters')}
            <ChevronDownIcon className="opacity-50" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" className="w-56">
          <DropdownMenu.Label>{t({ en: 'Kind', es: 'Tipo', fr: 'Type' })}</DropdownMenu.Label>
          <DropdownMenu.Group>
            {INSTRUMENT_KINDS.map((kind) => (
              <DropdownMenu.CheckboxItem
                checked={kindFilter.includes(kind)}
                data-testid={`instrument-table-filter-kind-${kind}`}
                key={kind}
                onCheckedChange={(checked) => {
                  kindColumn.setFilterValue((previous: KindFilter) => {
                    return checked ? [...previous, kind] : previous.filter((item) => item !== kind);
                  });
                }}
                onSelect={(e) => e.preventDefault()}
              >
                {kindLabels[kind]}
              </DropdownMenu.CheckboxItem>
            ))}
          </DropdownMenu.Group>
          <DropdownMenu.Label>{recordsLabel}</DropdownMenu.Label>
          <DropdownMenu.Group>
            <FilterMenuField group={recordsLabel} label={t({ en: 'At Least:', es: 'Al menos:', fr: 'Au moins :' })}>
              <input
                className="bg-popover text-foreground pointer-events-auto w-16 rounded-sm border-b pb-0.5"
                data-testid="instrument-table-filter-min-records"
                inputMode="numeric"
                min={0}
                placeholder={t({ en: 'Any', es: 'Cualquiera', fr: 'Tous' })}
                type="number"
                value={minRecords}
                onChange={(event) => {
                  setMinRecords(event.target.value);
                  const parsed = Number.parseInt(event.target.value, 10) || 0;
                  recordColumn.setFilterValue(parsed);
                  onMinRecordsChange?.(parsed);
                }}
              />
            </FilterMenuField>
            <CollectedFilterMenu
              testIdPrefix="instrument-table-filter"
              value={collectedFilter}
              onChange={(next) => collectedColumn.setFilterValue(next)}
            />
          </DropdownMenu.Group>
        </DropdownMenu.Content>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenu.Trigger asChild>
          <Button
            className="flex items-center justify-between gap-2 font-medium"
            data-testid="instrument-table-export-dropdown"
            variant="outline"
          >
            {t('core.download')}
            <ChevronDownIcon className="opacity-50" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" className="w-56">
          {/* A heading earns its place only once there is a second section to tell apart from the
              first; over one list of formats it says nothing the button did not already say. */}
          {recordExport && (
            <DropdownMenu.Label>
              {t({ en: 'Instrument List', es: 'Lista de instrumentos', fr: 'Liste des instruments' })}
            </DropdownMenu.Label>
          )}
          <DropdownMenu.Group>
            {LISTING_FORMATS.map((format) => (
              <DropdownMenu.Item
                data-testid={`instrument-table-export-listing-${format}`}
                key={format}
                onSelect={() => handleExport(format)}
              >
                {format}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Group>
          {recordExport && (
            <React.Fragment>
              <DropdownMenu.Separator />
              <DropdownMenu.Label>
                {t({ en: 'Subject Data', es: 'Datos de sujetos', fr: 'Données des sujets' })}
              </DropdownMenu.Label>
              <DropdownMenu.Group>
                {RECORD_FORMATS.map(({ label, option }) => (
                  <DropdownMenu.Item
                    data-testid={`instrument-table-export-records-${label}`}
                    key={label}
                    onSelect={() => recordExport(option)}
                  >
                    {label}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Group>
            </React.Fragment>
          )}
        </DropdownMenu.Content>
      </DropdownMenu>
    </div>
  );
};

type InstrumentTableProps = {
  'data-testid'?: string;
  minRecords?: number;
  onMinRecordsChange?: (value: number) => void;
  onOpen: (row: InstrumentRow) => void;
  /**
   * Offered as a second export section, for the records behind the listing rather than the listing
   * itself. Supplied only where those records are one coherent set — a series' own page — and
   * omitted by the hub index, whose rows share nothing a single file could describe.
   */
  recordExport?: (option: RecordExportOption) => void;
  rows: InstrumentRow[];
  tableName: string;
};

/**
 * The instrument listing, shared by the hub's index and by a series' own page so the two read the
 * same way: same columns, same sort affordances, same search, filters and export.
 */
export const InstrumentTable = ({
  'data-testid': testId,
  minRecords: controlledMinRecords,
  onMinRecordsChange,
  onOpen,
  recordExport,
  rows,
  tableName
}: InstrumentTableProps) => {
  const { t } = useTranslation();
  const { formatISODate, formatTimestamp } = useDateFormatters();
  const [highlightedRowId, setHighlightedRowId] = useState<null | string>(null);
  const [previewId, setPreviewId] = useState<null | string>(null);

  // Every edition, so a row naming an older one previews that one rather than the current version.
  // Both pages that show this table hold the list by the time they do, so this never suspends.
  const instrumentInfoQuery = useSuspenseInstrumentInfoQuery({ params: { allEditions: true } });
  const infoById = useMemo(
    () => new Map(instrumentInfoQuery.data.map((info) => [info.id, info])),
    [instrumentInfoQuery.data]
  );

  /** The shape the shared preview dialog takes, filled from the catalog the row only names by id. */
  const toPreviewItem = (row: InstrumentRow): InstrumentPreviewItem => {
    const info = infoById.get(row.id);
    return {
      authors: info?.details.authors ?? null,
      availability: null,
      createdAt: info?.createdAt ?? null,
      description: info?.details.description,
      id: row.id,
      internal: info && info.kind !== 'SERIES' ? info.internal : null,
      kind: row.kind,
      seriesItems: info?.kind === 'SERIES' ? info.seriesItems : undefined,
      source: row.source === null ? { kind: 'manual' } : { kind: 'repo', name: row.source },
      title: row.title
    };
  };

  // Looked up rather than held, so its details follow a language chosen inside the preview.
  const previewRow = rows.find((row) => row.id === previewId);

  /** Consulted only to name a series' children, which are instruments this catalog also holds. */
  const previewableItems = useMemo(
    () => instrumentInfoQuery.data.map((info) => ({ id: info.id, title: info.details.title })),
    [instrumentInfoQuery.data]
  );

  const ToolbarWithRows = useMemo(() => {
    const Component = (props: { table: TanstackTable.Table<InstrumentRow> }) => (
      <Toolbar
        {...props}
        minRecords={controlledMinRecords}
        recordExport={recordExport}
        rows={rows}
        onMinRecordsChange={onMinRecordsChange}
      />
    );
    Component.displayName = 'InstrumentTableToolbar';
    return Component;
  }, [controlledMinRecords, onMinRecordsChange, recordExport, rows]);

  return (
    <div className="flex grow flex-col" data-testid={testId}>
      <DataTable // A middle column's width is (container - pinned) / the cap below, so a lower cap makes each
        // one wider and lets the row scroll rather than squeezing five columns into whatever the
        // pinned title leaves. The caps keep KIND wide enough for "Interactive" beside its dot.
        columnBreakpoints={{ 0: 1, 512: 1, 768: 2, 1024: 3, 1280: 5 }}
        columns={[
          {
            accessorKey: 'title',
            // The one genuinely long value in the row, so it clips to a line and offers the whole
            // title on hover rather than wrapping every row taller.
            cell: (ctx) => {
              const title = ctx.getValue() as string;
              return (
                <TruncatedCell
                  title={title}
                  value={
                    <>
                      {title}
                      <span
                        className="hidden"
                        data-row-selected={highlightedRowId === ctx.row.original.id ? 'true' : 'false'}
                      />
                    </>
                  }
                />
              );
            },
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Instrument', es: 'Instrumento', fr: 'Instrument' })} />
            ),
            // `size` is honoured only for a pinned column: `calculateColumnSizing` overwrites every
            // unpinned one with an equal share of the remaining width.
            size: 420,
            // Every edition of an instrument is its own row and shares its title, so the tie is
            // broken by edition rather than left to the order the catalog was imported in.
            sortingFn: (a, b) => {
              return (
                compareInstrumentTitles(a.original.title, b.original.title) ||
                (a.original.edition ?? 0) - (b.original.edition ?? 0)
              );
            }
          },
          {
            accessorKey: 'subjectCount',
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Subjects', es: 'Sujetos', fr: 'Sujets' })} />
            )
          },
          {
            accessorKey: 'recordCount',
            // Carries the minimum-records filter: the value is the floor a row must reach, not a
            // count to match. Zero admits everything, which is what an empty field means.
            filterFn: (row, id, minimum: number) => row.getValue<number>(id) >= minimum,
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Records', es: 'Registros', fr: 'Enregistrements' })} />
            )
          },
          {
            accessorKey: 'lastCollectedAt',
            cell: (ctx) => {
              const value = ctx.getValue() as Date | null;
              return value ? (
                <TruncatedCell title={formatTimestamp(value)} value={formatISODate(value)} />
              ) : (
                t({ en: 'None', es: 'Ninguno', fr: 'Aucun' })
              );
            },
            filterFn: (row, id, filter: CollectedFilter) => {
              return matchesCollectedFilter(row.getValue<Date | null>(id), filter);
            },
            header: ({ column }) => (
              <SortableHeader
                column={column}
                label={t({ en: 'Last Collected', es: 'Última recopilación', fr: 'Dernière collecte' })}
              />
            ),
            id: 'lastCollectedAt'
          },
          {
            accessorKey: 'kind',
            cell: (ctx) => <InstrumentKindCell kind={ctx.getValue() as InstrumentKind} />,
            filterFn: (row, id, filter: KindFilter) => filter.includes(row.getValue(id)),
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Kind', es: 'Tipo', fr: 'Type' })} />
            ),
            id: 'kind'
          },
          {
            accessorKey: 'edition',
            cell: (ctx) => (ctx.getValue() as null | number) ?? t({ en: 'None', es: 'Ninguno', fr: 'Aucun' }),
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Edition', es: 'Edición', fr: 'Édition' })} />
            )
          },
          {
            accessorKey: 'source',
            cell: (ctx) => {
              const source =
                (ctx.getValue() as null | string) ??
                t({ en: 'Manual upload', es: 'Carga manual', fr: 'Téléversement manuel' });
              return <TruncatedCell title={source} value={source} />;
            },
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Source', es: 'Origen', fr: 'Source' })} />
            )
          }
        ]}
        data={rows}
        initialState={{
          columnFilters: [
            { id: 'kind', value: [...INSTRUMENT_KINDS] satisfies KindFilter },
            { id: 'recordCount', value: controlledMinRecords ?? 0 },
            { id: 'lastCollectedAt', value: DEFAULT_COLLECTED_FILTER }
          ],
          columnPinning: { left: ['title'] },
          // The catalog arrives in the order the instruments were imported, which is nothing the
          // reader can predict. Declared as the table's own sort, so the header reads as sorted and
          // one click reverses it; a sort the reader chooses is remembered and wins over this.
          sorting: [{ desc: false, id: 'title' }]
        }}
        rowActions={[
          { label: t('common.view'), onSelect: onOpen },
          {
            label: t({ en: 'Preview', es: 'Vista previa', fr: 'Aperçu' }),
            onSelect: (row) => setPreviewId(row.id)
          }
        ]}
        tableName={tableName}
        togglesComponent={ToolbarWithRows}
        onRowClick={(row) => setHighlightedRowId(row.id)}
        onRowDoubleClick={onOpen}
      />
      {previewRow && (
        <InstrumentPreviewDialog
          item={toPreviewItem(previewRow)}
          items={previewableItems}
          onClose={() => setPreviewId(null)}
        />
      )}
    </div>
  );
};

export type { InstrumentRow };
