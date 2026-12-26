import { randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { beforeAll, expect, it } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';
import { InstrumentsService } from '@/instruments/instruments.service';

import { defineSuite, scoreFormBundle } from '../helpers';

const ITEM_NAMES = ['KEY_CHANGE_FIRST', 'KEY_CHANGE_SECOND'] as const;

/** A series over `ITEM_NAMES`, as a bundle; a series names its items and holds no schema of its own. */
function seriesBundle(title: string) {
  return `(async () => ({
    __runtimeVersion: 1,
    content: ${JSON.stringify(ITEM_NAMES.map((name) => ({ edition: 1, name })))},
    details: { description: 'A series', license: 'Apache-2.0', title: ${JSON.stringify(title)} },
    kind: 'SERIES',
    language: 'en',
    tags: []
  }))()`;
}

/**
 * An instrument's id is hashed with SECRET_KEY, so instruments stored before the key changed sit under
 * ids the current key does not derive. These are stored as a release before `name`, `edition` and
 * `seriesDigest` existed left them, then labelled the way the API labels them at startup.
 */
export default defineSuite('instrument key change', function () {
  let instruments: InstrumentsService;
  let prisma: RuntimePrismaClient;
  const seriesId = `key-change-series-${randomUUID()}`;
  const seriesTitle = `Series ${seriesId}`;

  beforeAll(async () => {
    instruments = this.app.get(InstrumentsService);
    prisma = this.app.get(PRISMA_CLIENT_TOKEN);
    for (const name of ITEM_NAMES) {
      await prisma.instrument.create({ data: { bundle: scoreFormBundle(name), id: `old-key-${name}` } });
    }
    await prisma.instrument.create({ data: { bundle: seriesBundle(seriesTitle), id: seriesId } });
    await instruments.onModuleInit();
  });

  it('should serve a series whose items are stored under ids the current key does not derive', async () => {
    await expect(instruments.findBundleById(seriesId)).resolves.toMatchObject({
      items: ITEM_NAMES.map((name) => ({ id: `old-key-${name}` })),
      kind: 'SERIES'
    });
  });

  it('should refuse a re-upload of such an instrument, naming the id it is stored under', async () => {
    await expect(instruments.create({ bundle: scoreFormBundle(ITEM_NAMES[0]) })).rejects.toThrow(
      `Instrument with ID 'old-key-${ITEM_NAMES[0]}' already exists!`
    );
  });

  it('should refuse a re-upload of such a series, naming the id it is stored under', async () => {
    await expect(instruments.create({ bundle: seriesBundle(seriesTitle) })).rejects.toThrow(
      `Instrument with ID '${seriesId}' already exists!`
    );
  });

  // Prisma reads an unset field back as null, so only `isSet` tells a labelled series from one the
  // next start would evaluate again.
  it('should label a series, so the next start does not evaluate it again', async () => {
    await expect(prisma.instrument.count({ where: { id: seriesId, name: { isSet: false } } })).resolves.toBe(0);
  });
});
