import { useMemo } from 'react';

import { ActionDropdown, TanstackTable } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { createFileRoute } from '@tanstack/react-router';

import { DataTable } from '@/components/DataTable';
import { SelectEdition } from '@/components/SelectEdition';
import { SelectInstrument } from '@/components/SelectInstrument';
import { SortableHeader } from '@/components/SortableHeader';
import { TimeDropdown } from '@/components/TimeDropdown';
import { TruncatedCell } from '@/components/TruncatedCell';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { useInstrumentVisualization } from '@/hooks/useInstrumentVisualization';
import type { InstrumentVisualizationRecord } from '@/hooks/useInstrumentVisualization';
import { useRecordFieldLabel } from '@/hooks/useRecordFieldLabel';
import { useRecordMetadataColumns } from '@/hooks/useRecordMetadataColumns';
import { extractRecordColumnKeys, formatRecordValue } from '@/utils/record-value';
import { timeframeMinDate } from '@/utils/timeframe';

const RouteComponent = () => {
  const navigate = Route.useNavigate();
  const params = Route.useParams();
  const {
    dl,
    editionOptions,
    instrument,
    instrumentId,
    instrumentOptions,
    minDate,
    records,
    setInstrumentId,
    setMinDate
  } = useInstrumentVisualization({
    params: { subjectId: params.subjectId }
  });

  const { t } = useTranslation();
  const { displayTimeZone, formatISODate, formatTimestamp } = useDateFormatters();
  const fieldLabel = useRecordFieldLabel();
  const metadataColumns = useRecordMetadataColumns();
  const columnKeys = useMemo(() => extractRecordColumnKeys(records), [records]);

  const columns = useMemo<TanstackTable.ColumnDef<InstrumentVisualizationRecord>[]>(() => {
    return columnKeys.map((subItem) => ({
      accessorKey: subItem,
      cell: (ctx) => {
        const value = formatRecordValue(ctx.getValue(), displayTimeZone);
        return <TruncatedCell data-testid={`subject-table-cell-${subItem}`} title={value} value={value} />;
      },
      header: ({ column }) => <SortableHeader column={column} label={fieldLabel(subItem)} />,
      id: subItem
    }));
  }, [displayTimeZone, fieldLabel, columnKeys]);

  return (
    <div>
      <div className="mb-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:justify-between">
          <div className="flex flex-col gap-2 lg:flex-row">
            <SelectInstrument options={instrumentOptions} onSelect={setInstrumentId} />
            <SelectEdition options={editionOptions} value={instrumentId} onSelect={setInstrumentId} />
          </div>
          <div className="flex flex-col gap-2 lg:flex-row">
            <TimeDropdown
              disabled={!instrumentId}
              onSelect={(key) => setMinDate(timeframeMinDate(key, displayTimeZone))}
            />
            <ActionDropdown
              widthFull
              data-spotlight-type="export-data-dropdown"
              disabled={!instrument}
              options={['TSV', 'TSV Long', 'JSON', 'CSV', 'CSV Long', 'Excel', 'Excel Long']}
              title={t('core.download')}
              triggerClassName="min-w-32"
              onSelection={dl}
            />
          </div>
        </div>
      </div>
      {/* libui's `DataTable` drops a `data-testid`, so the record table's selector goes on a
          wrapper. The Table tab link is `subject-table-tab`. */}
      <div data-testid="subject-table">
        <DataTable
          disableSearch
          columns={[
            {
              accessorKey: '__date__',
              cell: (ctx) => {
                const value = ctx.getValue();
                if (value instanceof Date) {
                  return <TruncatedCell title={formatTimestamp(value)} value={formatISODate(value)} />;
                }
                return value;
              },
              header: ({ column }) => <SortableHeader column={column} label={t('datahub.records.dateCollected')} />
            },
            ...metadataColumns,
            ...columns
          ]}
          data={records}
          pageResetKey={[instrumentId, minDate]}
          rowActions={[
            {
              label: t('common.view'),
              onSelect: (row) => {
                void navigate({ params: { recordId: row.__id__ }, to: './$recordId' });
              }
            }
          ]}
          tableName={`subject-records-${params.subjectId}`}
          onRowDoubleClick={(row) => {
            void navigate({ params: { recordId: row.__id__ }, to: './$recordId' });
          }}
        />
      </div>
    </div>
  );
};

export const Route = createFileRoute('/_app/datahub/subjects/$subjectId/table/')({
  component: RouteComponent
});
