import { useMemo, useState } from 'react';

import { Button, Popover } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { InstrumentIcon } from '@opendatacapture/react-core';
import { CheckIcon, ChevronsUpDown } from 'lucide-react';

import { Command } from '@/components/Command';
import type { InstrumentCategory } from '@/models/instrument-repository.model';
import { useAppStore } from '@/store';

import { groupInstrumentsByCategory } from './group-instruments-by-category';

export const InstrumentSelector = () => {
  const [open, setOpen] = useState(false);
  const instruments = useAppStore((store) => store.instruments);
  const selectedInstrument = useAppStore((store) => store.selectedInstrument);
  const setSelectedInstrument = useAppStore((store) => store.setSelectedInstrument);

  const { t } = useTranslation();

  const instrumentGroups = useMemo(() => groupInstrumentsByCategory(instruments), [instruments]);
  const headings: { [K in InstrumentCategory]: string } = {
    Examples: t({ en: 'Examples', fr: 'Exemples' }),
    Saved: t({ en: 'Saved', fr: 'Enregistrés' }),
    Templates: t({ en: 'Templates', fr: 'Modèles' })
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          aria-expanded={open}
          aria-label={t({ en: 'Load an instrument...', fr: 'Charger un instrument...' })}
          className="w-full flex-1 justify-between"
          // eslint-disable-next-line jsx-a11y/role-has-required-aria-props -- Radix's PopoverTrigger sets aria-controls to the popover content when it renders this button
          role="combobox"
          variant="outline"
        >
          {selectedInstrument.label}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </Popover.Trigger>
      <Popover.Content className="w-72 p-0 lg:w-96">
        <Command>
          <Command.Input placeholder={t({ en: 'Search...', fr: 'Rechercher...' })} />
          <Command.List>
            <Command.Empty>{t({ en: 'No Instruments Found', fr: 'Aucun instrument trouvé' })}</Command.Empty>
            {instrumentGroups.map(({ category, instruments }) => (
              <Command.Group heading={headings[category]} key={category}>
                {instruments.map((instrument) => (
                  <Command.Item
                    key={instrument.id}
                    value={instrument.label}
                    onSelect={() => {
                      setSelectedInstrument(instrument.id);
                      setOpen(false);
                    }}
                  >
                    <InstrumentIcon className="mr-2 h-4 w-4" kind={instrument.kind} />
                    {instrument.label}
                    <CheckIcon
                      className={cn(
                        'ml-auto h-4 w-4',
                        selectedInstrument.id === instrument.id ? 'opacity-100' : 'opacity-0'
                      )}
                    />
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover>
  );
};
