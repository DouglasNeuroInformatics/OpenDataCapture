import lz from 'lz-string';
import { describe, expect, it } from 'vitest';

import {
  decodeShareURL,
  DEFAULT_PLAYGROUND_URL,
  encodeShareURL,
  generatePlaygroundURL,
  InvalidShareURLError,
  isFullscreenShareURL,
  isShareURL
} from '../share-url.js';

import type { PlaygroundInstrument } from '../models.js';

const instrument: PlaygroundInstrument = {
  files: [
    { content: 'export default {};', name: 'index.ts' },
    { content: '{ "name": "test" }', name: 'meta.json' }
  ],
  label: 'My Instrument'
};

const encodedParams = new URLSearchParams(encodeShareURL(instrument).hash.slice(1));
const files = encodedParams.get('files')!;
const label = encodedParams.get('label')!;

function createShareURL(params: { files?: string; label?: string }): URL {
  const url = new URL(DEFAULT_PLAYGROUND_URL);
  url.hash = new URLSearchParams(params).toString();
  return url;
}

describe('encodeShareURL', () => {
  it('encodes against the hosted playground by default', () => {
    const url = encodeShareURL(instrument);
    expect(url.origin).toBe(DEFAULT_PLAYGROUND_URL);
  });

  it('should carry the payload in the fragment, so it is never sent to the server', () => {
    const url = encodeShareURL({ ...instrument, fullscreen: true });
    expect(url.search).toBe('');
    expect(url.hash).toMatch(/files=.+&label=.+&fullscreen=1/);
  });

  it('honours a custom base URL', () => {
    const url = encodeShareURL({ ...instrument, baseURL: 'http://localhost:5173' });
    expect(url.origin).toBe('http://localhost:5173');
  });

  it('reports the encoded byte size of the href', () => {
    const url = encodeShareURL(instrument);
    expect(url.size).toBe(new TextEncoder().encode(url.href).length);
  });

  it('omits the fullscreen flag unless requested', () => {
    expect(isFullscreenShareURL(encodeShareURL(instrument))).toBe(false);
    expect(isFullscreenShareURL(encodeShareURL({ ...instrument, fullscreen: true }))).toBe(true);
  });
});

describe('decodeShareURL', () => {
  it('round-trips an encoded instrument', () => {
    const decoded = decodeShareURL(encodeShareURL(instrument));
    expect(decoded).toEqual(instrument);
  });

  it('should round-trip an instrument larger than a server header limit', () => {
    const content = Array.from({ length: 5000 }, () => crypto.randomUUID()).join('\n');
    const largeInstrument = { ...instrument, files: [{ content, name: 'index.ts' }] };
    expect(decodeShareURL(encodeShareURL(largeInstrument))).toEqual(largeInstrument);
  });

  it('should still decode a query string link, so links shared before the fragment format keep working', () => {
    const url = new URL(DEFAULT_PLAYGROUND_URL);
    url.search = encodeShareURL({ ...instrument, fullscreen: true }).hash.slice(1);
    expect(decodeShareURL(url)).toEqual(instrument);
    expect(isFullscreenShareURL(url)).toBe(true);
  });

  it('should round-trip an empty label, which an encoded link may carry on purpose', () => {
    const unlabeledInstrument = { ...instrument, label: '' };
    expect(decodeShareURL(encodeShareURL(unlabeledInstrument))).toEqual(unlabeledInstrument);
  });

  it('returns null when no instrument is present', () => {
    expect(decodeShareURL(new URL(DEFAULT_PLAYGROUND_URL))).toBeNull();
  });

  it('should return null for a link without a label, as earlier versions do', () => {
    expect(decodeShareURL(createShareURL({ files }))).toBeNull();
  });

  it.each([
    ['whose label was cut short', { files, label: label.slice(0, 5) }],
    [
      'whose cut label still decompresses to part of the original',
      { files, label: lz.compressToEncodedURIComponent('Enhanced Demographics Questionnaire').slice(0, 48) }
    ],
    ['whose label does not decompress', { files, label: 'Demo' }],
    ['whose files were cut short', { files: files.slice(0, -20), label }],
    ['whose files do not decompress', { files: 'Demo', label }]
  ])('should reject a link %s, so the caller can tell the user it is broken', (_, params) => {
    expect(() => decodeShareURL(createShareURL(params))).toThrow(InvalidShareURLError);
  });

  it('should read a link whose escaped plus signs were unescaped, as some apps do when they pass a link on', () => {
    const instrumentWithPlus = { ...instrument, label: 'Größe' };
    const { hash } = encodeShareURL(instrumentWithPlus);
    expect(hash).toMatch(/label=.*%2B/);
    const url = new URL(DEFAULT_PLAYGROUND_URL);
    url.hash = hash.replaceAll('%2B', '+');
    expect(decodeShareURL(url)).toEqual(instrumentWithPlus);
  });

  it('should keep the reason a link could not be read as the cause of the error', () => {
    expect(() => decodeShareURL(createShareURL({ files: label, label }))).toThrow(
      expect.objectContaining({ cause: expect.any(SyntaxError) })
    );
  });
});

describe('isShareURL', () => {
  it('should recognize a link that lost its label, so the caller can tell the user it is incomplete', () => {
    expect(isShareURL(createShareURL({ files }))).toBe(true);
  });

  it('should not take a URL without files for a share link', () => {
    expect(isShareURL(new URL(DEFAULT_PLAYGROUND_URL))).toBe(false);
  });
});

describe('generatePlaygroundURL', () => {
  it('returns the href as a string', () => {
    expect(generatePlaygroundURL(instrument)).toBe(encodeShareURL(instrument).href);
  });
});
