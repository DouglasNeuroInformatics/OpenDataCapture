import type { FileInstrument, InstrumentLanguage } from '@opendatacapture/runtime-core';
import { FILE_TYPES } from '@opendatacapture/runtime-core/constants';
import { z } from 'zod/v4';

import { $$InstrumentUIOption, $$ScalarInstrument } from './instrument.base.js';

type $FileType = z.infer<typeof $FileType>;
const $FileType = z.enum(
  [FILE_TYPES.binary, FILE_TYPES.documents, FILE_TYPES.images, FILE_TYPES.spreadsheets, FILE_TYPES.structured].flat()
) satisfies z.ZodType<FileInstrument.FileType>;

const $$FileGroup = <TLanguage extends InstrumentLanguage>(language?: TLanguage) => {
  return z.object({
    basename: z.string(),
    count: z.object({
      max: z.int().positive(),
      min: z.int().nonnegative()
    }),
    label: $$InstrumentUIOption(z.string(), language),
    type: $FileType.nullable()
  }) satisfies z.ZodType<FileInstrument.FileGroup>;
};

const $$FileInstrument = <TLanguage extends InstrumentLanguage>(language?: TLanguage) => {
  return $$ScalarInstrument(language).extend({
    content: z.object({
      fileGroups: z.array($$FileGroup(language))
    }),
    kind: z.literal('FILE')
  }) satisfies z.ZodType<FileInstrument<TLanguage>>;
};

/**
 * What a file instrument must also satisfy when it is first stored. Kept out of `$$FileInstrument`,
 * which has to accept the instruments stored before these rules.
 */
const $NewFileInstrument = $$FileInstrument().check((ctx) => {
  const basenames = new Set<string>();
  ctx.value.content.fileGroups.forEach(({ basename, count }, index) => {
    if (count.min > count.max) {
      ctx.issues.push({
        code: 'custom',
        input: count.min,
        message: `Minimum count (${count.min}) must not exceed the maximum (${count.max})`,
        path: ['content', 'fileGroups', index, 'count', 'min']
      });
    }
    // The renderer looks groups up by basename on plain objects, which inherit these names, and axios
    // leaves a key named `prototype` out of a request.
    if (basename in Object.prototype || basename === 'prototype') {
      ctx.issues.push({
        code: 'custom',
        input: basename,
        message: `'${basename}' is reserved and cannot be a basename`,
        path: ['content', 'fileGroups', index, 'basename']
      });
    }
    if (basenames.has(basename)) {
      ctx.issues.push({
        code: 'custom',
        input: basename,
        message: `Another file group already has the basename '${basename}'`,
        path: ['content', 'fileGroups', index, 'basename']
      });
    }
    basenames.add(basename);
  });
});

export { $$FileInstrument, $NewFileInstrument };
