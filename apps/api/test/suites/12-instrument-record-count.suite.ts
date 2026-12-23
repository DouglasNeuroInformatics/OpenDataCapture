import { randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { expect, it } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';
import { InstrumentRecordsService } from '@/instrument-records/instrument-records.service';

import { defineSuite } from '../helpers';

export default defineSuite('instrument record count', function () {
  it('should leave out only a record whose file upload never finished, and so keep one stored before the pending field existed', async () => {
    const prisma: RuntimePrismaClient = this.app.get(PRISMA_CLIENT_TOKEN);
    const { id: groupId } = await prisma.group.create({
      data: {
        name: `Record Count ${randomUUID()}`,
        settings: { defaultIdentificationMethod: 'PERSONAL_INFO' },
        type: 'RESEARCH'
      }
    });
    const { id: subjectId } = await prisma.subject.create({
      data: { groupIds: [groupId], id: `record-count-${randomUUID()}` }
    });
    const { id: instrumentId } = await prisma.instrument.create({
      data: { bundle: '{}', groupIds: [], id: `record-count-${randomUUID()}` }
    });
    const { id: sessionId } = await prisma.session.create({
      data: { date: new Date(), groupId, subjectId, type: 'IN_PERSON' }
    });
    for (const pending of [undefined, null, false, true]) {
      await prisma.instrumentRecord.create({
        data: { date: new Date(), groupId, instrumentId, pending, sessionId, subjectId }
      });
    }

    await expect(this.app.get(InstrumentRecordsService).count({ groupId })).resolves.toBe(3);
  });
});
