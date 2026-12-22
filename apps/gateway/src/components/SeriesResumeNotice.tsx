import React from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

/** Told to a patient whose answers to an item were refused because the gateway already held some for it. */
const SeriesResumeNotice: React.FC = () => {
  const { t } = useTranslation();
  return (
    <p className="text-muted-foreground text-sm" data-testid="series-resume-notice" role="alert">
      {t({
        en: 'Answers to this questionnaire were already received. They were kept, and any changes you made since were not saved. Select "Begin" to continue with the next one.',
        es: 'Ya se habían recibido respuestas a este cuestionario. Se conservaron, y los cambios que haya hecho desde entonces no se guardaron. Seleccione «Comenzar» para continuar con el siguiente.',
        fr: "Des réponses à ce questionnaire avaient déjà été reçues. Elles ont été conservées, et les changements apportés depuis n'ont pas été enregistrés. Sélectionnez « Commencer » pour passer au suivant."
      })}
    </p>
  );
};

export default SeriesResumeNotice;
