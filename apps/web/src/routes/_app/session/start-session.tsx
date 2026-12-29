import React, { useEffect, useState } from 'react';

import { Card, Heading } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { DEFAULT_GROUP_NAME } from '@opendatacapture/schemas/core';
import type { $StartSessionData } from '@opendatacapture/schemas/session';
import { encodeScopedSubjectId, formatSubjectFullName, removeSubjectIdScope } from '@opendatacapture/subject-utils';
import { createFileRoute } from '@tanstack/react-router';
import { omit } from 'lodash-es';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { PageHeader } from '@/components/PageHeader';
import { SessionInstrumentStep } from '@/components/SessionInstrumentStep';
import { StartSessionForm } from '@/components/StartSessionForm';
import { useCreateSessionMutation } from '@/hooks/useCreateSessionMutation';
import { groupQueryOptions, useGroupQuery } from '@/hooks/useGroupQuery';
import { useIsCreatingSession } from '@/hooks/useIsCreatingSession';
import { useShownWalkthrough } from '@/hooks/useShownWalkthrough';
import { subjectCustomIdsQueryOptions, useSubjectCustomIdsQuery } from '@/hooks/useSubjectCustomIdsQuery';
import { useSubjectIdentificationMethodOptions } from '@/hooks/useSubjectIdentificationMethodOptions';
import {
  subjectIdentificationSettingsQueryOptions,
  useSubjectIdentificationSettingsQuery
} from '@/hooks/useSubjectIdentificationSettingsQuery';
import { useAppStore } from '@/store';
import { requireStartSessionAccess } from '@/utils/group-access';
import { isCustomFieldsChangedError } from '@/utils/start-session-refusal';
import { DEMO_START_SESSION_DATA } from '@/utils/walkthrough';

type PendingSession = {
  details: $StartSessionData;
  /** The clinician went back to the details; the instrument stays mounted behind them with its answers. */
  isEditingDetails: boolean;
  sessionInstrumentId: string;
};

/** Read when an answer arrives, not when it was asked for: the user can switch group in the meantime. */
const isCurrentGroup = (groupId: null | string) => (useAppStore.getState().currentGroup?.id ?? null) === groupId;

