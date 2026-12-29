import { $NumberLike } from '@douglasneuroinformatics/libjs';
import { z } from 'zod/v4';

import { $ObjectId } from '../core/core.js';
import { $Group } from '../group/group.js';
import { $User } from '../user/user.js';

export type $AuditLogAction = z.infer<typeof $AuditLogAction>;
export const $AuditLogAction = z.enum(['CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'SEND_EMAIL', 'ARCHIVE', 'UNARCHIVE']);

export type $AuditLogEntity = z.infer<typeof $AuditLogEntity>;
export const $AuditLogEntity = z.enum([
  'ASSIGNMENT',
  'GROUP',
  'INSTRUMENT_RECORD',
  'INSTRUMENT',
  'SUBJECT',
  'SESSION',
  'USER'
]);

export type AuditedEntity = keyof typeof AUDITED_ACTIONS;

export type AuditedAction<TEntity extends AuditedEntity = AuditedEntity> = (typeof AUDITED_ACTIONS)[TEntity][number];

/**
 * The (entity, action) pairs the API writes. `AuditLogger.log` accepts no other pair, and the audit
 * log page offers no other filter. The two enums above are wider, because they also parse what the
 * stored rows hold.
 */
export const AUDITED_ACTIONS = {
  ASSIGNMENT: ['CREATE', 'DELETE', 'SEND_EMAIL', 'UPDATE'],
  GROUP: ['ARCHIVE', 'CREATE', 'UNARCHIVE', 'UPDATE'],
  INSTRUMENT: ['ARCHIVE', 'CREATE', 'DELETE', 'UNARCHIVE'],
  INSTRUMENT_RECORD: ['DELETE', 'UPDATE'],
  SUBJECT: ['DELETE', 'UPDATE'],
  USER: ['ARCHIVE', 'CREATE', 'LOGIN', 'UNARCHIVE', 'UPDATE']
} as const satisfies { [TEntity in $AuditLogEntity]?: readonly $AuditLogAction[] };

/** The number of audit logs shown per page, matching the page size used by the client's data table. */
export const AUDIT_LOGS_PAGE_SIZE = 10;

/** Upper bound on `limit`, so a single request can never load an unbounded slice of the collection. */
export const AUDIT_LOGS_MAX_PAGE_SIZE = 1000;

/** The filters that live in the client's URL. Pagination and sorting are not included, because the
 * data table always mounts at the first page in its unsorted state and cannot be told otherwise. */
export type $AuditLogsQuerySearchParams = z.infer<typeof $AuditLogsQuerySearchParams>;
export const $AuditLogsQuerySearchParams = z.object({
  action: $AuditLogAction.optional(),
  entity: $AuditLogEntity.optional(),
  groupId: $ObjectId.optional(),
  userId: $ObjectId.optional()
});

export type $AuditLogsSortBy = z.infer<typeof $AuditLogsSortBy>;
export const $AuditLogsSortBy = z.enum(['action', 'entity', 'group', 'timestamp', 'user']);

export type $AuditLogsQueryParams = z.infer<typeof $AuditLogsQueryParams>;
export const $AuditLogsQueryParams = $AuditLogsQuerySearchParams.extend({
  limit: $NumberLike.pipe(z.number().int().positive().max(AUDIT_LOGS_MAX_PAGE_SIZE)).default(AUDIT_LOGS_PAGE_SIZE),
  page: $NumberLike.pipe(z.number().int().positive()).default(1),
  sortBy: $AuditLogsSortBy.default('timestamp'),
  sortOrder: z.enum(['asc', 'desc']).default('desc')
});

export type $AuditLog = z.infer<typeof $AuditLog>;
export const $AuditLog = z.object({
  action: $AuditLogAction,
  entity: $AuditLogEntity,
  group: $Group.pick({ name: true }).nullish(),
  id: z.string(),
  /** Action-specific facts (e.g. the recipient and assignment of a SEND_EMAIL) the fixed columns cannot carry */
  metadata: z.record(z.string(), z.unknown()).nullish(),
  timestamp: z.int(),
  user: $User.pick({ username: true }).nullish()
});

export type $AuditLogsPage = z.infer<typeof $AuditLogsPage>;
export const $AuditLogsPage = z.object({
  data: z.array($AuditLog),
  pageCount: z.int().nonnegative(),
  total: z.int().nonnegative()
});
