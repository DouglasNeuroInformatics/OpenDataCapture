import type { UnavailableReason } from '@/components/Unavailable';
import { isClosedToSubmissions, isClosedToVisitors } from '@/lib/assignment-expiry';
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

const createExpiredException = (id: string) => {
  return new AssignmentUnavailableException(410, `Assignment Expired with ID: ${id}`, 'ASSIGNMENT_EXPIRED');
};

async function findUncompletedAssignment(id: string) {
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
  }
  return assignment;
}

/** Finds an assignment its patient can still open. */
async function findOpenAssignment(id: string) {
  const assignment = await findUncompletedAssignment(id);
  if (isClosedToVisitors(assignment)) {
    throw createExpiredException(id);
  }
  return assignment;
}

/** Finds an assignment that accepts what its page sends, which one already open goes on doing for a while. */
async function findSubmittableAssignment(id: string) {
  const assignment = await findUncompletedAssignment(id);
  if (isClosedToSubmissions(assignment)) {
    throw createExpiredException(id);
  }
  return assignment;
}

export { AssignmentUnavailableException, findOpenAssignment, findSubmittableAssignment };
