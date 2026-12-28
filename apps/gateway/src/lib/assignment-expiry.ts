import { getAssignmentCutoff } from '@opendatacapture/schemas/assignment';
import type { Assignment, AssignmentStatus } from '@opendatacapture/schemas/assignment';

type Expiry = Pick<Assignment, 'expiresAt' | 'expiryTimeZone'>;

/** How long after its link stops opening an assignment accepts the answers of a page already open. */
const SUBMISSION_GRACE_PERIOD_MILLISECONDS = 2 * 60 * 60 * 1000;

/**
 * How much later still an assignment is reported as expired. The API then imports what was submitted
 * and deletes the rest, which must not overtake the last submission while it is being stored.
 */
const REPORT_DELAY_MILLISECONDS = 60 * 1000;

const isPastCutoffBy = (milliseconds: number, expiry: Expiry) => {
  return Date.now() >= getAssignmentCutoff(expiry).getTime() + milliseconds;
};

export const isClosedToVisitors = (expiry: Expiry) => isPastCutoffBy(0, expiry);

export const isClosedToSubmissions = (expiry: Expiry) => isPastCutoffBy(SUBMISSION_GRACE_PERIOD_MILLISECONDS, expiry);

/** The status the API acts on. An assignment that expires is not written to, so its stored status stays as it is. */
export function resolveAssignmentStatus({
  status,
  ...expiry
}: Expiry & { status: AssignmentStatus }): AssignmentStatus {
  const isExpired = isPastCutoffBy(SUBMISSION_GRACE_PERIOD_MILLISECONDS + REPORT_DELAY_MILLISECONDS, expiry);
  return status === 'OUTSTANDING' && isExpired ? 'EXPIRED' : status;
}
