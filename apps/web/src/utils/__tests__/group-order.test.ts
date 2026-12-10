import { describe, expect, it } from 'vitest';

import { sortGroupsByName } from '../group-order';

describe('sortGroupsByName', () => {
  it('should list groups alphabetically by name, so every user sees them in the same order', () => {
    const groups = [{ name: 'Beta' }, { name: 'alpha' }, { name: 'Gamma' }];
    expect(sortGroupsByName(groups).map((group) => group.name)).toEqual(['alpha', 'Beta', 'Gamma']);
  });
});
