import { describe, expect, it } from 'vitest';

import { MAX_PASSWORD_LENGTH } from '../../user/user.js';
import { $LoginCredentials } from '../auth.js';

describe('$LoginCredentials', () => {
  it('should accept a non-empty username and password', () => {
    expect($LoginCredentials.safeParse({ password: 'hunter2', username: 'admin' }).success).toBe(true);
  });
  it('should reject an empty username', () => {
    expect($LoginCredentials.safeParse({ password: 'hunter2', username: '' }).success).toBe(false);
  });
  it('should reject an empty password', () => {
    expect($LoginCredentials.safeParse({ password: '', username: 'admin' }).success).toBe(false);
  });
  it('should accept a password longer than a new one may be, so an account given one before that limit can still sign in and replace it', () => {
    const password = 'a'.repeat(MAX_PASSWORD_LENGTH + 1);
    expect($LoginCredentials.safeParse({ password, username: 'admin' }).success).toBe(true);
  });
});
