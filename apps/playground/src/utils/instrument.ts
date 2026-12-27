import { i18n } from '@douglasneuroinformatics/libui/i18n';

import type { EditorFile } from '@/models/editor-file.model';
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

export function hasSameFiles(filesA: EditorFile[], filesB: EditorFile[]) {
  return (
    filesA.length === filesB.length &&
    filesA.every((fileA) => filesB.some((fileB) => fileB.name === fileA.name && fileB.content === fileA.content))
  );
}
