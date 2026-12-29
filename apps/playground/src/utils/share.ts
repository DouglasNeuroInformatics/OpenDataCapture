import { sha256 } from '@douglasneuroinformatics/libcrypto';
import {
  decodeShareURL,
  InvalidShareURLError,
  isFullscreenShareURL,
  isShareURL
} from '@opendatacapture/playground-url';
import type { PlaygroundInstrument } from '@opendatacapture/playground-url';

export type SharedInstrument = PlaygroundInstrument & {
  isFullscreen: boolean;
  /** The same for every link to one snapshot of an instrument, whether it opens the editor or only the preview. */
  shareKey: string;
};

export async function readSharedInstrument(url: URL): Promise<null | SharedInstrument> {
  if (!isShareURL(url)) {
    return null;
  }
  const instrument = decodeShareURL(url);
  if (!instrument) {
    throw new InvalidShareURLError('Share URL has no files or no label');
  }
  return {
    ...instrument,
    isFullscreen: isFullscreenShareURL(url),
    shareKey: await sha256(JSON.stringify(instrument))
  };
}
