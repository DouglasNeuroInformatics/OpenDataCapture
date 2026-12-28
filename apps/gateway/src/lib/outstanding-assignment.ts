import type { UnavailableReason } from '@/components/Unavailable';
import type { AssignmentExpiry } from '@/lib/assignment-expiry';
import { prisma } from '@/lib/prisma';
import { HttpException } from '@/utils/http-exception';

class AssignmentUnavailableException extends HttpException {
  constructor(
    status: number,
    message: string,
    public readonly reason: UnavailableReason
  ) {
    super(status, message, { code: reason });
  }
}

/**
 * Finds an assignment that has been neither completed nor closed by its expiry. Its page stops opening
 * before what one already open sends stops being accepted, so the caller says which applies.
 */
async function findOutstandingAssignment(id: string, isClosed: (expiry: AssignmentExpiry) => boolean) {
  const assignment = await prisma.remoteAssignmentModel.findFirst({
    where: { id }
  });
  if (!assignment) {
    throw new AssignmentUnavailableException(404, `Failed to Find Assignment with ID: ${id}`, 'ASSIGNMENT_NOT_FOUND');
  } else if (assignment.completedAt) {
    throw new AssignmentUnavailableException(
      409,
      `Assignment Already Completed with ID: ${id}`,
      'ASSIGNMENT_COMPLETED'
    );
  } else if (isClosed(assignment)) {
    throw new AssignmentUnavailableException(410, `Assignment Expired with ID: ${id}`, 'ASSIGNMENT_EXPIRED');
  }
  return assignment;
}

export { AssignmentUnavailableException, findOutstandingAssignment };
