import { describe, expect, it } from 'vitest';

import { countSubmittedSeriesItems } from '../series-progress';

describe('countSubmittedSeriesItems', () => {
  it('should count no items before the first is submitted', () => {
    expect(countSubmittedSeriesItems(null)).toBe(0);
  });

  it('should count one item for each stored ciphertext, so the next submission has a known position', () => {
    expect(countSubmittedSeriesItems('$item-1')).toBe(1);
    expect(countSubmittedSeriesItems('$item-1$item-2')).toBe(2);
  });

  it('should count no items in data that was not written as a series', () => {
    expect(countSubmittedSeriesItems('scalar-data')).toBe(0);
  });
});
