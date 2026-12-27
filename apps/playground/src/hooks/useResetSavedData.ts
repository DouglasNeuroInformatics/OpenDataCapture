import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { resetSavedData } from '@/store';

export function useResetSavedData() {
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const { t } = useTranslation();

  return async (options: Parameters<typeof resetSavedData>[0]) => {
    try {
      await resetSavedData(options);
    } catch (err) {
      console.error(err);
      addNotification({
        message: t({
          en: 'Your browser did not confirm the deletion. Your saved data may still be there when you reload this page.',
          fr: "Votre navigateur n'a pas confirmé la suppression. Vos données enregistrées pourraient être encore là lorsque vous rechargerez cette page."
        }),
        title: t({ en: 'Saved Data Not Deleted', fr: 'Données enregistrées non supprimées' }),
        type: 'error'
      });
      return;
    }
    addNotification({ type: 'success' });
  };
}
