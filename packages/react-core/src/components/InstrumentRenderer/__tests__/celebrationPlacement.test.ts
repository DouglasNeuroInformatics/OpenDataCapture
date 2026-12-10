import { afterEach, describe, expect, it, vi } from 'vitest';

import { placeClearOfMessage } from '../celebrationPlacement';

/** Feeds `Math.random` the given values in turn, so a placement can be asked for a known point. */
const stubRandom = (...values: number[]) => {
  let call = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => values[call++] ?? 0);
};

const percent = (value: string) => Number(value.replace('%', ''));

describe('placeClearOfMessage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should leave a mark where it falls when it is clear of the message to begin with', () => {
    stubRandom(0.1, 0.5);
    expect(placeClearOfMessage()).toEqual({ left: '10%', top: '50%' });
  });

  it('should lift a mark above the message where it would otherwise be drawn over it', () => {
    stubRandom(0.5, 0.1);
    expect(percent(placeClearOfMessage().top)).toBeLessThan(28);
  });

  it('should drop a mark below the message where the space above it is already past', () => {
    stubRandom(0.5, 0.9);
    expect(percent(placeClearOfMessage().top)).toBeGreaterThan(72);
  });
});
