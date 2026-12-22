import { encodeShareURL, InvalidShareURLError } from '@opendatacapture/playground-url';
import { describe, expect, it } from 'vitest';

import { readSharedInstrument } from '../share';

const instrument = { files: [{ content: 'export default {};', name: 'index.ts' }], label: 'Mine' };

describe('readSharedInstrument', () => {
  it('should read the instrument a link carries', () => {
    expect(readSharedInstrument(encodeShareURL(instrument))).toEqual(instrument);
  });

  it('should reject a link that lost its label, which is otherwise taken for a URL that carries nothing', () => {
    const { href } = encodeShareURL(instrument);
    expect(() => readSharedInstrument(new URL(href.slice(0, href.indexOf('&label='))))).toThrow(InvalidShareURLError);
  });

  it('should read nothing from a URL that carries no instrument', () => {
    expect(readSharedInstrument(new URL('https://playground.opendatacapture.org'))).toBeNull();
  });
});
