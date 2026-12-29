import type { RequestHandler } from 'express';

import { generateToken, getBearerCredential } from '@/utils/auth';
import { HttpException } from '@/utils/http-exception';

/**
 * Belongs on the route itself, never on a router: `req.params` then holds the very id that the
 * handler goes on to write to.
 */
export const assignmentTokenMiddleware: RequestHandler<{ id: string }> = (req, _, next) => {
  if (getBearerCredential(req) !== generateToken(req.params.id)) {
    throw new HttpException(401, 'Unauthorized');
  }
  next();
};
