import React from 'react';

import { Heading, SearchBar } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { UnilingualInstrumentInfo } from '@opendatacapture/schemas/instrument';
import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { DataTable } from '@/components/DataTable';
import { InstrumentKindCell } from '@/components/InstrumentKindCell';
import { PageHeader } from '@/components/PageHeader';
import { SortableHeader } from '@/components/SortableHeader';
import { TruncatedCell } from '@/components/TruncatedCell';
import { useInstrumentInfoQuery } from '@/hooks/useInstrumentInfoQuery';
import { useSearch } from '@/hooks/useSearch';
import { useAppStore } from '@/store';
import { requireRecordAccess } from '@/utils/group-access';

type UploadSelectTableProps = {
  data: UnilingualInstrumentInfo[];
  onSelect: (instrument: UnilingualInstrumentInfo) => void;
  /** What `data` was filtered by, so a new search returns the table to its first page */
  searchTerm: string;
};

const UploadSelectTable = ({ data, onSelect, searchTerm }: UploadSelectTableProps) => {
  const { t } = useTranslation();
  return (
    <DataTable
      disableSearch
      columns={[
        {
          accessorFn: (instrument) => instrument.details.title,
          cell: (ctx) => <TruncatedCell title={ctx.getValue<string>()} value={ctx.getValue<string>()} />,
          header: ({ column }) => (
            <SortableHeader column={column} label={t({ en: 'Title', es: 'Título', fr: 'Titre' })} />
          ),
          id: 'title'
        },
        {
          accessorKey: 'kind',
          cell: (ctx) => <InstrumentKindCell kind={ctx.row.original.kind} />,
          header: ({ column }) => <SortableHeader column={column} label={t({ en: 'Kind', es: 'Tipo', fr: 'Type' })} />,
          size: 140
        }
      ]}
      data={data}
      initialState={{ columnPinning: { right: ['kind'] }, sorting: [{ desc: false, id: 'title' }] }}
      pageResetKey={searchTerm}
      tableName="upload-instruments"
      onRowClick={onSelect}
    />
  );
};

const RouteComponent = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const { data } = useInstrumentInfoQuery({
    params: {
      kind: 'FORM'
    }
  });

  const { filteredData, searchTerm, setSearchTerm } = useSearch(data ?? [], (instrument) => instrument.details.title);

  return (
    <React.Fragment>
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t({
            en: 'Select Instrument (Experimental Feature)',
            es: 'Seleccionar instrumento (funcionalidad experimental)',
            fr: 'Sélectionnez un instrument (fonctionnalité expérimentale)'
          })}
        </Heading>
      </PageHeader>
      <SearchBar
        className="mb-3"
        placeholder={t({
          en: 'Search by instrument title',
          es: 'Buscar por título del instrumento',
          fr: "Rechercher par titre de l'instrument"
        })}
        value={searchTerm}
        onValueChange={setSearchTerm}
      />
      <UploadSelectTable
        data={filteredData}
        searchTerm={searchTerm}
        onSelect={(instrument) => {
          void navigate({ params: { instrumentId: instrument.id }, to: '/upload/$instrumentId' });
        }}
      />
    </React.Fragment>
  );
};

export const Route = createFileRoute('/_app/upload/')({
  beforeLoad: () => {
    requireRecordAccess(useAppStore.getState());
  },
  component: RouteComponent
});
