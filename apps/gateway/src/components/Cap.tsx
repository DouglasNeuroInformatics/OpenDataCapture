import React, { useCallback, useEffect, useRef } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import '@cap.js/widget';

const CapWidget: React.FC<{ onSolve: (token: string) => void }> = ({ onSolve }) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLElement>(null);

  const label = t({
    en: "I'm a Human",
    es: 'Soy una persona',
    fr: 'Je suis un humain'
  });

  const handleSolve = useCallback(
    (event: CustomEvent<{ token: string }>) => {
      const token = event.detail.token;
      onSolve(token);
    },
    [onSolve]
  );

  useEffect(() => {
    ref.current?.addEventListener('solve', handleSolve);
    return () => {
      ref.current?.removeEventListener('solve', handleSolve);
    };
  }, []);

  return (
    <cap-widget
      data-cap-api-endpoint="/api/auth/"
      data-cap-i18n-error-aria-label={t({
        en: 'An error occurred. Try again.',
        es: 'Se produjo un error. Inténtelo de nuevo.',
        fr: "Une erreur s'est produite. Réessayez."
      })}
      data-cap-i18n-error-label={t({
        en: 'Error',
        es: 'Error',
        fr: 'Erreur'
      })}
      data-cap-i18n-group-aria-label={t({
        en: 'Human verification',
        es: 'Verificación humana',
        fr: 'Vérification humaine'
      })}
      data-cap-i18n-initial-state={label}
      data-cap-i18n-required-label={t({
        en: 'Verify that you are a human',
        es: 'Verifique que es una persona',
        fr: 'Vérifiez que vous êtes humain'
      })}
      data-cap-i18n-solved-label={label}
      data-cap-i18n-troubleshooting-label={t({
        en: 'Troubleshoot',
        es: 'Solucionar problemas',
        fr: 'Dépannage'
      })}
      data-cap-i18n-verified-aria-label={t({
        en: "We have verified you're a human, you may now continue",
        es: 'Hemos verificado que es una persona, ya puede continuar',
        fr: 'Nous avons vérifié que vous êtes humain, vous pouvez continuer'
      })}
      data-cap-i18n-verify-aria-label={t({
        en: "Click to verify you're a human",
        es: 'Haga clic para verificar que es una persona',
        fr: 'Cliquez pour vérifier que vous êtes humain'
      })}
      data-cap-i18n-verifying-aria-label={t({
        en: "Verifying you're a human, please wait",
        es: 'Verificando que es una persona, espere',
        fr: 'Vérification que vous êtes humain, veuillez patienter'
      })}
      data-cap-i18n-verifying-label={t({
        en: 'Verifying…',
        es: 'Verificando…',
        fr: 'Vérification…'
      })}
      data-cap-i18n-wasm-disabled={t({
        en: 'Enable WASM for significantly faster solving',
        es: 'Active WASM para una resolución mucho más rápida',
        fr: 'Activez WASM pour une résolution bien plus rapide'
      })}
      id="cap"
      ref={ref}
    />
  );
};

export default CapWidget;
