import { Prisma } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { retryOnWriteConflict } from '../transactions';

const prismaError = (code: string) => new Prisma.PrismaClientKnownRequestError(code, { clientVersion: '6', code });

describe('retryOnWriteConflict', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should run a transaction that conflicts again until it commits, and return what it returned', async () => {
    const runTransaction = vi
      .fn()
      .mockRejectedValueOnce(prismaError('P2034'))
      .mockRejectedValueOnce(prismaError('P2034'))
      .mockResolvedValueOnce('committed');
    const result = retryOnWriteConflict(runTransaction);
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBe('committed');
    expect(runTransaction).toHaveBeenCalledTimes(3);
  });

  it.each([prismaError('P2002'), new Error('P2034')])(
    'should not run a transaction again after any other error (%s), which it would only meet again',
    async (error) => {
      const runTransaction = vi.fn().mockRejectedValue(error);
      await expect(retryOnWriteConflict(runTransaction)).rejects.toBe(error);
      expect(runTransaction).toHaveBeenCalledOnce();
    }
  );

  it('should run a transaction again that conflicted only after a long run, such as one deleting many names', async () => {
    const runTransaction = vi
      .fn()
      .mockImplementationOnce(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
        throw prismaError('P2034');
      })
      .mockResolvedValueOnce('committed');
    const result = retryOnWriteConflict(runTransaction);
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBe('committed');
  });

  it('should give up on a conflict that never ends, so the request is answered', async () => {
    const error = prismaError('P2034');
    const result = expect(retryOnWriteConflict(() => Promise.reject(error))).rejects.toBe(error);
    await vi.runAllTimersAsync();
    await result;
  });
});
