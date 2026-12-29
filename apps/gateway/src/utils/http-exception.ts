import type { AssignmentRefusal } from '@opendatacapture/schemas/gateway';

export class HttpException extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly refusal?: AssignmentRefusal
  ) {
    super(message);
  }
}
