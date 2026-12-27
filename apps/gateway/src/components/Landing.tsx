import React from 'react';

import PageMessage from './PageMessage';

const Landing: React.FC = () => (
  <PageMessage
    data-testid="gateway-landing"
    heading={{
      en: 'Welcome',
      es: 'Bienvenido',
      fr: 'Bienvenue'
    }}
    message={{
      en: 'This site is where you complete questionnaires assigned to you on Open Data Capture. To begin, open the secure link you were sent.',
      es: 'En este sitio puede completar los cuestionarios que se le han asignado en Open Data Capture. Para comenzar, abra el enlace seguro que se le envió.',
      fr: 'Ce site vous permet de remplir les questionnaires qui vous ont été assignés sur Open Data Capture. Pour commencer, ouvrez le lien sécurisé qui vous a été envoyé.'
    }}
  />
);

export default Landing;
