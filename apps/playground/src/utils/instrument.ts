import { i18n } from '@douglasneuroinformatics/libui/i18n';

import type { InstrumentRepository } from '@/models/instrument-repository.model';

export function createUniqueLabel(label: string, instruments: Pick<InstrumentRepository, 'label'>[]) {
  const baseLabel = label || i18n.t({ en: 'Unlabeled', fr: 'Sans nom' });
  let suffixNumber = 1;
  let uniqueLabel = baseLabel;
  while (instruments.some((instrument) => instrument.label === uniqueLabel)) {
    uniqueLabel = `${baseLabel} (${suffixNumber})`;
    suffixNumber++;
  }
  return uniqueLabel;
}
