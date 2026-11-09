import { InjectModel } from '@douglasneuroinformatics/libnest';
import type { Model } from '@douglasneuroinformatics/libnest';
import { Injectable } from '@nestjs/common';
import type { AuditedAction, AuditedEntity } from '@opendatacapture/schemas/audit';

/**
 * Inferred contravariantly, so the actions of a union of entities are the ones every member declares,
 * not those any one of them does.
 */
type SharedAuditedAction<TEntity extends AuditedEntity> = (
  TEntity extends unknown ? (action: AuditedAction<TEntity>) => void : never
) extends (action: infer TAction extends AuditedAction) => void
  ? TAction
  : never;

@Injectable()
export class AuditLogger {
  constructor(@InjectModel('AuditLog') private readonly auditLogModel: Model<'AuditLog'>) {}

  async log<TEntity extends AuditedEntity>(
    action: SharedAuditedAction<TEntity>,
    entity: TEntity,
    params: { groupId: null | string; metadata?: { [key: string]: string }; userId: string }
  ): Promise<void> {
    await this.auditLogModel.create({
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
}
