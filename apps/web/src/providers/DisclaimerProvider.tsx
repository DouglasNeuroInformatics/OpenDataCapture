import React from 'react';

import { Button, Dialog } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { useDialogFocus } from '@opendatacapture/react-core';

import { useAppStore } from '@/store';

export const DisclaimerProvider: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const logout = useAppStore((store) => store.logout);
  const isDisclaimerAccepted = useAppStore((store) => store.isDisclaimerAccepted);
  const setIsDisclaimerAccepted = useAppStore((store) => store.setIsDisclaimerAccepted);
  const dialogFocus = useDialogFocus();
  const { t } = useTranslation();

  return (
    <React.Fragment>
      {children}
      <Dialog data-testid="disclaimer-dialog" open={!isDisclaimerAccepted}>
        <Dialog.Content data-testid="disclaimer-dialog-content" {...dialogFocus}>
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: 'Disclaimer',
                es: 'Aviso legal',
                fr: 'Avis de non-responsabilité'
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: 'This platform is not an Electronic Health Record. Our terms of service prohibit using this platform as the primary mechanism to store clinical data.',
                es: 'Esta plataforma no es una historia clínica electrónica. Nuestras condiciones de servicio prohíben usarla como mecanismo principal para almacenar datos clínicos.',
                fr: "Cette plateforme n'est pas un dossier médical électronique. Nos conditions de service interdisent l'utilisation de cette plateforme comme principal mécanisme de stockage des données cliniques."
              })}
            </Dialog.Description>
          </Dialog.Header>
          <Dialog.Footer>
            <Button data-testid="accept-disclaimer" type="button" onClick={() => setIsDisclaimerAccepted(true)}>
              {t({ en: 'Accept', es: 'Aceptar', fr: 'Accepter' })}
            </Button>
            <Button data-testid="decline-disclaimer" type="button" variant="outline" onClick={logout}>
              {t({ en: 'Decline', es: 'Rechazar', fr: 'Refuser' })}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>
    </React.Fragment>
  );
};
