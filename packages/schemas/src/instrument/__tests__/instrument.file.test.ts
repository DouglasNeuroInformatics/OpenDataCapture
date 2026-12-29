import { bilingualFileInstrument } from '@opendatacapture/instrument-stubs/file';
import type { FileInstrument } from '@opendatacapture/runtime-core';
import { describe, expect, it } from 'vitest';

import { $$FileInstrument, $NewFileInstrument } from '../instrument.file.js';

const createInstrument = (fileGroups: Pick<FileInstrument.FileGroup, 'basename' | 'count'>[]) => ({
  ...bilingualFileInstrument.instance,
  content: {
    fileGroups: fileGroups.map((fileGroup) => ({ ...fileGroup, label: { en: 'File', fr: 'Fichier' }, type: null }))
  }
});

const MIN_ABOVE_MAX = createInstrument([
  { basename: 'consent', count: { max: 1, min: 1 } },
  { basename: 'scan', count: { max: 1, min: 3 } }
]);

const SHARED_BASENAME = createInstrument([
  { basename: 'scan', count: { max: 1, min: 1 } },
  { basename: 'scan', count: { max: 2, min: 1 } }
]);

describe('$$FileInstrument', () => {
  it('should accept a minimum of zero, so an instrument can have an optional file group', () => {
    const instrument = createInstrument([{ basename: 'notes', count: { max: 2, min: 0 } }]);
    expect($$FileInstrument().safeParse(instrument).success).toBe(true);
  });

  it('should reject a maximum of zero, which the file picker would treat as no limit', () => {
    const instrument = createInstrument([{ basename: 'notes', count: { max: 0, min: 0 } }]);
    expect($$FileInstrument().safeParse(instrument).success).toBe(false);
  });

  it.each([
    ['a minimum above its maximum', MIN_ABOVE_MAX],
    ['a basename shared by two groups', SHARED_BASENAME]
  ])('should accept %s, since an instrument stored with it must keep working', (_, instrument) => {
    expect($$FileInstrument().safeParse(instrument).success).toBe(true);
  });
});

describe('$NewFileInstrument', () => {
  it('should accept file groups with their own basenames and satisfiable counts', () => {
    const instrument = createInstrument([
      { basename: 'scan', count: { max: 1, min: 1 } },
      { basename: 'notes', count: { max: 2, min: 0 } }
    ]);
    expect($NewFileInstrument.safeParse(instrument).success).toBe(true);
  });

  it('should reject a file group whose minimum count exceeds its maximum, since no upload could satisfy it', () => {
    expect($NewFileInstrument.safeParse(MIN_ABOVE_MAX).error?.issues).toMatchObject([
      { path: ['content', 'fileGroups', 1, 'count', 'min'] }
    ]);
  });

  it.each([
    ['constructor', 'every object inherits it, so the renderer would crash'],
    ['prototype', 'axios drops the key from a request, so the record would lose its files']
  ])("should reject the basename '%s', since %s", (basename) => {
    const instrument = createInstrument([
      { basename: 'scan', count: { max: 1, min: 1 } },
      { basename, count: { max: 1, min: 0 } }
    ]);
    expect($NewFileInstrument.safeParse(instrument).error?.issues).toMatchObject([
      { path: ['content', 'fileGroups', 1, 'basename'] }
    ]);
  });

  it('should reject two file groups with the same basename, since their uploads would overwrite each other', () => {
    expect($NewFileInstrument.safeParse(SHARED_BASENAME).error?.issues).toMatchObject([
      { path: ['content', 'fileGroups', 1, 'basename'] }
    ]);
  });
});
