import React from 'react';

import type { AssignmentRefusal } from '@opendatacapture/schemas/gateway';

import PageMessage from './PageMessage';

import type { PageMessageProps } from './PageMessage';

type UnavailableReason = Exclude<AssignmentRefusal['code'], 'SERIES_ITEM_MISMATCH'>;

const COPY = {
  ASSIGNMENT_COMPLETED: {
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
  ASSIGNMENT_EXPIRED: {
    heading: {
      en: 'Link Expired',
      es: 'Enlace expirado',
      fr: 'Lien expiré'
    },
    message: {
      en: 'This link has expired, so the questionnaire can no longer be completed. Any answers you already submitted were kept. If you still need to complete it, contact the person who sent you this link.',
      es: 'Este enlace expiró, por lo que ya no se puede completar el cuestionario. Las respuestas que ya haya enviado se conservaron. Si todavía necesita completarlo, comuníquese con la persona que le envió este enlace.',
      fr: 'Ce lien a expiré : le questionnaire ne peut plus être rempli. Les réponses que vous avez déjà envoyées ont été conservées. Si vous devez encore le remplir, communiquez avec la personne qui vous a envoyé ce lien.'
    }
  },
  // The gateway forgets an assignment once the API has imported it or learned that it expired, so this is
  // also what most patients who come back to a questionnaire they completed, or come too late, are told.
  ASSIGNMENT_NOT_FOUND: {
    heading: {
      en: 'Link Not Active',
      es: 'Enlace inactivo',
      fr: 'Lien inactif'
    },
    message: {
      en: 'This link is not active. If you already completed this questionnaire, your answers were received. If not, the link may have expired. Contact the person who sent you this link.',
      es: 'Este enlace no está activo. Si ya completó este cuestionario, sus respuestas se recibieron. De lo contrario, es posible que el enlace haya expirado. Comuníquese con la persona que le envió este enlace.',
      fr: "Ce lien n'est pas actif. Si vous avez déjà rempli ce questionnaire, vos réponses ont été reçues. Sinon, le lien a peut-être expiré : communiquez avec la personne qui vous a envoyé ce lien."
    }
  }
} satisfies { [K in UnavailableReason]: Omit<PageMessageProps, 'data-testid'> };

/** The page a patient gets when they open the link of an assignment that accepts no submissions. */
const Unavailable: React.FC<{ reason: UnavailableReason }> = ({ reason }) => (
  <PageMessage data-testid="gateway-unavailable" {...COPY[reason]} />
);

export type { UnavailableReason };

export default Unavailable;
