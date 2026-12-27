import { InjectModel } from '@douglasneuroinformatics/libnest';
import type { Model } from '@douglasneuroinformatics/libnest';
import { Injectable } from '@nestjs/common';
import type { AuditedAction, AuditedEntity } from '@opendatacapture/schemas/audit';

import type { RuntimePrismaClient } from '@/core/prisma';

type AuditLogParams = { groupId: null | string; metadata?: { [key: string]: string }; userId: string };

type AuditLogOptions = {
  /** The transaction to write the entry in, for one that must not be missing when the change is made. */
  transaction?: Pick<RuntimePrismaClient, 'auditLog'>;
};

/**
 * Inferred contravariantly, so the actions of a union of entities are the ones every member declares,
 * not those any one of them does.
 */
type SharedAuditedAction<TEntity extends AuditedEntity> = (
  TEntity extends unknown ? (action: AuditedAction<TEntity>) => void : never
) extends (action: infer TAction extends AuditedAction) => void
  ? TAction
  : never;

type UpdateAuditedEntity = {
  [TEntity in AuditedEntity]: 'UPDATE' extends AuditedAction<TEntity> ? TEntity : never;
}[AuditedEntity];

@Injectable()
export class AuditLogger {
  constructor(@InjectModel('AuditLog') private readonly auditLogModel: Model<'AuditLog'>) {}

  async log<TEntity extends AuditedEntity>(
    action: SharedAuditedAction<TEntity>,
    entity: TEntity,
    params: AuditLogParams,
    { transaction }: AuditLogOptions = {}
  ): Promise<void> {
    await (transaction?.auditLog ?? this.auditLogModel).create({
      data: {
        action,
        entity,
        group: params.groupId ? { connect: { id: params.groupId } } : undefined,
        metadata: params.metadata,
        timestamp: Date.now(),
        user: {
          connect: {
            id: params.userId
          }
        }
      }
    });
  }

  /**
   * Record an update by the names of the fields it changed, never their values: every admin reads
   * the log, and a record's values are clinical data. An update that changed nothing is not recorded.
   */
  async logUpdate(
    entity: UpdateAuditedEntity,
    fields: string[],
    params: AuditLogParams,
    options?: AuditLogOptions
  ): Promise<void> {
    if (fields.length === 0) {
      return;
    }
    await this.log(
      'UPDATE',
      entity,
      { ...params, metadata: { ...params.metadata, fields: fields.toSorted().join(',') } },
      options
    );
  }
}
