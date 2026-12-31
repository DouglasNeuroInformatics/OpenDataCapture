import { estimatePasswordStrength } from '@douglasneuroinformatics/libpasswd';
import { Card, Form, Heading, ThemeToggle } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { LanguageToggle, LoadingPage, Logo } from '@opendatacapture/react-core';
import type { SetupTokenRefusal } from '@opendatacapture/schemas/setup';
import { $BaseUserData } from '@opendatacapture/schemas/user';
import { createFileRoute, Navigate, redirect, useRouter } from '@tanstack/react-router';
import { z } from 'zod/v4';

import { useCreateSetupStateMutation } from '@/hooks/useCreateSetupStateMutation';
import { setupStateQueryOptions, useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { getSetupTokenRefusalCode } from '@/utils/setup-token-refusal';

const RouteComponent = () => {
  const router = useRouter();
  const createSetupStateMutation = useCreateSetupStateMutation();
  const setupStateQuery = useSetupStateQuery();
  const { t } = useTranslation();

  const refusalMessages: { [K in SetupTokenRefusal['code']]: string } = {
    SETUP_TOKEN_INCORRECT: t({
      en: "This setup token is incorrect. Enter the value of SETUP_TOKEN in the server's .env file.",
      es: 'Este token de configuración es incorrecto. Introduzca el valor de SETUP_TOKEN en el archivo .env del servidor.',
      fr: 'Ce jeton de mise en service est incorrect. Saisissez la valeur de SETUP_TOKEN dans le fichier .env du serveur.'
    }),
    SETUP_TOKEN_NOT_DEFINED: t({
      en: "SETUP_TOKEN is not defined on the server. Add it to the server's .env file with at least 32 random characters, such as the output of “openssl rand -hex 32”, start the application again with “docker compose up -d”, then submit this form again.",
      es: 'SETUP_TOKEN no está definido en el servidor. Agréguelo al archivo .env del servidor con al menos 32 caracteres aleatorios, como el resultado de «openssl rand -hex 32», vuelva a iniciar la aplicación con «docker compose up -d» y envíe de nuevo este formulario.',
      fr: "SETUP_TOKEN n'est pas défini sur le serveur. Ajoutez-le au fichier .env du serveur avec au moins 32 caractères aléatoires, comme le résultat de « openssl rand -hex 32 », redémarrez l'application avec « docker compose up -d », puis soumettez de nouveau ce formulaire."
    })
  };

  if (createSetupStateMutation.isSuccess) {
    return <Navigate to="/dashboard" />;
  }

  return (
    <div className="flex flex-col items-center justify-center">
      {/* Drawn over the form rather than in its place, so what was entered is still there if the token is refused. */}
      {createSetupStateMutation.isPending && (
        <div className="bg-background fixed inset-0 z-50 overflow-hidden">
          <LoadingPage subtitle={t('setup.loadingSubtitle')} title={t('setup.loadingTitle')} />
        </div>
      )}
      <Card
        className="w-full grow px-4 sm:m-8 sm:max-w-xl sm:grow-0 md:max-w-2xl"
        inert={createSetupStateMutation.isPending}
      >
        <Card.Header className="flex items-center justify-center">
          <Logo className="m-2 h-auto w-16" variant="auto" />
          <Heading variant="h2">{t('setup.pageTitle')}</Heading>
        </Card.Header>
        <Card.Content>
          <Form
            content={[
              {
                description: t('setup.admin.description'),
                fields: {
                  firstName: {
                    kind: 'string',
                    label: t('core.identificationData.firstName.label'),
                    variant: 'input'
                  },
                  lastName: {
                    kind: 'string',
                    label: t('core.identificationData.lastName.label'),
                    variant: 'input'
                  },
                  username: {
                    kind: 'string',
                    label: t('setup.admin.username'),
                    variant: 'input'
                  },
                  // eslint-disable-next-line perfectionist/sort-objects -- fields render in key order, so password must follow username
                  password: {
                    calculateStrength: (password) => {
                      return estimatePasswordStrength(password).score;
                    },
                    kind: 'string',
                    label: t('setup.admin.password'),
                    variant: 'password'
                  },
                  // eslint-disable-next-line perfectionist/sort-objects -- fields render in key order, so confirmPassword must follow password
                  confirmPassword: {
                    kind: 'string',
                    label: t('common.confirmPassword'),
                    variant: 'password'
                  }
                },
                title: t('setup.admin.title')
              },
              {
                description: t('setup.demo.description'),
                fields: {
                  initDemo: {
                    kind: 'boolean',
                    label: t('setup.demo.init'),
                    options: {
                      false: t('core.no'),
                      true: t('core.yes')
                    },
                    variant: 'radio'
                  },
                  // eslint-disable-next-line perfectionist/sort-objects -- fields render in key order, so the dynamic dummySubjectCount must follow the initDemo toggle it depends on
                  dummySubjectCount: {
                    deps: ['initDemo'],
                    kind: 'dynamic',
                    render: (data) => {
                      if (!data?.initDemo) {
                        return null;
                      }
                      return {
                        kind: 'number',
                        label: t('setup.demo.dummySubjectCount'),
                        variant: 'input'
                      };
                    }
                  },
                  recordsPerSubject: {
                    deps: ['initDemo'],
                    kind: 'dynamic',
                    render: (data) => {
                      if (!data?.initDemo) {
                        return null;
                      }
                      return {
                        kind: 'number',
                        label: t('setup.demo.recordsPerSubject'),
                        variant: 'input'
                      };
                    }
                  }
                },
                title: t('setup.demo.title')
              },
              {
                description: t({
                  en: "To confirm that you manage this server, enter the value of SETUP_TOKEN in the server's .env file.",
                  es: 'Para confirmar que administra este servidor, introduzca el valor de SETUP_TOKEN en el archivo .env del servidor.',
                  fr: 'Pour confirmer que vous gérez ce serveur, saisissez la valeur de SETUP_TOKEN dans le fichier .env du serveur.'
                }),
                fields: {
                  setupToken: {
                    kind: 'string',
                    label: t({ en: 'Token', es: 'Token', fr: 'Jeton' }),
                    variant: 'input'
                  }
                },
                title: t({ en: 'Setup Token', es: 'Token de configuración', fr: 'Jeton de mise en service' })
              }
            ]}
            data-testid="setup-form"
            initialValues={{}}
            submitBtnLabel={t('core.submit')}
            validationSchema={z
              .object({
                confirmPassword: z.string().min(1),
                dummySubjectCount: z.number().int().nonnegative().optional(),
                firstName: z.string().min(1),
                initDemo: z.boolean(),
                lastName: z.string().min(1),
                password: $BaseUserData.shape.password.refine(
                  (val) => estimatePasswordStrength(val).success,
                  t('common.insufficientPasswordStrength')
                ),
                recordsPerSubject: z.number().int().nonnegative().optional(),
                setupToken: z.string().trim().min(1),
                username: z.string().min(1)
              })
              .check((ctx) => {
                if (ctx.value.confirmPassword !== ctx.value.password) {
                  ctx.issues.push({
                    code: 'custom',
                    input: ctx.value.confirmPassword,
                    message: t('common.passwordsMustMatch'),
                    path: ['confirmPassword']
                  });
                }
              })}
            onSubmit={async ({
              dummySubjectCount,
              firstName,
              initDemo,
              lastName,
              password,
              recordsPerSubject,
              setupToken,
              username
            }) => {
              try {
                await createSetupStateMutation.mutateAsync({
                  admin: {
                    firstName,
                    lastName,
                    password,
                    username
                  },
                  dummySubjectCount,
                  enableExperimentalFeatures: false,
                  initDemo,
                  recordsPerSubject,
                  setupToken
                });
              } catch (err) {
                const refusalCode = getSetupTokenRefusalCode(err);
                if (!refusalCode) {
                  throw err;
                }
                return { errorMessage: refusalMessages[refusalCode], success: false };
              }
              await router.invalidate({});
              return undefined;
            }}
          />
        </Card.Content>
        <Card.Footer className="text-muted-foreground flex justify-between gap-3">
          <p className="text-sm">&copy; {new Date().getFullYear()} Douglas Neuroinformatics Platform</p>
          <div className="flex gap-2">
            <LanguageToggle
              activeLanguages={setupStateQuery.data.activeLanguages}
              align="start"
              triggerClassName="border p-2"
              variant="ghost"
            />
            <ThemeToggle className="border p-2" variant="ghost" />
          </div>
        </Card.Footer>
      </Card>
    </div>
  );
};

export const Route = createFileRoute('/setup')({
  component: RouteComponent,
  loader: async ({ context }) => {
    const setupState = await context.queryClient.fetchQuery(setupStateQueryOptions());
    if (setupState.isSetup) {
      throw redirect({ to: '/dashboard' });
    }
  }
});
