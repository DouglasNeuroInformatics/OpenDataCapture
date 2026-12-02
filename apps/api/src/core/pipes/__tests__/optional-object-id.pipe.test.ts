import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { OptionalObjectIdPipe } from '../optional-object-id.pipe';

describe('OptionalObjectIdPipe', () => {
  const pipe = new OptionalObjectIdPipe();

  it('should pass an omitted value through, so a query that leaves the parameter out is unaffected', async () => {
    await expect(pipe.transform(undefined)).resolves.toBeUndefined();
  });

  it.each(['507f1f77bcf86cd799439011', '507F1F77BCF86CD799439011'])('should accept the ObjectID %s', async (id) => {
    await expect(pipe.transform(id)).resolves.toBe(id);
  });

  it.each(['abc', '', '507f1f77bcf86cd79943901', '507f1f77bcf86cd7994390111', '507f1f77bcf86cd79943901g'])(
    'should answer 400 for the malformed value %j, rather than let Prisma fail with a server error',
    async (value) => {
      await expect(pipe.transform(value)).rejects.toThrow(BadRequestException);
    }
  );
});
