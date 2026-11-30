import React from 'react';

import { ListboxDropdown } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { InstrumentKind } from '@opendatacapture/runtime-core';

import { useInstrumentKindLabels } from '@/hooks/useInstrumentKindLabels';

const SHOWCASE_KINDS: InstrumentKind[] = ['FORM', 'INTERACTIVE', 'SERIES'];

export type InstrumentShowcaseKindOption = {
  key: InstrumentKind;
  label: string;
};

export const InstrumentKindDropdown: React.FC<{
  selected: InstrumentShowcaseKindOption[];
  setSelected: React.Dispatch<React.SetStateAction<InstrumentShowcaseKindOption[]>>;
}> = ({ selected, setSelected }) => {
  const { t } = useTranslation();
  const kindLabels = useInstrumentKindLabels();
  return (
    <ListboxDropdown
      widthFull
      options={SHOWCASE_KINDS.map((key): InstrumentShowcaseKindOption => ({ key, label: kindLabels[key] }))}
      selected={selected}
      setSelected={setSelected}
      title={t({
        en: 'Kind',
        es: 'Tipo',
        fr: 'Type'
      })}
    />
  );
};
