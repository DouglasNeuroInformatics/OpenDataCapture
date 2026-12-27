import type { Prisma } from '@prisma/client';

/**
 * Leaves out a file record whose upload never finished. A record created before the file instrument
 * feature does not have the `pending` field at all, and a prisma NOT filter on mongodb excludes a
 * document missing the field entirely.
 */
export const NOT_PENDING: Prisma.InstrumentRecordWhereInput = {
  OR: [{ pending: { isSet: false } }, { pending: null }, { pending: false }]
};
