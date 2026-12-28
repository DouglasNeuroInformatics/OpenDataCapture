import { z } from 'zod/v4';

import { $BaseModel, $CollectionDate, $DateLike, $Json } from '../core/core.js';
import { $CreateSubjectData, $Subject } from '../subject/subject.js';

export type SessionType = z.infer<typeof $SessionType>;
export const $SessionType = z.enum(['RETROSPECTIVE', 'IN_PERSON', 'REMOTE']);

export type Session = z.infer<typeof $Session>;
export const $Session = $BaseModel.extend({
  date: $DateLike,
  groupId: z.string().nullable(),
  subject: $Subject.nullable(),
  subjectId: z.string(),
  type: $SessionType,
  userId: z.string().nullish()
});

export type $CreateSessionData = z.infer<typeof $CreateSessionData>;
export const $CreateSessionData = z.object({
  date: $CollectionDate,
  groupId: z.string().nullable(),
  subjectData: $CreateSubjectData,
  type: $SessionType,
  username: z.string().nullish()
});

export type $StartSessionData = z.infer<typeof $StartSessionData>;
export const $StartSessionData = $CreateSessionData.extend({
  /**
   * The `revision` of the custom fields definition that the subject's id was derived from. Required
   * exactly when it was derived from one.
   */
  customFieldsRevision: z.string().optional(),
  // Required exactly when the session's group has a session instrument.
  sessionInstrumentAnswers: z.object({ data: $Json, instrumentId: z.string() }).optional()
});

/**
 * Why a session was not started, for the refusal that the Start Session page explains. Sent in the
 * response body, beside `message` and `statusCode`.
 */
export type StartSessionRefusal = z.infer<typeof $StartSessionRefusal>;
export const $StartSessionRefusal = z.object({ code: z.literal('CUSTOM_FIELDS_CHANGED') });

export type SessionWithUser = Session & {
  user: null | {
    username?: null | string;
  };
};
