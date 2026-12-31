import { AxiosError } from 'axios';
import type { AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';

import { getSetupTokenRefusalCode } from '../setup-token-refusal';

const errorWithBody = (data: unknown) => {
  return new AxiosError('Forbidden', undefined, undefined, undefined, { data, status: 403 } as AxiosResponse);
};

describe('getSetupTokenRefusalCode', () => {
  it.each(['SETUP_TOKEN_INCORRECT', 'SETUP_TOKEN_NOT_DEFINED'])('should return the code %s the API sent', (code) => {
    expect(getSetupTokenRefusalCode(errorWithBody({ code, message: 'Refused' }))).toBe(code);
  });

  it.each([
    ['another refusal', errorWithBody({ message: 'Forbidden' })],
    ['a request that got no answer', new AxiosError('Network Error')],
    ['an error that is not from a request', new Error('SETUP_TOKEN_INCORRECT')]
  ])('should not take %s for a refused token', (_, error) => {
    expect(getSetupTokenRefusalCode(error)).toBeNull();
  });
});
