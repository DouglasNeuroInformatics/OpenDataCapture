import { $InstrumentCategory } from '@/models/instrument-repository.model';
import type { InstrumentRepository } from '@/models/instrument-repository.model';

export function groupInstrumentsByCategory(instruments: InstrumentRepository[]) {
  return $InstrumentCategory.options
    .map((category) => ({
      category,
      instruments: instruments
        .filter((instrument) => instrument.category === category)
        .toSorted((a, b) => a.label.localeCompare(b.label))
    }))
    .filter(({ instruments }) => instruments.length > 0);
}
