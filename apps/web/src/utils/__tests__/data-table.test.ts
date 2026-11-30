import { describe, expect, it } from 'vitest';

import { fitColumnWidths, readServerSort } from '../data-table';

const COLUMNS = ['name', 'date'] as const;

describe('readServerSort', () => {
  it('should read the column and direction a sort click named', () => {
    expect(readServerSort([{ desc: true, id: 'date' }], COLUMNS)).toEqual({ sortBy: 'date', sortOrder: 'desc' });
    expect(readServerSort([{ desc: false, id: 'name' }], COLUMNS)).toEqual({ sortBy: 'name', sortOrder: 'asc' });
  });

  it('should fail loudly on a column the endpoint cannot order by, rather than ignore the click', () => {
    expect(() => readServerSort([{ desc: false, id: 'messages' }], COLUMNS)).toThrow('messages');
  });
});

describe('fitColumnWidths', () => {
  it('should give a fixed column its own width and the rest of the room to the others', () => {
    expect(
      fitColumnWidths(
        [
          { fixedWidth: 100, minWidth: 50 },
          { fixedWidth: undefined, minWidth: 50 }
        ],
        400
      )
    ).toEqual([100, 300]);
  });

  it('should share the room in proportion to the minimums, so a column that needs more gets more', () => {
    const columns = [
      { fixedWidth: undefined, minWidth: 200 },
      { fixedWidth: undefined, minWidth: 100 }
    ];
    expect(fitColumnWidths(columns, 600)).toEqual([400, 200]);
  });

  it('should hold every column to its minimum when the room runs out, so the table scrolls rather than squeezes', () => {
    expect(
      fitColumnWidths(
        [
          { fixedWidth: 300, minWidth: 0 },
          { fixedWidth: undefined, minWidth: 150 }
        ],
        320
      )
    ).toEqual([300, 150]);
  });

  it('should round down, so the columns never add up to a pixel more than the table', () => {
    const columns = Array.from({ length: 3 }, () => ({ fixedWidth: undefined, minWidth: 10 }));
    expect(fitColumnWidths(columns, 100)).toEqual([33, 33, 33]);
  });

  it('should share the room between every column when all of them are fixed, leaving none to take the slack', () => {
    const columns = [
      { fixedWidth: 100, minWidth: 50 },
      { fixedWidth: 100, minWidth: 50 }
    ];
    expect(fitColumnWidths(columns, 500)).toEqual([250, 250]);
  });
});
