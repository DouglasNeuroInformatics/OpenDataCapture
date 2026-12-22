import { useInterpretedInstrument } from '@opendatacapture/react-core';

import { useInstrumentBundle } from './useInstrumentBundle';

export function useInstrument(id: null | string) {
  const { data } = useInstrumentBundle(id);
  const interpreted = useInterpretedInstrument(data?.bundle ?? null, {
    id: data?.id,
    validate: import.meta.env.DEV
  });
  return interpreted.status === 'DONE' ? interpreted.instrument : null;
}
