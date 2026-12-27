import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { beforeAll, expect, it } from 'vitest';
import { z } from 'zod/v4';

import { ensureDatabaseIndexes } from '@/core/prisma';
import type { RuntimePrismaClient } from '@/core/prisma';

import { defineSuite } from '../helpers';

const COLLECTION = 'InstrumentRecordModel';
const PLAIN_INDEX = 'InstrumentRecordModel_assignmentId_idx';
const RETIRED_INDEX = 'InstrumentRecordModel_assignmentId_key';

const $ListIndexesResult = z.object({
  cursor: z.object({ firstBatch: z.array(z.object({ name: z.string() })) })
});

export default defineSuite('database indexes', function () {
  let prisma: RuntimePrismaClient;

  const listIndexNames = async (collection: string) => {
    const { cursor } = $ListIndexesResult.parse(await prisma.$runCommandRaw({ listIndexes: collection }));
    return cursor.firstBatch.map(({ name }) => name);
  };

  beforeAll(() => {
    prisma = this.app.get(PRISMA_CLIENT_TOKEN);
  });

  // An earlier suite set the app up, which drops the database and with it every index built at boot.
  it('should hold the unique indexes once the app is set up, so a new instance rejects duplicates', async () => {
    expect(await listIndexNames('UserModel')).toContain('UserModel_username_key');
    expect(await listIndexNames('GroupModel')).toContain('GroupModel_name_key');
  });

  // Swaps the plain index this release builds for the sparse unique one an earlier release left.
  it('should replace the unique assignmentId index a database built by an earlier release holds', async () => {
    await prisma.$runCommandRaw({ dropIndexes: COLLECTION, index: PLAIN_INDEX });
    await prisma.$runCommandRaw({
      createIndexes: COLLECTION,
      indexes: [{ key: { assignmentId: 1 }, name: RETIRED_INDEX, sparse: true, unique: true }]
    });
    expect(await listIndexNames(COLLECTION)).toContain(RETIRED_INDEX);

    await ensureDatabaseIndexes(prisma);

    const names = await listIndexNames(COLLECTION);
    expect(names).toContain(PLAIN_INDEX);
    expect(names).not.toContain(RETIRED_INDEX);
  });
});
