import type { RequestHandler } from 'express';

import { config } from '@/config';
import { getBearerCredential } from '@/utils/auth';
import { HttpException } from '@/utils/http-exception';

export const apiKeyMiddleware: RequestHandler = (req, _, next) => {
  const isHealthCheck = req.originalUrl === '/api/healthcheck';
  if (!isHealthCheck && getBearerCredential(req) !== config.apiKey) {
    throw new HttpException(401, 'Unauthorized');
  }
  next();
};
