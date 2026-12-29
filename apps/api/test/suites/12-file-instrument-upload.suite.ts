import { expect, it } from 'vitest';

import { defineSuite } from '../helpers';

/** A file instrument with two groups of one name, importing zod as `scoreFormBundle` does and for the same reason. */
const sharedBasenameBundle = `(async () => {
  const { z } = await import(${JSON.stringify(import.meta.resolve('zod/v4'))});
  const group = { basename: 'scan', count: { max: 1, min: 1 }, label: 'Scan', type: null };
  return {
    __runtimeVersion: 1,
    content: { fileGroups: [group, group] },
    details: { description: 'Two groups of one name', license: 'Apache-2.0', title: 'Shared Basename' },
    internal: { edition: 1, name: 'SHARED_BASENAME' },
    kind: 'FILE',
    language: 'en',
    measures: null,
    tags: [],
    validationSchema: z.any()
  };
})()`;

export default defineSuite('file instrument upload', function () {
  it('should refuse a bundle with two file groups of the same name, pointing its author at the second', async () => {
    const login = await this.app.inject({
      method: 'POST',
      payload: { password: 'DataCapture2025_Test', username: 'admin' },
      url: '/v1/auth/login'
    });
    const response = await this.app.inject({
      headers: { authorization: `Bearer ${login.json<{ accessToken: string }>().accessToken}` },
      method: 'POST',
      payload: { bundle: sharedBasenameBundle },
      url: '/v1/instruments'
    });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ issues: [{ path: ['content', 'fileGroups', 1, 'basename'] }] });
  });
});
