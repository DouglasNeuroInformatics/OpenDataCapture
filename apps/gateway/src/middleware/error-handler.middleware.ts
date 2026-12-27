import type { ErrorRequestHandler } from 'express';

import { logger } from '@/logger';
import { HttpException } from '@/utils/http-exception';

export const errorHandlerMiddleware: ErrorRequestHandler = (err, _, res, next) => {
  logger.error(err);
  if (res.headersSent) {
    next(err);
    return;
  } else if (err instanceof HttpException) {
    res.status(err.status).send({ ...err.refusal, message: err.message, statusCode: err.status });
  } else {
    res.status(500).send({ message: 'Internal Server Error', statusCode: 500 });
  }
};
