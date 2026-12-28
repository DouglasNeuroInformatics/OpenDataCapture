import { z } from 'zod/v4';

import {
  $AuthoredLocalizedString,
  $BaseModel,
  $DateLike,
  $LocalizedString,
  $RegexString,
  $SeriesCompletionAnimation
} from '../core/core.js';
import { $SubjectIdentificationMethod } from '../subject/subject.js';

const $GroupSettings = z.object({
  defaultIdentificationMethod: $SubjectIdentificationMethod,
  idValidationRegex: $RegexString.nullish(),
  idValidationRegexErrorMessage: $LocalizedString.nullish(),
  minimumAge: z.number().int().positive().nullish(),
  /**
   * The celebration drawn when this group's subjects finish a series instrument, overriding the
   * instance-wide setting. Unset leaves the group on whatever the instance draws.
   */
  seriesCompletionAnimation: $SeriesCompletionAnimation.nullish(),
  sessionInstrumentId: z.string().nullish(),
  subjectIdDisplayLength: z.number().nullish()
});

const $GroupType = z.enum(['CLINICAL', 'RESEARCH']);

/**
 * A named remote-assignment email template authored by a group manager. Bodies support the
 * `{{url}}` and `{{expiresAt}}` placeholders. Subject and body must each carry content in at
 * least one language: a stored template with neither would otherwise reach a participant as an
 * empty subject over a bare link, reported as sent.
 */
const $GroupEmailTemplate = z.object({
  body: $AuthoredLocalizedString,
  id: z.string().min(1),
  name: z.string().min(1),
  subject: $AuthoredLocalizedString
});

export type GroupSettings = z.infer<typeof $GroupSettings>;

export type GroupEmailTemplate = z.infer<typeof $GroupEmailTemplate>;

export type Group = z.infer<typeof $Group>;
export const $Group = $BaseModel.extend({
  accessibleInstrumentIds: z.array(z.string()),
  /** The id of the template within `emailTemplates` sent by default with a remote assignment, if any */
  activeAssignmentEmailTemplateId: z.string().nullish(),
  /** When an administrator archived the group, which then grants its members nothing; unset while active */
  archivedAt: $DateLike.nullish(),
  /** Group-manager-authored remote-assignment email templates for this group's participants */
  emailTemplates: z.array($GroupEmailTemplate).optional(),
  instrumentRepoIds: z.array(z.string()),
  name: z.string().min(1),
  settings: $GroupSettings,
  subjectIds: z.array(z.string()),
  type: $GroupType,
  userIds: z.array(z.string())
});

export type $CreateGroupData = z.infer<typeof $CreateGroupData>;
export const $CreateGroupData = z.object({
  name: z.string().min(1),
  // The session instrument must be one the group can access, which is checked only when a group is
  // updated, so a group is created without one.
  settings: $GroupSettings.omit({ sessionInstrumentId: true }).optional(),
  type: $GroupType
});

export type $UpdateGroupData = z.infer<typeof $UpdateGroupData>;
export const $UpdateGroupData = $Group
  .omit({
    // Archiving is an administrator's alone, through its own routes. A group manager may update
    // their own groups, so this route must not be a way to archive or unarchive one.
    archivedAt: true,
    subjectIds: true,
    userIds: true
  })
  .extend({
    settings: $GroupSettings.partial()
  })
  .partial()
  .extend({
    /**
     * The `updatedAt` of the group revision this update was composed against. The server rejects
     * the write when the group has moved on since.
     */
    expectedUpdatedAt: $DateLike.optional(),
    /**
     * Refused rather than dropped, so a client that sends one is not told that it worked. Custom
     * subject ids are stored with the name of their group in them, so after a rename the ids entered
     * would no longer be those of the subjects already stored, or could be those of another group's.
     */
    name: z.never({ error: 'The name of a group cannot be changed' }).optional()
  })
  .check((ctx) => {
    // `accessibleInstrumentIds` and `emailTemplates` are each replaced wholesale from the client's
    // cached copy, so without a revision to check against, two managers editing concurrently would
    // each silently discard the other's. `instrumentRepoIds` is replaced the same way and is not
    // required to name one: its only client, the admin groups page, does not send one yet, and
    // requiring it here would refuse every repository assignment.
    const replacesInstrumentsOrTemplates =
      ctx.value.accessibleInstrumentIds !== undefined || ctx.value.emailTemplates !== undefined;
    if (replacesInstrumentsOrTemplates && !ctx.value.expectedUpdatedAt) {
      ctx.issues.push({
        code: 'custom',
        input: ctx.value.expectedUpdatedAt,
        message: 'expectedUpdatedAt is required when updating accessibleInstrumentIds or emailTemplates',
        path: ['expectedUpdatedAt']
      });
    }
  });
