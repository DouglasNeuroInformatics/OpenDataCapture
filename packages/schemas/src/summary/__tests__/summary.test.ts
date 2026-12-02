import { describe, expect, it } from 'vitest';

import { $Summary, $SummaryQueryParams } from '../summary.js';

describe('$Summary', () => {
  it('should parse a valid summary', async () => {
    await expect(
      $Summary.parseAsync({
        counts: {
          instruments: 0,
          records: 0,
          sessions: 0,
          subjects: 0,
          users: 0
        },
        trends: {
          records: [
            { timestamp: 0, value: 0 },
            { timestamp: 0, value: 0 }
          ],
          sessions: [
            { timestamp: 0, value: 0 },
            { timestamp: 0, value: 0 }
          ],
          subjects: [
            { timestamp: 0, value: 0 },
            { timestamp: 0, value: 0 }
          ]
        }
      })
    ).resolves.toBeTypeOf('object');
  });
  it('should reject a summary with negative values', async () => {
    await expect(() => {
      return $Summary.parseAsync({
        counts: {
          instruments: -1,
          records: 0,
          sessions: 0,
          subjects: 0,
          users: 0
        },
        trends: {
          records: [],
          sessions: [],
          subjects: []
        }
      });
    }).rejects.toThrowError('Too small: expected number to be >=0');
  });
  it('should reject a summary with a NaN value', async () => {
    await expect(() => {
      return $Summary.parseAsync({
        counts: {
          instruments: 0,
          records: 0,
          sessions: 0,
          subjects: NaN,
          users: 0
        },
        trends: {
          records: [],
          sessions: [],
          subjects: []
        }
      });
    }).rejects.toThrowError('expected number, received NaN');
  });
});

describe('$SummaryQueryParams', () => {
  it('should accept the query with no group', () => {
    expect($SummaryQueryParams.safeParse({}).success).toBe(true);
  });

  it('should accept an ObjectID as the group', () => {
    expect($SummaryQueryParams.parse({ groupId: '507f1f77bcf86cd799439011' }).groupId).toBe('507f1f77bcf86cd799439011');
  });

  it('should reject a malformed group, which would otherwise reach the database and fail as a server error', () => {
    expect($SummaryQueryParams.safeParse({ groupId: 'abc' }).success).toBe(false);
  });
});
