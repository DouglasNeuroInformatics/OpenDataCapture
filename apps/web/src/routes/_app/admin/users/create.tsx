import React from 'react';

import { estimatePasswordStrength } from '@douglasneuroinformatics/libpasswd';
import { Button, CopyButton, Dialog, Form, Heading, Label } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { useFocusFirstInvalidField } from '@opendatacapture/react-core';
import type { Language } from '@opendatacapture/schemas/core';
import { $BasePermissionLevel, $BaseUserData } from '@opendatacapture/schemas/user';
import type { $CreateUserData } from '@opendatacapture/schemas/user';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import axios from 'axios';
import { z } from 'zod/v4';

import { LanguageSelect } from '@/components/LanguageSelect';
import { PageHeader } from '@/components/PageHeader';
import { useCreateUserMutation } from '@/hooks/useCreateUserMutation';
import { groupsQueryOptions, useGroupsQuery } from '@/hooks/useGroupsQuery';
import { useMailErrorMessage } from '@/hooks/useMailErrorMessage';
import { usePasswordErrorMessage } from '@/hooks/usePasswordErrorMessage';
import { usePasswordGenerator } from '@/hooks/usePasswordGenerator';
import type { PasswordFormValues } from '@/hooks/usePasswordGenerator';
import { permissionSetsQueryOptions, usePermissionSetsQuery } from '@/hooks/usePermissionSetsQuery';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { $Email, $PhoneNumber, omittedIfBlank, requiresGroup } from '@/utils/validation';

/** The option standing for no permission set. A set id is an ObjectId, so the two cannot collide. */
const NO_PERMISSION_SET = '__none__';

