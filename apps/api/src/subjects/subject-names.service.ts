import { InjectModel } from '@douglasneuroinformatics/libnest';
import type { Model } from '@douglasneuroinformatics/libnest';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

const WITH_SAVED_NAME: Prisma.SubjectWhereInput = {
  OR: [{ firstName: { not: null } }, { lastName: { not: null } }]
};

/**
 * Whether the instance saves subjects' first and last names, and the names it has saved. Unscoped,
 * since the setting covers every group and only an administrator changes it.
 */
@Injectable()
export class SubjectNamesService {
  constructor(
    @InjectModel('SetupState') private readonly setupStateModel: Model<'SetupState'>,
    @InjectModel('Subject') private readonly subjectModel: Model<'Subject'>
  ) {}

  async countSubjectsWithName(): Promise<number> {
    return this.subjectModel.count({ where: WITH_SAVED_NAME });
  }

  /** Not async, because a transaction takes only the promise Prisma itself returns. */
  deleteNames(where: Prisma.SubjectWhereInput = {}) {
    return this.subjectModel.updateMany({
      data: { firstName: { unset: true }, lastName: { unset: true } },
      where: { AND: [WITH_SAVED_NAME, where] }
    });
  }

  async isSavingEnabled(): Promise<boolean> {
    const setupState = await this.setupStateModel.findFirst({ select: { subjectIdentificationSettings: true } });
    // Setup stores false, so a missing value is an instance set up before the setting existed. It has
    // always saved names, and goes on doing so until an administrator decides otherwise.
    return setupState?.subjectIdentificationSettings?.isNameSavingEnabled ?? true;
  }
}
