import { decodeShareURL, InvalidShareURLError, isShareURL } from '@opendatacapture/playground-url';
import type { PlaygroundInstrument } from '@opendatacapture/playground-url';

export function readSharedInstrument(url: URL): null | PlaygroundInstrument {
  if (!isShareURL(url)) {
    return null;
  }
  const instrument = decodeShareURL(url);
  if (!instrument) {
    throw new InvalidShareURLError('Share URL has no files or no label');
  }
  return instrument;
}
