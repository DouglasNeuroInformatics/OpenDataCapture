import { AxiosError } from 'axios';
import type { AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';

import { isCustomFieldsChangedError } from '../start-session-refusal';

const errorWithBody = (data: unknown) => {
  return new AxiosError('Conflict', undefined, undefined, undefined, { data, status: 409 } as AxiosResponse);
};

describe('isCustomFieldsChangedError', () => {
  it('should recognize the refusal by its code', () => {
    expect(isCustomFieldsChangedError(errorWithBody({ code: 'CUSTOM_FIELDS_CHANGED', message: 'Refused' }))).toBe(true);
  });

  it.each([
    ['another conflict', errorWithBody({ message: 'Conflict' })],
    ['a request that got no answer', new AxiosError('Network Error')],
    ['an error that is not from a request', new Error('CUSTOM_FIELDS_CHANGED')]
  ])('should not take %s for one', (_, error) => {
    expect(isCustomFieldsChangedError(error)).toBe(false);
  });
});
