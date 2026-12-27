import React, { useEffect, useRef, useState } from 'react';

import { toBasicISOString } from '@douglasneuroinformatics/libjs';
import { Button, Dialog, Form, Heading, Input, Label, Sheet } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CopyButton } from '@opendatacapture/react-core';
import type { $CreateAssignmentData, Assignment } from '@opendatacapture/schemas/assignment';
import type { Language } from '@opendatacapture/schemas/core';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { z } from 'zod/v4';

import { AdministrationOptions } from '@/components/AdministrationOptions';
import { AssignmentEmailForm } from '@/components/AssignmentEmailForm';
import { InstrumentShowcase } from '@/components/InstrumentShowcase';
import { PageHeader } from '@/components/PageHeader';
import { QRCode } from '@/components/QRCode';
import { WithFallback } from '@/components/WithFallback';
import { config } from '@/config';
import { useAdministrationChoice } from '@/hooks/useAdministrationChoice';
import { useCreateAssignment } from '@/hooks/useCreateAssignment';
import { useCurrentGroupDetails } from '@/hooks/useCurrentGroupDetails';
import { useInstrumentInfoQuery } from '@/hooks/useInstrumentInfoQuery';
import { useInstrumentSearchFocus } from '@/hooks/useInstrumentSearchFocus';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useAppStore } from '@/store';
import { selectRemotelyAssignableInstruments } from '@/utils/administrable-instruments';
import { getDefaultExpiryDay } from '@/utils/assignment-duration';
import { toAssignmentExpiry } from '@/utils/assignment-expiry';
import { COPY_LINK_LABEL } from '@/utils/assignment-link';
import { localDayFromToday } from '@/utils/date-time';
import { requireGroupAccess } from '@/utils/group-access';
import { $RedirectUrl, omittedIfBlank } from '@/utils/validation';

/** Slide-over panel shown after an assignment is created, displaying the URL, copy button, and QR code */
const AssignmentResultSlider: React.FC<{
  assignment: Assignment | null;
  instrumentLanguages?: string[];
  isOpen: boolean;
  language: Language | undefined;
  setIsOpen: (isOpen: boolean) => void;
  title: string | undefined;
}> = ({ assignment, instrumentLanguages, isOpen, language, setIsOpen, title }) => {
  const { t } = useTranslation();
  const url = assignment?.url;

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <Sheet.Content className="flex h-full flex-col">
        <Sheet.Header>
          <Sheet.Title>{title}</Sheet.Title>
          <Sheet.Description>
            {t({
              en: 'Share this link with the subject to complete the assignment remotely. If the link is lost, it can be found by navigating to View Current Subject, selecting the Assignments tab, and clicking on the assignment.',
              es: 'Comparta este enlace con el sujeto para que complete la tarea de forma remota. Si se pierde el enlace, puede encontrarlo en Ver el sujeto actual, seleccionando la pestaña Tareas y haciendo clic en la tarea.',
              fr: "Partagez ce lien avec le sujet pour compléter la tâche à distance. Si le lien est perdu, il peut être retrouvé en naviguant vers Voir le sujet actuel, en sélectionnant l'onglet Tâches, puis en cliquant sur la tâche."
            })}
          </Sheet.Description>
        </Sheet.Header>
        <Sheet.Body className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-col gap-3">
            <Label asChild>
              <a className="hover:underline" href={url} rel="noreferrer" target="_blank">
                {t({
                  en: 'Assignment Link',
                  es: 'Enlace de la tarea',
                  fr: 'Lien de la tâche'
                })}
              </a>
            </Label>
            <div className="flex gap-2">
              <Input readOnly className="h-9" value={url} />
              <CopyButton label={COPY_LINK_LABEL} size="sm" text={url ?? ''} variant="outline" />
            </div>
            <QRCode url={url ?? 'javascript:void(0)'} />
            <AssignmentEmailForm
              assignment={assignment}
              initialLanguage={language}
              instrumentLanguages={instrumentLanguages}
              key={assignment?.id}
            />
          </div>
        </Sheet.Body>
        <Sheet.Footer>
          <Button
            className="w-full text-sm"
            label={t('core.close')}
            variant="secondary"
            onClick={() => setIsOpen(false)}
          />
        </Sheet.Footer>
      </Sheet.Content>
    </Sheet>
  );
};

/**
 * Remote assignment page — displays the instrument showcase (same cards as "Administer Instrument")
 * and allows the user to select an instrument to assign remotely to the current session's subject.
 * Requires an active session; redirects to start-session if none exists.
 *
 * @see {@link https://github.com/DouglasNeuroInformatics/OpenDataCapture/issues/1317 | Issue #1317 — Option #2}
 */
