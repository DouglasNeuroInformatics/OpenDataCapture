import { describe, expect, it } from 'vitest';

import { $CreateGroupData, $UpdateGroupData } from '../group.js';

describe('$UpdateGroupData', () => {
  it('should require expectedUpdatedAt when emailTemplates is included', () => {
    const result = $UpdateGroupData.safeParse({
      emailTemplates: [{ body: { en: 'Body' }, id: 'template-1', name: 'Template', subject: { en: 'Subject' } }]
    });
    expect(result.success).toBe(false);
  });
  it('should accept emailTemplates when expectedUpdatedAt is included', () => {
    const result = $UpdateGroupData.safeParse({
      emailTemplates: [{ body: { en: 'Body' }, id: 'template-1', name: 'Template', subject: { en: 'Subject' } }],
      expectedUpdatedAt: '2024-01-01T00:00:00.000Z'
    });
    expect(result.success).toBe(true);
  });
  it('should require expectedUpdatedAt when accessibleInstrumentIds is included, so a stale selection cannot discard another manager', () => {
    expect($UpdateGroupData.safeParse({ accessibleInstrumentIds: ['instrument-1'] }).success).toBe(false);
  });
  it('should require expectedUpdatedAt when accessibleInstrumentIds is emptied, which revokes every instrument', () => {
    expect($UpdateGroupData.safeParse({ accessibleInstrumentIds: [] }).success).toBe(false);
  });
  it('should accept accessibleInstrumentIds when expectedUpdatedAt is included', () => {
    const result = $UpdateGroupData.safeParse({
      accessibleInstrumentIds: ['instrument-1'],
      expectedUpdatedAt: '2024-01-01T00:00:00.000Z'
    });
    expect(result.success).toBe(true);
  });
  it('should accept an update that replaces neither stored list', () => {
    expect($UpdateGroupData.safeParse({ type: 'RESEARCH' }).success).toBe(true);
  });
  it('should refuse a name and say so, since dropping it would answer a rename as though it had worked', () => {
    const result = $UpdateGroupData.safeParse({ name: 'New Name' });
    expect(result.error?.issues).toMatchObject([{ message: 'The name of a group cannot be changed', path: ['name'] }]);
  });
  it.each(['confetti', 'fireworks', 'balloons', 'ripple', 'stars', 'none'])(
    'should accept the series completion animation %s',
    (seriesCompletionAnimation) => {
      expect($UpdateGroupData.safeParse({ settings: { seriesCompletionAnimation } }).success).toBe(true);
    }
  );
  it('should accept a null series completion animation, which leaves the group on the instance setting', () => {
    expect($UpdateGroupData.safeParse({ settings: { seriesCompletionAnimation: null } }).success).toBe(true);
  });
  it('should reject an undeclared series completion animation', () => {
    expect($UpdateGroupData.safeParse({ settings: { seriesCompletionAnimation: 'sparkles' } }).success).toBe(false);
  });
  it.each([null, '2026-01-01T00:00:00.000Z'])(
    'should drop an archivedAt of %o, so a group manager cannot archive or unarchive a group by updating it',
    (archivedAt) => {
      expect($UpdateGroupData.parse({ archivedAt, type: 'RESEARCH' })).not.toHaveProperty('archivedAt');
    }
  );
});

describe('$CreateGroupData', () => {
  it('should drop a session instrument, so a group is never created requiring one it cannot access', () => {
    const data = $CreateGroupData.parse({
      name: 'New Group',
      settings: { defaultIdentificationMethod: 'CUSTOM_ID', sessionInstrumentId: 'instrument-1' },
      type: 'RESEARCH'
    });
    expect(data.settings).not.toHaveProperty('sessionInstrumentId');
  });
});
