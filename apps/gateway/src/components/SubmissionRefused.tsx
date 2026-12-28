import React from 'react';

import type { AssignmentRefusal } from '@opendatacapture/schemas/gateway';

import PageMessage from './PageMessage';

import type { PageMessageProps } from './PageMessage';

const COPY = {
  ASSIGNMENT_COMPLETED: {
    heading: {
      en: 'Already Completed',
      es: 'Ya completado',
      fr: 'Déjà rempli'
    },
    message: {
      en: 'Your answers to this questionnaire were already received. They were kept, and any changes you made since were not saved.',
      es: 'Sus respuestas a este cuestionario ya se habían recibido. Se conservaron, y los cambios que haya hecho desde entonces no se guardaron.',
      fr: "Vos réponses à ce questionnaire avaient déjà été reçues. Elles ont été conservées, et les changements apportés depuis n'ont pas été enregistrés."
    }
  },
  ASSIGNMENT_EXPIRED: {
    heading: {
      en: 'Link Expired',
      es: 'Enlace expirado',
      fr: 'Lien expiré'
    },
    message: {
      en: 'This link has expired, so the answers you just sent were not saved. Any answers you submitted earlier were kept. Contact the person who sent you this link.',
      es: 'Este enlace expiró, por lo que las respuestas que acaba de enviar no se guardaron. Las respuestas que haya enviado antes se conservaron. Comuníquese con la persona que le envió este enlace.',
      fr: "Ce lien a expiré; les réponses que vous venez d'envoyer n'ont donc pas été enregistrées. Les réponses envoyées auparavant ont été conservées. Communiquez avec la personne qui vous a envoyé ce lien."
    }
  },
  // Imported since an earlier attempt that seemed to fail, removed because it expired, or else cancelled:
  // the gateway cannot tell.
  ASSIGNMENT_NOT_FOUND: {
    heading: {
      en: 'Link No Longer Active',
      es: 'Enlace ya inactivo',
      fr: 'Lien désormais inactif'
    },
    message: {
      en: 'This link is no longer active, so the answers you just sent were not saved. It may have expired, or you may have already sent your answers. Contact the person who sent you this link to find out whether any were received.',
      es: 'Este enlace ya no está activo, por lo que las respuestas que acaba de enviar no se guardaron. Es posible que haya expirado o que usted ya haya enviado sus respuestas. Comuníquese con la persona que le envió este enlace para saber si se recibieron.',
      fr: "Ce lien n'est plus actif; les réponses que vous venez d'envoyer n'ont donc pas été enregistrées. Il a peut-être expiré, ou vous avez peut-être déjà envoyé vos réponses. Communiquez avec la personne qui vous a envoyé ce lien pour savoir si elles ont été reçues."
    }
  },
  SERIES_ITEM_MISMATCH: {
    heading: {
      en: 'Answers Not Changed',
      es: 'Respuestas sin cambios',
      fr: 'Réponses inchangées'
    },
    message: {
      en: 'Your earlier answers to this questionnaire were already received. They were kept, and the ones you just sent were not saved. To change your answers, contact the person who sent you this link.',
      es: 'Sus respuestas anteriores a este cuestionario ya se habían recibido. Se conservaron, y las que acaba de enviar no se guardaron. Para cambiar sus respuestas, comuníquese con la persona que le envió este enlace.',
      fr: "Vos réponses précédentes à ce questionnaire avaient déjà été reçues. Elles ont été conservées, et celles que vous venez d'envoyer n'ont pas été enregistrées. Pour changer vos réponses, communiquez avec la personne qui vous a envoyé ce lien."
    }
  }
} satisfies { [K in AssignmentRefusal['code']]: Omit<PageMessageProps, 'data-testid'> };

/** Takes the place of the instrument once a submission was refused and nothing more should be submitted. */
const SubmissionRefused: React.FC<{ reason: AssignmentRefusal['code'] }> = ({ reason }) => (
  <PageMessage data-testid="submission-refused" role="alert" {...COPY[reason]} />
);

export default SubmissionRefused;
