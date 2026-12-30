import express from 'express';
import type { RequestHandler } from 'express';

import { HttpException } from '@/utils/http-exception';

function hasStatus(error: unknown): error is { status: number } {
  return typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number';
}

/**
 * Parses a JSON body of at most `limit`, which a compressed body is held to once inflated. Whatever the
 * parser refuses is a fault in the request, so the error handler is given the parser's status. The
 * parser's error is replaced and not edited, since every property of a logged error is written: for a
 * body that is not JSON it carries the whole text as `body` and quotes it in its message and stack.
 */
export function createJsonBodyMiddleware({ limit }: { limit: string }): RequestHandler {
  const parseJsonBody = express.json({ limit });
  return (req, res, next) => {
    parseJsonBody(req, res, (error?: unknown) => {
      if (error === undefined) {
        next();
        return;
      }
      next(new HttpException(hasStatus(error) ? error.status : 400, 'Invalid Request Body'));
    });
  };
}
