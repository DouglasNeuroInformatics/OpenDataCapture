import { encodeShareURL, InvalidShareURLError } from '@opendatacapture/playground-url';
import { describe, expect, it } from 'vitest';

import { readSharedInstrument } from '../share';

const instrument = { files: [{ content: 'export default {};', name: 'index.ts' }], label: 'Mine' };

describe('readSharedInstrument', () => {
  it('should give the editor, preview and query string links to one snapshot the same key, so each recognizes what another opened', async () => {
    const editorLink = encodeShareURL(instrument);
    const queryStringLink = new URL(editorLink.origin);
    queryStringLink.search = editorLink.hash.slice(1);
    const sharedInstrument = await readSharedInstrument(editorLink);
    expect(sharedInstrument).toMatchObject({ ...instrument, isFullscreen: false });
    await expect(readSharedInstrument(encodeShareURL({ ...instrument, fullscreen: true }))).resolves.toEqual({
      ...sharedInstrument,
      isFullscreen: true
    });
    await expect(readSharedInstrument(queryStringLink)).resolves.toEqual(sharedInstrument);
  });

  it.each([
    ['label', { ...instrument, label: 'Other' }],
    ['files', { ...instrument, files: [{ content: '', name: 'index.ts' }] }]
  ])('should give links whose %s differ different keys, so each opens its own instrument', async (_, other) => {
    const [sharedInstrument, otherSharedInstrument] = await Promise.all(
      [instrument, other].map((item) => readSharedInstrument(encodeShareURL(item)))
    );
    expect(sharedInstrument?.shareKey).not.toBe(otherSharedInstrument?.shareKey);
  });

  it('should reject a link that lost its label, which is otherwise taken for a URL that carries nothing', async () => {
    const { href } = encodeShareURL(instrument);
    await expect(readSharedInstrument(new URL(href.slice(0, href.indexOf('&label='))))).rejects.toThrow(
      InvalidShareURLError
    );
  });

  it('should read nothing from a URL that carries no instrument', async () => {
    await expect(readSharedInstrument(new URL('https://playground.opendatacapture.org'))).resolves.toBeNull();
  });
});
