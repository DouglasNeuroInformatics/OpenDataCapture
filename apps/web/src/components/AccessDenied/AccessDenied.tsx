import { Heading } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

export const AccessDenied = () => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-2 text-center" data-testid="access-denied">
      <Heading variant="h3">{t({ en: 'Access Denied', es: 'Acceso denegado', fr: 'Accès refusé' })}</Heading>
      <p className="text-muted-foreground text-sm">
        {t({
          en: 'Your account does not have permission to use this page. If you need it, ask an administrator to grant you access.',
          es: 'Su cuenta no tiene permiso para usar esta página. Si la necesita, pida a un administrador que le conceda acceso.',
          fr: "Votre compte n'a pas l'autorisation d'utiliser cette page. Si vous en avez besoin, demandez à un administrateur de vous en accorder l'accès."
        })}
      </p>
    </div>
  );
};
