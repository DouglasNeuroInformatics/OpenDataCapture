import { sha256 } from '@douglasneuroinformatics/libcrypto';
import {
  extractInputFileExtension,
  InstrumentBundlerError,
  resolveIndexInput
} from '@opendatacapture/instrument-bundler';
import type { BundlerInput } from '@opendatacapture/instrument-bundler';
import { match, P } from 'ts-pattern';

import type { EditorFile } from '@/models/editor-file.model';

export type FileType = 'asset' | 'css' | 'html' | 'javascript' | 'json' | 'typescript';

export function inferFileType(filename: string): FileType | null {
  return match(extractInputFileExtension(filename))
    .with('.css', () => 'css' as const)
    .with(P.union('.js', '.jsx'), () => 'javascript' as const)
    .with(P.union('.ts', '.tsx'), () => 'typescript' as const)
    .with(P.union('.jpeg', '.jpg', '.png', '.webp', '.mp3', '.mp4'), () => 'asset' as const)
    .with(P.union('.html', '.svg'), () => 'html' as const)
    .with('.json', () => 'json' as const)
    .with(null, () => null)
    .exhaustive();
}

export function isImageLikeFileExtension(filename: string) {
  return ['.jpeg', '.jpg', '.png', '.svg', '.webp'].includes(extractInputFileExtension(filename)!);
}

export function editorFileToInput(file: EditorFile): BundlerInput {
  const fileType = inferFileType(file.name);
  if (fileType !== 'asset') {
    return file;
  }
  return { ...file, content: Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0)) };
}

export function isBase64EncodedFileType(filename: string) {
  return ['.jpeg', '.jpg', '.mp3', '.mp4', '.png', '.webp'].includes(extractInputFileExtension(filename)!);
}

export function resolveIndexFilename(files: EditorFile[]) {
  try {
    return resolveIndexInput(files).name;
  } catch (err) {
    // The bundler cannot build without an index file, but the editor can hold files while none is named index
    if (err instanceof InstrumentBundlerError) {
      return null;
    }
    throw err;
  }
}

export function getImageMIMEType(filename: string) {
  switch (extractInputFileExtension(filename)) {
    case '.jpeg':
      return 'image/jpeg';
    case '.jpg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    default:
      return null;
  }
}

/**
 * The path that identifies a file's model to monaco. It names the instrument too, because the language
 * worker skips a file whose path and version it has already checked, and every model starts at version 1.
 * Monaco's `Uri.parse` decodes it, so a `%` is escaped, or `a%20b.ts` and `a b.ts` would share a model. A `#`
 * and a `?` are not, because the worker would then not find a file that is imported by such a name.
 */
export function getModelPath(instrumentId: string, filename: string) {
  return `${instrumentId}/${filename.replaceAll('%', '%25')}`;
}

export async function hashFiles(files: EditorFile[]) {
  return sha256(files.map((file) => file.content + file.name).join());
}
