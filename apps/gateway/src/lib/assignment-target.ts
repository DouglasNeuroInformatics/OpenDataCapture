import { $InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import type { InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';

export function parseAssignmentTarget({ targetStringified }: { targetStringified: string }): InstrumentBundleContainer {
  return $InstrumentBundleContainer.parse(JSON.parse(targetStringified));
}
