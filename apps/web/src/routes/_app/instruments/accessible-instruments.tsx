import { Heading } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { InstrumentShowcase } from '@/components/InstrumentShowcase';
import { PageHeader } from '@/components/PageHeader';
import { WithFallback } from '@/components/WithFallback';
import { useCurrentGroupDetails } from '@/hooks/useCurrentGroupDetails';
import { useInstrumentInfoQuery } from '@/hooks/useInstrumentInfoQuery';
import { useInstrumentSearchFocus } from '@/hooks/useInstrumentSearchFocus';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useAppStore } from '@/store';
import { selectAdministrableInstruments } from '@/utils/administrable-instruments';
import { requireRecordAccess } from '@/utils/group-access';

const RouteComponent = () => {
  const currentGroupDetails = useCurrentGroupDetails();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const setupStateQuery = useSetupStateQuery();
  useInstrumentSearchFocus();

  return (
    <div data-testid="accessible-instruments-page">
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t('instruments.accessible.title')}
        </Heading>
      </PageHeader>
      <WithFallback
        Component={InstrumentShowcase}
        props={{
          allowedLanguages: setupStateQuery.data.activeLanguages,
          data: selectAdministrableInstruments(instrumentInfoQuery.data, currentGroupDetails),
          onSelect: (instrument, language) => {
            void navigate({
              params: { id: instrument.id },
              search: { language },
              state: { info: instrument },
              to: `/instruments/render/$id`
            });
          }
        }}
      />
    </div>
  );
};

export const Route = createFileRoute('/_app/instruments/accessible-instruments')({
  beforeLoad: () => {
    requireRecordAccess(useAppStore.getState());
  },
  component: RouteComponent
});
