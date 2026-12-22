import { useEffect } from 'react';

import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';

import type { InstrumentRepository } from '@/models/instrument-repository.model';
import { useAppStore } from '@/store';
import { createUniqueLabel } from '@/utils/instrument';
import { readSharedInstrument } from '@/utils/share';

function isSameInstrument(
  instrumentA: Pick<InstrumentRepository, 'files'>,
  instrumentB: Pick<InstrumentRepository, 'files'>
) {
  if (instrumentA.files.length !== instrumentB.files.length) {
    return false;
  }
  for (const fileA of instrumentA.files) {
    const fileB = instrumentB.files.find((file) => file.name === fileA.name);
    if (fileA.content !== fileB?.content) {
      return false;
    }
  }
  return true;
}

/** Opens the instrument that `href` carries, if it is a share link. */
export function useShareLink(href: string) {
  const addInstrument = useAppStore((store) => store.addInstrument);
  const setSelectedInstrument = useAppStore((store) => store.setSelectedInstrument);
  const removeInstrument = useAppStore((store) => store.removeInstrument);
  const instruments = useAppStore((store) => store.instruments);
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const { t } = useTranslation();

  useEffect(() => {
    let id: null | string = null;
    try {
      const decodedInstrument = readSharedInstrument(new URL(href));
      if (!decodedInstrument) {
        return;
      }

      // If the instrument is exactly the same, go to existing instead of creating duplicate
      const existingInstrument = instruments.find(({ label }) => label === decodedInstrument.label);
      if (existingInstrument && isSameInstrument(decodedInstrument, existingInstrument)) {
        setSelectedInstrument(existingInstrument.id);
        return;
      }

      id = crypto.randomUUID();
      addInstrument({
        category: 'Saved',
        files: decodedInstrument.files,
        id,
        kind: null,
        label: createUniqueLabel(decodedInstrument.label, instruments)
      });
      setSelectedInstrument(id);
    } catch (err) {
      console.error(err);
      addNotification({
        message: t({
          en: 'This share link could not be opened. Part of it may be missing, so make sure that you copied all of it.',
          fr: "Ce lien de partage n'a pas pu être ouvert. Il est peut-être incomplet : assurez-vous de l'avoir copié en entier."
        }),
        type: 'error'
      });
    }
    return () => {
      if (id) {
        removeInstrument(id);
      }
    };
  }, [href]);
}