const RouteComponent = () => {
  const currentGroup = useAppStore((store) => store.currentGroup);
  const currentGroupDetails = useCurrentGroupDetails();
  const currentSession = useAppStore((store) => store.currentSession);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const setupStateQuery = useSetupStateQuery();
  const createAssignmentMutation = useCreateAssignment();
  const { choice, pick, setLanguage } = useAdministrationChoice(setupStateQuery.data.activeLanguages);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const createDialogRef = useRef<HTMLDivElement>(null);
  const [isResultSliderOpen, setIsResultSliderOpen] = useState(false);
  const [assignment, setAssignment] = useState<Assignment | null>(null);

  useEffect(() => {
    if (!currentSession) {
      void navigate({ to: '/session/start-session' });
    }
  }, [currentSession]);
  useInstrumentSearchFocus();

  if (!currentSession) {
    return null;
  }

  return (
    <div data-testid="remote-assignment-page">
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t({
            en: 'Remote Assignment',
            es: 'Tarea remota',
            fr: 'Tâche à distance'
          })}
        </Heading>
      </PageHeader>
      <WithFallback
        Component={InstrumentShowcase}
        props={{
          data: selectRemotelyAssignableInstruments(instrumentInfoQuery.data, currentGroupDetails),
          onSelect: (instrument) => {
            pick(instrument);
            setIsCreateModalOpen(true);
          }
        }}
      />
      <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
        <Dialog.Content
          ref={createDialogRef}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            createDialogRef.current?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
          }}
        >
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: 'Create Remote Assignment',
                es: 'Crear tarea remota',
                fr: 'Créer une tâche à distance'
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t(
                {
                  en: 'Assign "{}" to the current subject for remote completion.',
                  es: 'Asignar "{}" al sujeto actual para que la complete de forma remota.',
                  fr: 'Assigner « {} » au sujet actuel pour une réalisation à distance.'
                },
                { args: [choice?.instrument.details.title ?? ''] }
              )}
            </Dialog.Description>
          </Dialog.Header>
          {choice && (
            <React.Fragment>
              <AdministrationOptions choice={choice} onLanguageChange={setLanguage} />
              <Form
                suspendWhileSubmitting
                content={{
                  expiresAt: {
                    kind: 'date',
                    label: t({
                      en: 'Expires At',
                      es: 'Vence el',
                      fr: "Date d'expiration"
                    })
                  },
                  redirectUrl: {
                    description: t({
                      en: 'Where to send the subject once they finish. Must start with https://.',
                      es: 'Adónde enviar al sujeto cuando termine. Debe comenzar con https://.',
                      fr: "Adresse vers laquelle rediriger le sujet une fois qu'il a terminé. Doit commencer par https://."
                    }),
                    kind: 'string',
                    label: t({
                      en: 'Redirect URL (Optional)',
                      es: 'URL de redirección (opcional)',
                      fr: 'URL de redirection (facultatif)'
                    }),
                    variant: 'input'
                  }
                }}
                // The date field holds the day it shows as midnight UTC, whatever the browser's time zone.
                initialValues={{
                  expiresAt: new Date(getDefaultExpiryDay(setupStateQuery.data.defaultAssignmentDurationDays))
                }}
                validationSchema={
                  z.object({
                    expiresAt: z.date().refine((value) => toBasicISOString(value) > localDayFromToday(0), {
                      message: t({
                        en: 'Expiry date must be in the future',
                        es: 'La fecha de vencimiento debe ser futura',
                        fr: "La date d'expiration doit être dans le futur"
                      })
                    }),
                    redirectUrl: $RedirectUrl.optional()
                  }) satisfies z.ZodType<Pick<$CreateAssignmentData, 'expiresAt' | 'redirectUrl'>>
                }
                onSubmit={async ({ expiresAt, redirectUrl }) => {
                  const created = await createAssignmentMutation.mutateAsync({
                    data: {
                      ...toAssignmentExpiry(toBasicISOString(expiresAt)),
                      groupId: currentGroup?.id,
                      instrumentId: choice.instrument.id,
                      language: choice.language,
                      redirectUrl: omittedIfBlank(redirectUrl),
                      subjectId: currentSession.subjectId
                    }
                  });
                  setAssignment(created);
                  setIsCreateModalOpen(false);
                  setIsResultSliderOpen(true);
                }}
              />
            </React.Fragment>
          )}
        </Dialog.Content>
      </Dialog>
      <AssignmentResultSlider
        assignment={assignment}
        instrumentLanguages={choice?.instrument.supportedLanguages}
        isOpen={isResultSliderOpen}
        language={choice?.language}
        setIsOpen={setIsResultSliderOpen}
        title={choice?.instrument.details.title}
      />
    </div>
  );
};

export const Route = createFileRoute('/_app/session/remote-assignment')({
  beforeLoad: () => {
    if (!config.setup.isGatewayEnabled) {
      throw redirect({ to: '/dashboard' });
    }
    requireGroupAccess(useAppStore.getState());
  },
  component: RouteComponent
});
