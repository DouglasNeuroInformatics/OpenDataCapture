import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { WarningCallout } from '@/components/WarningCallout';

type CodeExecutionWarningProps = {
  className?: string;
};

/** Shown wherever permissions are granted, whichever ones are chosen. */
export const CodeExecutionWarning = ({ className }: CodeExecutionWarningProps) => {
  const { t } = useTranslation();
  return (
    <WarningCallout className={className} data-testid="code-execution-warning">
      {t({
        en: 'Granting permissions on instruments or instrument repositories allows a user to potentially execute code on your server. Only grant them to users you fully trust.',
        es: 'Conceder permisos sobre instrumentos o repositorios de instrumentos permite que un usuario pueda llegar a ejecutar código en su servidor. Concédalos únicamente a usuarios de plena confianza.',
        fr: "Accorder des autorisations sur les instruments ou les dépôts d'instruments permet à un utilisateur d'exécuter potentiellement du code sur votre serveur. Ne les accordez qu'à des utilisateurs en qui vous avez entièrement confiance."
      })}
    </WarningCallout>
  );
};