const RouteComponent = () => {
  const { resolvedLanguage, t } = useTranslation();
  const navigate = useNavigate();
  const groupsQuery = useGroupsQuery();
  const permissionSetsQuery = usePermissionSetsQuery();
  const createUserMutation = useCreateUserMutation();
  const notification = useNotificationsStore();
  const setupStateQuery = useSetupStateQuery();
  const mailErrorMessage = useMailErrorMessage();
  const passwordErrorMessage = usePasswordErrorMessage();
  const { applyGeneratedPassword, generatedPassword, generatePassword, isGeneratedPassword } = usePasswordGenerator();
  const { containerRef, onFailedSubmit, onSuccessfulSubmit } = useFocusFirstInvalidField();

  // When the welcome email cannot be delivered, we surface its rendered text here so
  // the admin can copy it and send it manually. Navigation is deferred until dismissed.
  const [fallbackMessage, setFallbackMessage] = React.useState<null | string>(null);
  const [emailLanguageChoice, setEmailLanguageChoice] = React.useState<Language>(resolvedLanguage);
  // Clamp to what is offered: a language the instance has since disabled has no template on the
  // mail page any more, and would leave the trigger blank while that language is still posted.
  const activeLanguages = setupStateQuery.data.activeLanguages;
  const emailLanguage = activeLanguages.includes(emailLanguageChoice) ? emailLanguageChoice : activeLanguages[0];

  const handleSubmit = async (data: $CreateUserData) => {
    const createUserFailedMessage = t({
      en: 'Failed to create user',
      es: 'Error al crear el usuario',
      fr: "Échec de la création de l'utilisateur"
    });

    let created;
    try {
      created = await createUserMutation.mutateAsync({ data, language: emailLanguage });
    } catch (err) {
      notification.addNotification({
        message: passwordErrorMessage(err, createUserFailedMessage),
        type: 'error'
      });
      return;
    }
    const welcomeEmail = created.welcomeEmail;

    // Only surface email outcomes when mail is enabled; otherwise behave exactly as before.
    if (setupStateQuery.data.isMailEnabled && welcomeEmail) {
      if (welcomeEmail.status === 'SENT') {
        notification.addNotification({
          message: welcomeEmail.recipient
            ? t({
                en: `A welcome email was sent to ${welcomeEmail.recipient}.`,
                es: `Se envió un correo de bienvenida a ${welcomeEmail.recipient}.`,
                fr: `Un courriel de bienvenue a été envoyé à ${welcomeEmail.recipient}.`
              })
            : t({
                en: 'A welcome email was sent.',
                es: 'Se envió un correo de bienvenida.',
                fr: 'Un courriel de bienvenue a été envoyé.'
              }),
          title: t({
            en: 'Welcome Email Sent',
            es: 'Correo de bienvenida enviado',
            fr: 'Courriel de bienvenue envoyé'
          }),
          type: 'success'
        });
        void navigate({ to: '..' });
        return;
      }
      if (welcomeEmail.status === 'FAILED' || welcomeEmail.status === 'NO_RECIPIENT') {
        if (welcomeEmail.status === 'FAILED') {
          notification.addNotification({
            message: mailErrorMessage(welcomeEmail.error),
            title: t({
              en: 'Welcome Email Failed',
              es: 'Error al enviar el correo de bienvenida',
              fr: 'Échec du courriel de bienvenue'
            }),
            type: 'error'
          });
        }
        setFallbackMessage(welcomeEmail.message);
        return;
      }
    }
    notification.addNotification({ type: 'success' });
    void navigate({ to: '..' });
  };

  return (
    <div ref={containerRef}>
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t({
            en: 'Add User',
            es: 'Agregar usuario',
            fr: 'Ajouter un utilisateur'
          })}
        </Heading>
      </PageHeader>
      {setupStateQuery.data.isMailEnabled && (
        <div className="mx-auto mb-6 flex max-w-3xl flex-col gap-1.5">
          <Label>
            {t({
              en: 'Welcome Email Language',
              es: 'Idioma del correo de bienvenida',
              fr: 'Langue du courriel de bienvenue'
            })}
          </Label>
          <LanguageSelect
            data-testid="welcome-email-language"
            options={activeLanguages}
            value={emailLanguage}
            onChange={setEmailLanguageChoice}
          />
        </div>
      )}
      <Form
        className="mx-auto max-w-3xl"
        content={[
          {
            /* eslint-disable perfectionist/sort-objects -- fields render in key order, so username, password and confirmPassword must stay in that order */
            fields: {
              username: {
                kind: 'string',
                label: t('common.username'),
                variant: 'input'
              },
              password: {
                calculateStrength: (password) => {
                  return estimatePasswordStrength(password).score;
                },
                generatePassword,
                kind: 'string',
                label: t('common.password'),
                variant: 'password'
              },
              confirmPassword: {
                kind: 'string',
                label: t('common.confirmPassword'),
                variant: 'password'
              }
            },
            /* eslint-enable perfectionist/sort-objects */
            title: t({
              en: 'Login Credentials',
              es: 'Credenciales de acceso',
              fr: 'Identifiants de connexion'
            })
          },
          {
            fields: {
              email: {
                kind: 'string',
                label: t('common.email'),
                variant: 'input'
              },
              phoneNumber: {
                kind: 'string',
                label: t('common.phoneNumber'),
                variant: 'input'
              }
            },
            title: t({
              en: 'Contact Information',
              es: 'Información de contacto',
              fr: 'Coordonnées'
            })
          },
          {
            fields: {
              basePermissionLevel: {
                kind: 'string',
                label: t('common.basePermissionLevel'),
                options: {
                  ADMIN: t('common.admin'),
                  GROUP_MANAGER: t('common.groupManager'),
                  STANDARD: t('common.standard')
                },
                variant: 'select'
              },
              disabled: {
                description: t({
                  en: 'This option should be set to Disabled if the user is not intended to sign in, for example, when the account is used solely to identify the author of uploaded data.',
                  es: 'Esta opción debe establecerse en Desactivado si el usuario no debe iniciar sesión, por ejemplo, cuando la cuenta solo sirve para identificar al autor de los datos cargados.',
                  fr: 'Cette option doit être réglée sur Désactivé si l’utilisateur n’a pas vocation à se connecter, par exemple lorsque le compte sert uniquement à identifier l’auteur de données téléversées.'
                }),
                kind: 'boolean',
                label: t({
                  en: 'Status',
                  es: 'Estado',
                  fr: 'Statut'
                }),
                options: {
                  false: t({ en: 'Enabled', es: 'Activado', fr: 'Activé' }),
                  true: t({ en: 'Disabled', es: 'Desactivado', fr: 'Désactivé' })
                },
                variant: 'radio'
              },
              groupIds: {
                deps: ['basePermissionLevel'],
                kind: 'dynamic',
                render({ basePermissionLevel }) {
                  if (!basePermissionLevel || basePermissionLevel === 'ADMIN') {
                    return null;
                  }
                  return {
                    kind: 'set',
                    label: t('common.groups'),
                    options: Object.fromEntries(groupsQuery.data.map((group) => [group.id, group.name])),
                    variant: 'listbox'
                  };
                }
              },
              permissionSetId: {
                deps: ['basePermissionLevel'],
                kind: 'dynamic',
                render({ basePermissionLevel }) {
                  if (!basePermissionLevel || basePermissionLevel === 'ADMIN' || !permissionSetsQuery.data.length) {
                    return null;
                  }
                  return {
                    description: t({
                      en: 'Grants added to the base permission level. Optional, and can be changed later on the user page.',
                      es: 'Permisos que se suman al nivel de permisos de base. Opcional; puede cambiarse más tarde en la página del usuario.',
                      fr: "Autorisations qui s'ajoutent au niveau de base. Facultatif, et modifiable plus tard sur la page de l'utilisateur."
                    }),
                    kind: 'string',
                    label: t({ en: 'Permission Set', es: 'Conjunto de permisos', fr: "Ensemble d'autorisations" }),
                    options: {
                      [NO_PERMISSION_SET]: t({ en: 'None', es: 'Ninguno', fr: 'Aucun' }),
                      ...Object.fromEntries(
                        permissionSetsQuery.data.map((permissionSet) => [permissionSet.id, permissionSet.name])
                      )
                    },
                    variant: 'select'
                  };
                }
              }
            },
            title: t({
              en: 'Permissions',
              es: 'Permisos',
              fr: 'Autorisations'
            })
          },
          {
            /* eslint-disable perfectionist/sort-objects -- fields render in key order, and so do the sex options, so sorting would put dateOfBirth before the name fields and FEMALE before MALE */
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
              sex: {
                kind: 'string',
                label: t('core.identificationData.sex.label'),
                options: {
                  MALE: t('core.identificationData.sex.male'),
                  FEMALE: t('core.identificationData.sex.female')
                },
                variant: 'select'
              },
              dateOfBirth: {
                kind: 'date',
                label: t('core.identificationData.dateOfBirth.label')
              }
            },
            /* eslint-enable perfectionist/sort-objects */
            title: t({
              en: 'Additional Information',
              es: 'Información adicional',
              fr: 'Informations supplémentaires'
            })
          }
        ]}
        data-testid="create-user-form"
        initialValues={{
          disabled: false
        }}
        submitBtnLabel={t({
          en: 'Add User',
          es: 'Agregar usuario',
          fr: 'Ajouter un utilisateur'
        })}
        subscribe={{
          // Annotated because libui's `FormProps` leaves `TData` uninstantiated in this one
          // position, so `setValues` is inferred as an error type rather than a setter.
          onChange: (_, setValues: React.Dispatch<React.SetStateAction<PasswordFormValues>>) => {
            applyGeneratedPassword(setValues);
          },
          selector: () => generatedPassword
        }}
        validationSchema={$BaseUserData
          .omit({
            groupIds: true
          })
          .extend({
            basePermissionLevel: $BasePermissionLevel,
            confirmPassword: z.string().min(1),
            email: $Email(t).optional(),
            groupIds: z.set(z.string()).optional(),
            permissionSetId: z.string().optional(),
            phoneNumber: $PhoneNumber(t).optional()
          })
          .check((ctx) => {
            if (!estimatePasswordStrength(ctx.value.password).success) {
              ctx.issues.push({
                code: 'custom',
                fatal: true,
                input: ctx.value.password,
                message: t('common.insufficientPasswordStrength'),
                path: ['password']
              });
              return z.NEVER;
            }
            if (ctx.value.password.toLowerCase() === ctx.value.username.toLowerCase()) {
              ctx.issues.push({
                code: 'custom',
                fatal: true,
                input: ctx.value.password,
                message: t('common.passwordMatchesUsername'),
                path: ['password']
              });
              return z.NEVER;
            }
            if (ctx.value.confirmPassword !== ctx.value.password) {
              ctx.issues.push({
                code: 'custom',
                input: ctx.value.confirmPassword,
                message: t('common.passwordsMustMatch'),
                path: ['confirmPassword']
              });
            }
          })
          .check((ctx) => {
            if (requiresGroup(ctx.value) && !ctx.value.groupIds?.size) {
              ctx.issues.push({
                code: 'custom',
                input: ctx.value.groupIds,
                message: t('common.groupRequired'),
                path: ['groupIds']
              });
            }
          })
          .check(async (ctx) => {
            const existingUsername = await axios.get<{ success: boolean }>(
              `/v1/users/check-username/${encodeURIComponent(ctx.value.username.toLowerCase())}`
            );
            if (existingUsername.data.success) {
              ctx.issues.push({
                code: 'custom',
                input: ctx.value.username,
                message: t('common.usernameExists'),
                path: ['username']
              });
            }
          })}
        onError={onFailedSubmit}
        onSubmit={({ email, groupIds, permissionSetId, phoneNumber, ...data }) => {
          onSuccessfulSubmit();
          return handleSubmit({
            ...data,
            email: omittedIfBlank(email),
            groupIds: Array.from(groupIds ?? []),
            mustResetPassword: isGeneratedPassword(data.password),
            // The field is hidden, not cleared, when the level becomes ADMIN, so a set chosen before
            // then is still in the values -- and the API refuses a set for an administrator.
            permissionSetId:
              data.basePermissionLevel === 'ADMIN' || permissionSetId === NO_PERMISSION_SET
                ? undefined
                : permissionSetId,
            phoneNumber: omittedIfBlank(phoneNumber),
            username: data.username.toLowerCase()
          });
        }}
      />
      <Dialog
        open={fallbackMessage !== null}
        onOpenChange={() => {
          setFallbackMessage(null);
          void navigate({ to: '..' });
        }}
      >
        <Dialog.Content className="max-w-lg" data-testid="welcome-email-fallback">
          <Dialog.Header>
            <Dialog.Title>
              {t({ en: 'Welcome Message', es: 'Mensaje de bienvenida', fr: 'Message de bienvenue' })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: 'The welcome email could not be delivered automatically. Copy the message below and send it to the user manually.',
                es: 'El correo de bienvenida no se pudo entregar automáticamente. Copie el mensaje siguiente y envíeselo al usuario manualmente.',
                fr: "Le courriel de bienvenue n'a pas pu être livré automatiquement. Copiez le message ci-dessous et envoyez-le manuellement à l'utilisateur."
              })}
            </Dialog.Description>
          </Dialog.Header>
          <pre className="bg-muted max-h-72 overflow-auto rounded-md p-4 text-sm whitespace-pre-wrap">
            {fallbackMessage}
          </pre>
          <Dialog.Footer>
            <CopyButton size="md" text={fallbackMessage ?? ''} variant="outline" />
            <Button
              type="button"
              onClick={() => {
                setFallbackMessage(null);
                void navigate({ to: '..' });
              }}
            >
              {t({ en: 'Done', es: 'Listo', fr: 'Terminé' })}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>
    </div>
  );
};

export const Route = createFileRoute('/_app/admin/users/create')({
  component: RouteComponent,
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(groupsQueryOptions()),
      context.queryClient.ensureQueryData(permissionSetsQueryOptions())
    ]);
  }
});
