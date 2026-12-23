import { describe, expect, it } from 'vitest';

import { $CreateSessionData, $Session } from '../session.js';

const nextYear = new Date(Date.now() + 365 * 86_400_000);

describe('$CreateSessionData', () => {
  const data = { date: new Date(), groupId: null, subjectData: { id: 'subject-1' }, type: 'IN_PERSON' };

  it('should accept a session dated now', () => {
    expect($CreateSessionData.safeParse(data).success).toBe(true);
  });

  it('should reject a future date, since a session is dated when it took place', () => {
    const result = $CreateSessionData.safeParse({ ...data, date: nextYear });
    expect(result.error?.issues).toMatchObject([{ path: ['date'] }]);
  });
});

describe('$Session', () => {
  it('should accept a future date, so a session stored before they were refused can still be read', () => {
    expect(
      $Session.safeParse({
        createdAt: '2024-01-01T00:00:00.000Z',
        date: nextYear,
        groupId: null,
        id: 'session-1',
        subject: null,
        subjectId: 'subject-1',
        type: 'RETROSPECTIVE',
        updatedAt: '2024-01-01T00:00:00.000Z'
      }).success
    ).toBe(true);
  });
});
