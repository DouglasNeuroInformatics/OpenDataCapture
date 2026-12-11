import { Button, Card, ThemeToggle } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { LanguageToggle, Logo } from '@opendatacapture/react-core';
import { createFileRoute, redirect } from '@tanstack/react-router';

import { AccessDenied } from '@/components/AccessDenied';
import { setupStateQueryOptions, useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useAppStore } from '@/store';

const RouteComponent = () => {
  const { t } = useTranslation();
  const logout = useAppStore((store) => store.logout);
  const setupStateQuery = useSetupStateQuery();

  return (
    <div className="flex min-h-screen w-full flex-col" data-testid="forbidden-page">
      <div className="flex w-full grow flex-col items-center justify-center">
        <Card className="w-full max-w-sm">
          <Card.Header className="flex items-center justify-center">
            <Logo className="m-1.5 h-auto w-16" variant="auto" />
          </Card.Header>
          <Card.Content>
            <AccessDenied />
          </Card.Content>
          <Card.Footer className="text-muted-foreground flex items-center justify-between">
            <div className="flex gap-1">
              <LanguageToggle
                activeLanguages={setupStateQuery.data.activeLanguages}
                align="start"
                triggerClassName="border p-2"
                variant="ghost"
              />
              <ThemeToggle className="border p-2" variant="ghost" />
            </div>
            <Button data-testid="forbidden-sign-out" size="sm" type="button" variant="ghost" onClick={logout}>
              {t('auth.signOut')}
            </Button>
          </Card.Footer>
        </Card>
      </div>
    </div>
  );
};

export const Route = createFileRoute('/forbidden')({
  // Signing out reloads the page, so this is also where a signed-out visitor is sent on to sign in.
  beforeLoad: () => {
    if (!useAppStore.getState().accessToken) {
      throw redirect({ to: '/auth/login' });
    }
  },
  component: RouteComponent,
  loader: ({ context }) => context.queryClient.ensureQueryData(setupStateQueryOptions())
});
