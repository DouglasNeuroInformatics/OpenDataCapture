import { useEffect } from 'react';

import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { useAppStore } from '@/store';
import { readSharedInstrument } from '@/utils/share';

/** Opens the instrument that `href` carries, if it is a share link. */
export function useShareLink(href: string) {
  const importSharedInstrument = useAppStore((store) => store.importSharedInstrument);
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const { t } = useTranslation();

  useEffect(() => {
    let isCurrent = true;
    const openSharedInstrument = async () => {
      try {
        const sharedInstrument = await readSharedInstrument(new URL(href));
        if (isCurrent && sharedInstrument) {
          importSharedInstrument(sharedInstrument);
        }
      } catch (err) {
        if (!isCurrent) {
          return;
        }
        console.error(err);
        addNotification({
          message: t({
            en: 'This share link could not be opened. Part of it may be missing, so make sure that you copied all of it.',
            fr: "Ce lien de partage n'a pas pu être ouvert. Il est peut-être incomplet : assurez-vous de l'avoir copié en entier."
          }),
          type: 'error'
        });
      }
    };
    void openSharedInstrument();
    return () => {
      isCurrent = false;
    };
  }, [href]);
}