const RouteComponent = () => {
  const currentGroup = useAppStore((store) => store.currentGroup);
  const currentSession = useAppStore((store) => store.currentSession);
  const setHasSessionDraft = useAppStore((store) => store.setHasSessionDraft);
  const startSession = useAppStore((store) => store.startSession);
  const currentUser = useAppStore((store) => store.currentUser);
  const subjectIdentificationSettingsQuery = useSubjectIdentificationSettingsQuery();
  const { preferMethod } = useSubjectIdentificationMethodOptions(subjectIdentificationSettingsQuery.data);
  // Never shown once details have been entered, so a tutorial finds nothing here to take away.
  const shownWalkthrough = useShownWalkthrough();
  // The only tutorial that points at the form's fields.
  const isExampleShown = shownWalkthrough === 'WELCOME';
  const defaultInitialValues = {
    sessionType: 'IN_PERSON',
    subjectIdentificationMethod: preferMethod(currentGroup?.settings.defaultIdentificationMethod ?? 'CUSTOM_ID')
  } as const;
  const [pendingSession, setPendingSession] = useState<null | PendingSession>(null);
  const prefersReducedMotion = useReducedMotion();

  const { t } = useTranslation('session');
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const createSessionMutation = useCreateSessionMutation();
  const subjectCustomIdsQuery = useSubjectCustomIdsQuery({ params: { groupId: currentGroup?.id } });
  // The store holds the group as it was at sign-in, so a session instrument chosen since is read fresh.
  // Only a first read that fails reaches the error boundary: a background refetch that fails keeps the
  // group already on screen, since the boundary would throw away the details and answers entered.
  const groupQuery = useGroupQuery(currentGroup?.id, { throwOnError: (_, query) => query.state.data === undefined });

  // The form puts the scope of the group on the id chosen, so an id stored without it, or with that of
  // another group, would be submitted as that of a different subject.
  const customSubjectIds = subjectCustomIdsQuery.data
    .map((storedId) => ({ customId: removeSubjectIdScope(storedId), storedId }))
    .filter(({ customId, storedId }) => {
      return encodeScopedSubjectId(customId, { groupName: currentGroup?.name ?? DEFAULT_GROUP_NAME }) === storedId;
    })
    .map(({ customId }) => customId);

  // The details name the group they were entered in, so they must not start a session after a switch.
  useEffect(() => {
    setPendingSession(null);
  }, [currentGroup?.id]);

  // One session at a time, wherever it was asked for: the answer to a slow request would otherwise replace
  // a newer session, and what is recorded next would be saved under the wrong subject.
  const isCreatingSession = useIsCreatingSession();

  const handleAbandon = () => {
    addNotification({
      message: t({
        en: 'The form was left before the session was started. No session was created.',
        es: 'Se salió del formulario antes de que se iniciara la sesión. No se creó ninguna sesión.',
        fr: 'Le formulaire a été quitté avant le démarrage de la session. Aucune session n’a été créée.'
      }),
      title: t({ en: 'Session Not Started', es: 'Sesión no iniciada', fr: 'Session non démarrée' }),
      type: 'warning'
    });
  };

  const createSession = async (data: $StartSessionData) => {
    const { firstName, lastName } = data.subjectData;
    const session = await createSessionMutation
      .mutateAsync(
        subjectIdentificationSettingsQuery.data.isNameSavingEnabled
          ? data
          : { ...data, subjectData: omit(data.subjectData, ['firstName', 'lastName']) }
      )
      .catch((error: unknown) => {
        if (isCustomFieldsChangedError(error)) {
          // The fields are in the details, which a session instrument is shown in place of.
          setPendingSession((pending) => pending && { ...pending, isEditingDetails: true });
        }
        throw error;
      });
    // Records are filed under the current group, so another group's session must never be the current one.
    if (!isCurrentGroup(data.groupId)) {
      addNotification({
        message: t({
          en: 'The session was started in the group you were in before, so it is not in progress here.',
          es: 'La sesión se inició en el grupo en el que estaba antes, por lo que no está en curso aquí.',
          fr: 'La session a été démarrée dans le groupe où vous étiez auparavant, elle n’est donc pas en cours ici.'
        }),
        title: t({
          en: 'Session Started in Another Group',
          es: 'Sesión iniciada en otro grupo',
          fr: 'Session démarrée dans un autre groupe'
        }),
        type: 'warning'
      });
      return;
    }
    setPendingSession(null);
    startSession({
      ...session,
      // The name typed stands in for one that is not saved, so staff can check they have the right
      // person. A name saved only in part is replaced whole, since a mixture could name someone else.
      // The store keeps the session in memory only.
      subject:
        session.subject && formatSubjectFullName(session.subject) === null
          ? { ...session.subject, ...(firstName && lastName && { firstName, lastName }) }
          : session.subject,
      type: data.type
    });
  };

  return (
    <React.Fragment>
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t('startSession')}
        </Heading>
      </PageHeader>
      {currentSession === null && (
        // Kept mounted behind the session instrument, so going back finds the details as they were entered.
        <div
          className={pendingSession && !pendingSession.isEditingDetails ? 'hidden' : undefined}
          // A tutorial only points at the form, whose real lookups and submission are not for its example.
          inert={shownWalkthrough !== null}
        >
          <StartSessionForm
            currentGroup={currentGroup}
            // The example is offered none, or it would fill in the details of a real subject with its id.
            customSubjectIds={isExampleShown ? [] : customSubjectIds}
            initialValues={isExampleShown ? DEMO_START_SESSION_DATA : defaultInitialValues}
            // The form reads its initial values only as it mounts. Details also belong to the group they
            // were entered in, where they may have been filled in from an existing subject: the same custom
            // ID in another group is another person.
            key={isExampleShown ? 'example' : currentGroup?.id}
            readOnly={isCreatingSession}
            subjectIdentificationSettings={subjectIdentificationSettingsQuery.data}
            username={currentUser?.username}
            onAbandon={handleAbandon}
            onDraftChange={setHasSessionDraft}
            onSubmit={async (details) => {
              // The form is still mounted for a moment after a switch, while the new group's data loads.
              if (!isCurrentGroup(details.groupId)) {
                handleAbandon();
                return;
              }
              const sessionInstrumentId = groupQuery.data?.settings.sessionInstrumentId;
              if (sessionInstrumentId) {
                setPendingSession({ details, isEditingDetails: false, sessionInstrumentId });
                return;
              }
              await createSession(details);
            }}
          />
        </div>
      )}
      {currentSession === null && pendingSession && (
        // Kept mounted while the details are edited again, so going back loses none of the answers.
        <div className={pendingSession.isEditingDetails ? 'hidden' : undefined}>
          <SessionInstrumentStep
            instrumentId={pendingSession.sessionInstrumentId}
            key={pendingSession.sessionInstrumentId}
            onBack={() => setPendingSession({ ...pendingSession, isEditingDetails: true })}
            onSubmit={async (result) => {
              const { details } = pendingSession;
              await createSession({
                ...details,
                // An in-person session is dated when it is created, which is now that its form is submitted.
                date: details.type === 'IN_PERSON' ? new Date() : details.date,
                sessionInstrumentAnswers: { data: result.data, instrumentId: result.instrumentId }
              });
            }}
          />
        </div>
      )}
      <AnimatePresence>
        {currentSession !== null && (
          <motion.div
            animate={{ opacity: 1, scale: 1 }}
            className="flex grow"
            // Under reduced motion a change of size is instant, so the card would shrink before it had faded.
            exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.5 }}
            initial={{ opacity: 0, scale: 0.5 }}
            key="modal"
            transition={{ duration: 0.3 }}
          >
            <div className="flex grow items-center justify-center">
              <Card className="mx-auto flex max-w-2xl flex-col items-center p-12 opacity-70">
                <svg
                  className="mb-3 size-10 text-green-900 dark:text-green-500"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                >
                  <motion.circle
                    animate={{ pathLength: 1 }}
                    cx="12"
                    cy="12"
                    initial={{ pathLength: 0 }}
                    r="10"
                    strokeLinecap="round"
                    transition={{ duration: 0.5 }}
                  />
                  <motion.path
                    animate={{ pathLength: 1 }}
                    d="M 7.5 12 L 10.5 15 L 16.5 8.5"
                    initial={{ pathLength: 0 }}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    transition={{ delay: 0.5, duration: 0.4 }}
                  />
                </svg>
                <h5 className="font-semibold text-green-900 dark:text-green-500">
                  {t({
                    en: 'Session Successfully Started',
                    es: 'La sesión se inició correctamente',
                    fr: 'Session démarrée avec succès'
                  })}
                </h5>
                <p className="text-sm text-green-700 dark:text-green-300">
                  {t({
                    en: 'End the current session before completing this form again.',
                    es: 'Finalice la sesión actual antes de volver a completar este formulario.',
                    fr: 'Mettez fin à la session en cours avant de remplir à nouveau ce formulaire.'
                  })}
                </p>
              </Card>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </React.Fragment>
  );
};

export const Route = createFileRoute('/_app/session/start-session')({
  beforeLoad: () => {
    requireStartSessionAccess(useAppStore.getState());
  },
  component: RouteComponent,
  loader: async ({ context }) => {
    const { currentGroup } = useAppStore.getState();
    await Promise.all([
      context.queryClient.ensureQueryData(subjectCustomIdsQueryOptions({ params: { groupId: currentGroup?.id } })),
      context.queryClient.ensureQueryData(subjectIdentificationSettingsQueryOptions()),
      currentGroup ? context.queryClient.ensureQueryData(groupQueryOptions(currentGroup.id)) : null
    ]);
  }
});
