import React from 'react';

import { Heading } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { LocalizedText } from '@opendatacapture/react-core';

type UnavailableReason = 'completed' | 'not-found';

const COPY = {
  completed: {
    heading: {
      en: 'Already Completed',
      es: 'Ya completado',
      fr: 'Déjà rempli'
    },
    message: {
      en: 'You have already completed this questionnaire. Your answers were received.',
      es: 'Ya completó este cuestionario. Sus respuestas se recibieron.',
      fr: 'Vous avez déjà rempli ce questionnaire. Vos réponses ont été reçues.'
    }
  },
  // The gateway forgets an assignment once the API has imported it, so this is also what most
  // patients who come back to a questionnaire they completed are told.
  'not-found': {
    heading: {
      en: 'Link Not Active',
      es: 'Enlace inactivo',
      fr: 'Lien inactif'
    },
    message: {
      en: 'This link is not active. If you already completed this questionnaire, your answers were received. If not, contact the person who sent you this link.',
      es: 'Este enlace no está activo. Si ya completó este cuestionario, sus respuestas se recibieron. De lo contrario, comuníquese con la persona que le envió este enlace.',
      fr: "Ce lien n'est pas actif. Si vous avez déjà rempli ce questionnaire, vos réponses ont été reçues. Sinon, communiquez avec la personne qui vous a envoyé ce lien."
    }
  }
} satisfies { [K in UnavailableReason]: { heading: LocalizedText; message: LocalizedText } };

const Unavailable: React.FC<{ reason: UnavailableReason }> = ({ reason }) => {
  const { t } = useTranslation();
  const { heading, message } = COPY[reason];

  return (
    <div className="flex grow flex-col items-center justify-center gap-4 text-center" data-testid="gateway-unavailable">
      <Heading variant="h2">{t(heading)}</Heading>
      <p className="text-muted-foreground max-w-prose">{t(message)}</p>
    </div>
  );
};

export type { UnavailableReason };

export default Unavailable;
