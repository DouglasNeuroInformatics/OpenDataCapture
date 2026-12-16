import { describe, expect, it } from 'vitest';

import { editorFileToInput, resolveIndexFilename } from '../file';

describe('editorFileToInput', () => {
  it('should decode a base64 asset whose extension is upper case, so the bundler receives the image rather than its text', () => {
    expect(editorFileToInput({ content: 'AAEC', name: 'stim.PNG' }).content).toEqual(new Uint8Array([0, 1, 2]));
  });
});

describe('resolveIndexFilename', () => {
  it('should prefer the index file the bundler would build from', () => {
    const files = ['index.js', 'index.tsx', 'a.ts'].map((name) => ({ content: '', name }));
    expect(resolveIndexFilename(files)).toBe('index.tsx');
  });

  it('should return null when no file can be the index, so the editor can still hold the files', () => {
    expect(resolveIndexFilename([{ content: '', name: 'main.ts' }])).toBeNull();
  });
});
