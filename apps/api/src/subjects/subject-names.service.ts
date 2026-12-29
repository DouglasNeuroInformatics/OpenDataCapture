import { randomUUID } from 'node:crypto';

import { InjectPrismaClient } from '@douglasneuroinformatics/libnest';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type { RuntimePrismaClient } from '@/core/prisma';

/** The client, or the one a transaction runs its queries on. */
type SubjectNamesClient = Pick<RuntimePrismaClient, 'setupState' | 'subject'>;

const WITH_SAVED_NAME: Prisma.SubjectWhereInput = {
  OR: [{ firstName: { not: null } }, { lastName: { not: null } }]
};

/**
 * Whether the instance saves subjects' first and last names, and the names it has saved. Unscoped,
 * since the setting covers every group and only an administrator changes it.
 */
@Injectable()
export class SubjectNamesService {
  constructor(@InjectPrismaClient() private readonly prismaClient: RuntimePrismaClient) {}

  async countSubjectsWithName(): Promise<number> {
    return this.prismaClient.subject.count({ where: WITH_SAVED_NAME });
  }

  /** Belongs in the transaction that turns saving off, so that neither happens without the other. */
  async deleteAllNames(transaction: SubjectNamesClient): Promise<{ subjectCount: number }> {
    const { count } = await transaction.subject.updateMany({
      data: { firstName: { unset: true }, lastName: { unset: true } },
      where: WITH_SAVED_NAME
    });
    return { subjectCount: count };
  }

  async isSavingEnabled(client: SubjectNamesClient = this.prismaClient): Promise<boolean> {
    const setupState = await client.setupState.findFirst({ select: { subjectIdentificationSettings: true } });
    // An instance still being set up, which seeds the demo before it stores this document, is a new one.
    if (!setupState) {
      return false;
    }
    // Setup stores false, so a missing value is an instance set up before the setting existed. It has
    // always saved names, and goes on doing so until an administrator decides otherwise.
    return setupState.subjectIdentificationSettings?.isNameSavingEnabled ?? true;
  }

  /**
   * Whether names are saved, for a transaction that is about to save one. MongoDB does not detect that
   * a document a transaction read was changed by another, only that both wrote it. So this writes the
   * document the setting is on, and the transaction and one turning saving off cannot both commit
   * unless one started after the other ended.
   */
  async isSavingEnabledForWrite(transaction: SubjectNamesClient): Promise<boolean> {
    // A new value each time, since writing the value already there is not a write to MongoDB.
    await transaction.setupState.updateMany({ data: { latestSubjectNameWriteId: randomUUID() } });
    return this.isSavingEnabled(transaction);
  }
}
