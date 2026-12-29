import { Prisma } from '@prisma/client';

const WRITE_CONFLICT_CODE = 'P2034';

/** Half of the ten seconds the web app waits for an answer. */
const RETRY_WINDOW_MILLISECONDS = 5_000;

const MAX_RETRY_DELAY_MILLISECONDS = 250;

/** As long as MongoDB lets a transaction run; Prisma's own limit is five seconds. */
export const MAX_TRANSACTION_DURATION_MILLISECONDS = 60_000;

/**
 * Runs a transaction again when MongoDB aborts it because another one wrote the same document first,
 * which is safe because an aborted transaction leaves nothing behind. The wait before each attempt is
 * random, so that several aborted together do not collide again, and grows, since the other may be
 * long. Conflicts that go on for longer than the window are thrown. It opens at the first of them, so a
 * transaction that ran for longer than that before it conflicted is still run again.
 */
export async function retryOnWriteConflict<TResult>(runTransaction: () => Promise<TResult>): Promise<TResult> {
  let deadline: number | undefined;
  for (let attempt = 1; ; attempt++) {
    try {
      return await runTransaction();
    } catch (error) {
      // Not the class of the same name in `@prisma/client/runtime/library`: an import resolves to a second
      // copy of that module, and the client throws the first.
      const isWriteConflict =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === WRITE_CONFLICT_CODE;
      deadline ??= Date.now() + RETRY_WINDOW_MILLISECONDS;
      if (!isWriteConflict || Date.now() >= deadline) {
        throw error;
      }
    }
    const maxDelay = Math.min(5 * 2 ** attempt, MAX_RETRY_DELAY_MILLISECONDS);
    await new Promise((resolve) => {
      setTimeout(resolve, Math.random() * maxDelay);
    });
  }
}
