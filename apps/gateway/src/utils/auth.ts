import crypto from 'node:crypto';

import type { Request } from 'express';

import { config } from '@/config';

export function generateToken(assignmentId: string) {
  return crypto
    .createHash('sha256')
    .update(config.apiKey + assignmentId, 'utf8')
    .digest()
    .toString('hex');
}

export function getBearerCredential({ headers }: Pick<Request, 'headers'>) {
  return headers.authorization?.match(/^Bearer (.+)$/i)?.at(1);
}
