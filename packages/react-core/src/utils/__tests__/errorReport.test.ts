import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';

import { toErrorReport } from '../errorReport';

const createAxiosError = (url: string) => {
  const config = {
    data: JSON.stringify({ password: 'my-password' }),
    headers: new AxiosHeaders({ Authorization: 'Bearer my-token' }),
    method: 'patch',
    params: { search: 'my-search' },
    sentAccessToken: 'my-token',
    url
  };
  return new AxiosError('Request failed', AxiosError.ERR_BAD_RESPONSE, config, undefined, {
    config,
    data: { message: 'my-response' },
    headers: {},
    status: 500,
    statusText: 'Internal Server Error'
  });
};

describe('toErrorReport', () => {
  it('should describe an error by its name, message and stack', () => {
    const error = new TypeError('boom');
    expect(toErrorReport(error)).toEqual({ message: 'boom', name: 'TypeError', stack: error.stack });
  });

  it('should identify a failed request without its headers, parameters or body, which hold credentials and submitted data', () => {
    const error = createAxiosError('/v1/users/1');
    expect(toErrorReport(error)).toEqual({
      code: 'ERR_BAD_RESPONSE',
      message: 'Request failed',
      name: 'AxiosError',
      request: { method: 'patch', path: '/v1/users/1' },
      stack: error.stack,
      status: 500
    });
  });

  it('should keep a subject identifier in the path, so an administrator can find the request in the API log', () => {
    const report = toErrorReport(createAxiosError('/v1/subjects/GROUP$1'));
    expect(report.request?.path).toBe('/v1/subjects/GROUP$1');
  });

  it.each([
    ['cancellation', '/v1/assignments/0b8f3a52-6c1d-4e7f-9a20-5d4c3b2a1f00', '/v1/assignments/:id'],
    ['email', '/v1/assignments/0b8f3a52-6c1d-4e7f-9a20-5d4c3b2a1f00/email', '/v1/assignments/:id/email']
  ])('should leave the ID of an assignment out of its refused %s, since the ID alone opens it', (_, url, path) => {
    const report = toErrorReport(new Error('boom', { cause: createAxiosError(url) }));
    expect(report.cause?.request?.path).toBe(path);
    expect(JSON.stringify(report)).not.toContain('0b8f3a52');
  });

  it('should keep the path of a bulk assignment request, which has no ID to leave out', () => {
    const report = toErrorReport(createAxiosError('/v1/assignments/bulk/email'));
    expect(report.request?.path).toBe('/v1/assignments/bulk/email');
  });

  it('should reduce the URL of a failed request to its path, since the rest of it can hold credentials too', () => {
    const report = toErrorReport(createAxiosError('https://user:my-password@example.org/v1/users?token=my-token#hash'));
    expect(report.request?.path).toBe('/v1/users');
  });

  it('should describe a request that failed before it had a configuration', () => {
    expect(toErrorReport(new AxiosError('Request failed'))).toMatchObject({ message: 'Request failed', request: {} });
  });

  it('should apply the same limits to a cause, since an error can wrap a failed request', () => {
    const cause = createAxiosError('/v1/users/1');
    const report = toErrorReport(new Error('boom', { cause }));
    expect(report.cause).toEqual(toErrorReport(cause));
  });

  it('should stop at a cause already described, so an error that causes itself still has a report', () => {
    const cause = new Error('inner');
    const error = new Error('outer', { cause });
    cause.cause = error;
    expect(toErrorReport(error).cause).toMatchObject({ cause: undefined, message: 'inner' });
  });

  it('should report a thrown string as the message', () => {
    expect(toErrorReport('boom')).toEqual({ message: 'boom' });
  });

  it('should name only the type of a thrown object, since its contents are unknown', () => {
    expect(toErrorReport({ password: 'my-password' })).toEqual({ message: '[object Object]' });
  });
});
