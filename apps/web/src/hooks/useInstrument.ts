import { useEffect, useMemo, useState } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { translateInstrument } from '@opendatacapture/instrument-utils';
import type { AnyInstrument, AnyUnilingualInstrument } from '@opendatacapture/runtime-core';

import { useInstrumentBundle } from './useInstrumentBundle';
import { useInstrumentInterpreter } from './useInstrumentInterpreter';

export function useInstrument(id: null | string): AnyUnilingualInstrument | null {
  const { data: bundleData } = useInstrumentBundle(id);
  const interpreter = useInstrumentInterpreter();
  const [loaded, setLoaded] = useState<null | { bundleData: typeof bundleData; instrument: AnyInstrument }>(null);
  const { resolvedLanguage } = useTranslation();

  useEffect(() => {
    if (!bundleData) {
      setLoaded(null);
      return;
    }
    let isCurrent = true;
    const { bundle, id } = bundleData;
    interpreter
      .interpret(bundle, { id, validate: import.meta.env.DEV })
      .then((instrument) => {
        if (isCurrent) {
          setLoaded({ bundleData, instrument });
        }
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          console.error(error);
          setLoaded(null);
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [bundleData, interpreter]);

  return useMemo(() => {
    if (!loaded || loaded.bundleData !== bundleData) {
      return null;
    }
    return translateInstrument(loaded.instrument, resolvedLanguage);
  }, [bundleData, loaded, resolvedLanguage]);
}
