import { useEffect, useState } from 'react';

import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';

import type { EditorFile } from '@/models/editor-file.model';
import { useAppStore } from '@/store';
import { readSharedInstrument } from '@/utils/share';

type ShareLink = { files: EditorFile[]; status: 'ready' } | { status: 'error' | 'loading' | 'none' };

/**
 * Reads the instrument that `href` carries, if it is a share link, and opens it in the editor. A fullscreen
 * link leaves the editor as it is, so its preview runs the files returned here.
 */
export function useShareLink(href: string): ShareLink {
  const importSharedInstrument = useAppStore((store) => store.importSharedInstrument);
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const [shareLink, setShareLink] = useState<ShareLink>({ status: 'loading' });
  const { t } = useTranslation();

  useEffect(() => {
    let isCurrent = true;
    const openSharedInstrument = async () => {
      try {
        const sharedInstrument = await readSharedInstrument(new URL(href));
        if (!isCurrent) {
          return;
        }
        if (!sharedInstrument) {
          setShareLink({ status: 'none' });
          return;
        }
        importSharedInstrument(sharedInstrument);
        setShareLink({ files: sharedInstrument.files, status: 'ready' });
      } catch (err) {
        if (!isCurrent) {
          return;
        }
        console.error(err);
        setShareLink({ status: 'error' });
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

  return shareLink;
}
