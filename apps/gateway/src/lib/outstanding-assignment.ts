import type { UnavailableReason } from '@/components/Unavailable';
import { prisma } from '@/lib/prisma';
import { HttpException } from '@/utils/http-exception';

export class AssignmentUnavailableException extends HttpException {
  constructor(
    status: number,
    message: string,
    public readonly reason: UnavailableReason
  ) {
    super(status, message, { code: reason });
  }
}

/** Finds an assignment that still accepts submissions, whether its page is opened or something is sent to it. */
export async function findOutstandingAssignment(id: string) {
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
