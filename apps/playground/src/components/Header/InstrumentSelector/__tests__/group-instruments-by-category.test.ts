import { describe, expect, it } from 'vitest';

import type { InstrumentCategory, InstrumentRepository } from '@/models/instrument-repository.model';

import { groupInstrumentsByCategory } from '../group-instruments-by-category';

const createInstrument = (category: InstrumentCategory, label: string): InstrumentRepository => ({
  category,
  files: [],
  id: label,
  kind: null,
  label
});

describe('groupInstrumentsByCategory', () => {
  it('should keep the categories in one order, whichever holds the first label, and leave out an empty one', () => {
    const groups = groupInstrumentsByCategory([
      createInstrument('Templates', 'A'),
      createInstrument('Examples', 'C'),
      createInstrument('Examples', 'B')
    ]);
    expect(groups.map(({ category, instruments }) => [category, instruments.map(({ label }) => label)])).toEqual([
      ['Examples', ['B', 'C']],
      ['Templates', ['A']]
    ]);
  });
});
