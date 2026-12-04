import { describe, expect, it } from 'vitest';

import { compareInstrumentTitles, sortInstrumentsByTitle } from '../instrument-order';

describe('compareInstrumentTitles', () => {
  it('should order an accented title where the reader expects it, not by code point', () => {
    expect(compareInstrumentTitles('Éveil', 'Humeur')).toBeLessThan(0);
  });
});

describe('sortInstrumentsByTitle', () => {
  it('should list instruments alphabetically by title, so one can be found in a long catalog', () => {
    const instruments = [
      { details: { title: 'Zebra' } },
      { details: { title: 'anxiety' } },
      { details: { title: 'Mood' } }
    ];
    expect(sortInstrumentsByTitle(instruments).map(({ details }) => details.title)).toEqual([
      'anxiety',
      'Mood',
      'Zebra'
    ]);
  });
});
