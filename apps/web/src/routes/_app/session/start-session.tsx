import React, { useEffect, useRef, useState } from 'react';

import { Card, Heading } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { $CreateSessionData, $StartSessionData } from '@opendatacapture/schemas/session';
import { removeSubjectIdScope } from '@opendatacapture/subject-utils';
import { createFileRoute } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'motion/react';

import { PageHeader } from '@/components/PageHeader';
import { SessionInstrumentStep } from '@/components/SessionInstrumentStep';
import { StartSessionForm } from '@/components/StartSessionForm';
import { useCreateSessionMutation } from '@/hooks/useCreateSessionMutation';
import { groupQueryOptions, useGroupQuery } from '@/hooks/useGroupQuery';
import { useShownWalkthrough } from '@/hooks/useShownWalkthrough';
import { subjectCustomIdsQueryOptions, useSubjectCustomIdsQuery } from '@/hooks/useSubjectCustomIdsQuery';
import { useSubjectIdentificationMethodOptions } from '@/hooks/useSubjectIdentificationMethodOptions';
import {
  subjectIdentificationSettingsQueryOptions,
  useSubjectIdentificationSettingsQuery
} from '@/hooks/useSubjectIdentificationSettingsQuery';
import { useAppStore } from '@/store';
import { requireGroupAccess } from '@/utils/group-access';
import { DEMO_SESSION, DEMO_START_SESSION_DATA } from '@/utils/walkthrough';

type PendingSession = {
  details: $CreateSessionData;
  /** The clinician went back to the details; the instrument stays mounted behind them with its answers. */
  isEditingDetails: boolean;
  sessionInstrumentId: string;
};

const RouteComponent = () => {
  const currentGroup = useAppStore((store) => store.currentGroup);
  const currentSession = useAppStore((store) => store.currentSession);
  const startSession = useAppStore((store) => store.startSession);
  const currentUser = useAppStore((store) => store.currentUser);
  const subjectIdentificationSettingsQuery = useSubjectIdentificationSettingsQuery();
  const { preferMethod } = useSubjectIdentificationMethodOptions(subjectIdentificationSettingsQuery.data);
  // The only tutorial that points at the form's fields.
  const isWelcomeTutorialShown = useShownWalkthrough() === 'WELCOME';
  // A tutorial's session is an example too. What the user has entered waits behind both examples, along
  // with the prompt that asks before a tutorial leaves the page and loses it.
  const isExampleSession = currentSession === DEMO_SESSION;
  const isBehindExample = isWelcomeTutorialShown || isExampleSession;
  const [pendingSession, setPendingSession] = useState<null | PendingSession>(null);

  const { t } = useTranslation('session');
  const createSessionMutation = useCreateSessionMutation();
  const subjectCustomIdsQuery = useSubjectCustomIdsQuery({ params: { groupId: currentGroup?.id } });
  // The store holds the group as it was at sign-in, so a session instrument chosen since is read fresh.
  // Only a first read that fails reaches the error boundary: a background refetch that fails keeps the
  // group already on screen, since the boundary would throw away the details and answers entered.
  const groupQuery = useGroupQuery(currentGroup?.id, { throwOnError: (_, query) => query.state.data === undefined });

  const customSubjectIds = subjectCustomIdsQuery.data.map(removeSubjectIdScope);

  // The details name the group they were entered in, so they must not start a session after a switch.
  useEffect(() => {
    setPendingSession(null);
  }, [currentGroup?.id]);

  // Nothing disables the session instrument's submit while a start is in flight, so a second submit
  // waits for the first instead of starting a second session.
  const startingSessionRef = useRef<null | Promise<void>>(null);
  const createSession = (data: $StartSessionData) => {
    startingSessionRef.current ??= (async () => {
      const session = await createSessionMutation.mutateAsync(data);
      setPendingSession(null);
      startSession({ ...session, type: data.type });
    })().finally(() => {
      startingSessionRef.current = null;
    });
    return startingSessionRef.current;
  };

  return (
    <React.Fragment>
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t('startSession')}
        </Heading>
      </PageHeader>
      {currentSession === null && isWelcomeTutorialShown && (
        // Ahead of the user's own form in the document, since the tutorial points at the first field of
        // each kind. It is offered no subjects, so it never looks up a real one who has the example's id.
        <div>
          <StartSessionForm
            currentGroup={currentGroup}
            customSubjectIds={[]}
            initialValues={DEMO_START_SESSION_DATA}
            readOnly={false}
            subjectIdentificationSettings={subjectIdentificationSettingsQuery.data}
            onSubmit={() => Promise.resolve()}
          />
        </div>
      )}
      {(currentSession === null || isExampleSession) && (
        // Kept mounted behind the session instrument and a tutorial's examples, so the details are found
        // again as they were entered.
        <div className={isBehindExample || (pendingSession && !pendingSession.isEditingDetails) ? 'hidden' : undefined}>
          <StartSessionForm
            currentGroup={currentGroup}
            customSubjectIds={customSubjectIds}
            initialValues={{
              sessionType: 'IN_PERSON',
              subjectIdentificationMethod: preferMethod(
                currentGroup?.settings.defaultIdentificationMethod ?? 'CUSTOM_ID'
              )
            }}
            // Details belong to the group they were entered in, where they may have been filled in from an
            // existing subject. The same custom ID in another group is another person.
            key={currentGroup?.id}
            readOnly={currentSession !== null || createSessionMutation.isPending}
            subjectIdentificationSettings={subjectIdentificationSettingsQuery.data}
            username={currentUser?.username}
            onSubmit={async (details) => {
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
      {(currentSession === null || isExampleSession) && pendingSession && (
        // Kept mounted while the details are edited again, so going back loses none of the answers.
        <div className={isBehindExample || pendingSession.isEditingDetails ? 'hidden' : undefined}>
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
            exit={{ opacity: 0, scale: 0.5 }}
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
    requireGroupAccess(useAppStore.getState());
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
