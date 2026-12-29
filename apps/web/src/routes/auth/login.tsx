import { Card, Heading, ThemeToggle } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { LanguageToggle, Logo } from '@opendatacapture/react-core';
import type { $LoginCredentials } from '@opendatacapture/schemas/auth';
import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { DemoBanner } from '@/components/DemoBanner';
import { LoginBrandingPanel } from '@/components/LoginBranding';
import { LoginForm } from '@/components/LoginForm';
import { useLoginMutation } from '@/hooks/useLoginMutation';
import { setupStateQueryOptions, useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { reconcileInterfaceLanguage } from '@/services/i18n';
import { useAppStore } from '@/store';
import { getRightPanelGradient } from '@/utils/branding';
import { getValueForLanguage } from '@/utils/language';

const RouteComponent = () => {
  const login = useAppStore((store) => store.login);
  const loginMutation = useLoginMutation();
  const setupStateQuery = useSetupStateQuery();
  const notifications = useNotificationsStore();
  const { resolvedLanguage, t } = useTranslation('auth');
  const navigate = useNavigate();

  const branding = setupStateQuery.data.branding;
  const enableBranding = branding?.enableBranding === true;
  const instanceName =
    getValueForLanguage(branding?.instanceName ?? {}, resolvedLanguage)?.trim() ?? 'Open Data Capture';

  const handleLogin = async (credentials: $LoginCredentials) => {
    const result = await loginMutation.mutateAsync(credentials);
    if (result.kind === 'archived') {
      notifications.addNotification({
        message: t('archivedError.message'),
        title: t('archivedError.title'),
        type: 'error'
      });
      return;
    }
    if (result.kind === 'disabled') {
      notifications.addNotification({
        message: t('disabledError.message'),
        title: t('disabledError.title'),
        type: 'error'
      });
      return;
    }
    if (result.kind === 'unauthorized') {
      notifications.addNotification({
        message: t('unauthorizedError.message'),
        title: t('unauthorizedError.title'),
        type: 'error'
      });
      return;
    }
    if (result.kind === 'forbidden') {
      notifications.addNotification({
        message: t({
          en: 'The server refused the sign-in request. Try again, and contact an administrator if it keeps happening.',
          es: 'El servidor rechazó la solicitud de inicio de sesión. Inténtelo de nuevo y comuníquese con un administrador si sigue ocurriendo.',
          fr: 'Le serveur a refusé la demande de connexion. Réessayez, et contactez un administrateur si le problème persiste.'
        }),
        type: 'error'
      });
      return;
    }
    login(result.accessToken);
    await navigate({ to: '/dashboard' });
  };

  // Only a branded page shows the gradient: a right-panel theme saved before branding was turned
  // off must not repaint the plain card.
  const rightPanelGradient = enableBranding ? getRightPanelGradient(branding) : null;

  return (
    <div className="flex min-h-screen w-full flex-col" data-testid="login-page">
      {setupStateQuery.data.isDemo && <DemoBanner onLogin={(credentials) => void handleLogin(credentials)} />}
      <div className={cn('flex grow flex-col', enableBranding && 'lg:flex-row')}>
        {enableBranding && <LoginBrandingPanel branding={branding} className="hidden lg:flex lg:w-1/2 xl:w-3/5" />}
        <div
          className={cn('bg-background flex w-full grow flex-col px-4 py-10', enableBranding && 'lg:w-1/2 xl:w-2/5')}
          style={rightPanelGradient ? { backgroundImage: rightPanelGradient } : undefined}
        >
          {enableBranding && (
            <Heading className="mb-8 text-center lg:hidden" variant="h3">
              {instanceName}
            </Heading>
          )}
          <Card
            className="sm:bg-card my-auto w-full max-w-sm self-center border-none bg-inherit px-2.5 py-1.5 shadow-none sm:border-solid sm:shadow-sm"
            data-testid="login-card"
          >
            <Card.Header className="flex items-center justify-center">
              <Logo className="m-1.5 h-auto w-16" variant="auto" />
              <Heading variant="h2">{t('login')}</Heading>
            </Card.Header>
            <Card.Content>
              <LoginForm onSubmit={(credentials) => void handleLogin(credentials)} />
            </Card.Content>
            <Card.Footer className="text-muted-foreground flex justify-between" data-testid="login-footer-toggles">
              <LanguageToggle
                activeLanguages={setupStateQuery.data.activeLanguages}
                align="start"
                triggerClassName="border p-2"
                variant="ghost"
              />
              <ThemeToggle className="border p-2" variant="ghost" />
            </Card.Footer>
          </Card>
        </div>
      </div>
    </div>
  );
};

export const Route = createFileRoute('/auth/login')({
  component: RouteComponent,
  loader: async ({ context }) => {
    const { activeLanguages } = await context.queryClient.ensureQueryData(setupStateQueryOptions());
    reconcileInterfaceLanguage(activeLanguages);
  }
});
