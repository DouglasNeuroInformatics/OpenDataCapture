import { useEffect, useRef, useState } from 'react';

import { ThemeToggle } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CoreProvider } from '@douglasneuroinformatics/libui/providers';
import { Branding, InstrumentRenderer, LanguageToggle } from '@opendatacapture/react-core';
import type { InstrumentSubmitHandler } from '@opendatacapture/react-core';
import type { UpdateRemoteAssignmentData } from '@opendatacapture/schemas/assignment';
import type { ActiveLanguages, Language } from '@opendatacapture/schemas/core';
import type { AssignmentRefusal, AssignmentVerificationResult } from '@opendatacapture/schemas/gateway';
import type { InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import axios from 'axios';

import CapWidget from './components/Cap';
import CompletionRedirect from './components/CompletionRedirect';
import Landing from './components/Landing';
import SeriesResumeNotice from './components/SeriesResumeNotice';
import SubmissionRefused from './components/SubmissionRefused';
import Unavailable from './components/Unavailable';
import { getAssignmentRefusal } from './services/axios';
import { i18n } from './services/i18n';

import type { UnavailableReason } from './components/Unavailable';

type BaseRootProps = {
  activeLanguages: ActiveLanguages;
  language: Language;
};

type AssignmentProps = {
  id: string;
  initialSeriesIndex?: number;
  redirectUrl?: string;
  target: InstrumentBundleContainer;
};

type AssignmentRootProps = AssignmentProps & BaseRootProps & { kind: 'assignment' };

type LandingRootProps = BaseRootProps & { kind: 'landing' };

type UnavailableRootProps = BaseRootProps & { kind: 'unavailable'; reason: UnavailableReason };

type RootProps = AssignmentRootProps | LandingRootProps | UnavailableRootProps;

const Assignment = ({ id, initialSeriesIndex, redirectUrl, target }: AssignmentProps) => {
  const { t } = useTranslation();
  const notifications = useNotificationsStore();

  const [token, setToken] = useState<string>();
  const [failedVerificationCount, setFailedVerificationCount] = useState(0);
  const [isComplete, setIsComplete] = useState(false);
  const [refusal, setRefusal] = useState<AssignmentRefusal['code']>();
  const [resumeIndex, setResumeIndex] = useState<number>();
  const savedItemNotificationIdRef = useRef<number>(undefined);

  // Solving the Cap challenge redeems a token that lasts 20 minutes; exchange it immediately for the
  // one that authorizes submissions, which does not expire, so the form is not bound by that lifetime.
  const handleSolve = async (capToken: string) => {
    try {
      const response = await axios.post<AssignmentVerificationResult>('/api/auth/verify', { id, token: capToken });
      setToken(response.data.token);
    } catch (error) {
      if (getAssignmentRefusal(error)) {
        // Nothing has been filled in yet, and the server has a page that says why the link is inactive.
        window.location.replace(`?lang=${i18n.resolvedLanguage}`);
        return;
      }
      setFailedVerificationCount((count) => count + 1);
      notifications.addNotification({
        message: t({
          en: 'Verification failed. Try again.',
          es: 'La verificación falló. Inténtelo de nuevo.',
          fr: 'La vérification a échoué. Réessayez.'
        }),
        type: 'error'
      });
    }
  };

  // The renderer goes on as though the answers were saved unless this throws.
  const handleSubmit: InstrumentSubmitHandler = async (result) => {
    if (!token) {
      notifications.addNotification({
        message: t({
          en: 'Complete the verification challenge first.',
          es: 'Complete primero el desafío de verificación.',
          fr: "Relevez d'abord le défi de vérification."
        }),
        type: 'error'
      });
      throw new Error('Cannot submit before verification');
    }
    let updateData: UpdateRemoteAssignmentData;
    if (target.kind === 'SERIES' && result.kind === 'SERIES') {
      updateData = {
        ...result,
        status: result.complete ? 'COMPLETE' : undefined
      };
    } else if (target.kind !== 'SERIES') {
      updateData = {
        data: result.data,
        kind: 'SCALAR',
        status: 'COMPLETE'
      };
    } else {
      notifications.addNotification({
        message: t({
          en: 'An unexpected error occurred. Contact the person who sent you this link.',
          es: 'Ocurrió un error inesperado. Comuníquese con la persona que le envió este enlace.',
          fr: "Une erreur inattendue s'est produite. Communiquez avec la personne qui vous a envoyé ce lien."
        }),
        type: 'error'
      });
      throw new Error(`Cannot submit result of kind '${result.kind}' for target of kind '${target.kind}'`);
    }
    // The confirmation of the previous item must not stay up beside what is said about this one.
    if (savedItemNotificationIdRef.current) {
      notifications.dismissNotification(savedItemNotificationIdRef.current);
    }
    try {
      await axios.patch(`/api/assignments/${id}`, updateData, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
    } catch (error) {
      const newRefusal = getAssignmentRefusal(error);
      // Answers that end the series, as when consent is declined, must not lead on to its next item.
      if (newRefusal?.code === 'SERIES_ITEM_MISMATCH' && updateData.status !== 'COMPLETE') {
        setResumeIndex(newRefusal.nextItemIndex);
      } else if (newRefusal) {
        setRefusal(newRefusal.code);
      }
      throw error;
    }
    if (updateData.status === 'COMPLETE') {
      setIsComplete(true);
    } else if (result.kind === 'SERIES' && result.skipProgress) {
      notifications.addNotification({
        message: t({
          en: 'Your answers were saved. Continue with the next questionnaire.',
          es: 'Sus respuestas se guardaron. Continúe con el siguiente cuestionario.',
          fr: 'Vos réponses ont été enregistrées. Passez au questionnaire suivant.'
        }),
        type: 'success'
      });
      savedItemNotificationIdRef.current = useNotificationsStore.getState().notifications.at(-1)?.id;
    }
  };

  if (refusal) {
    return (
      <>
        <SubmissionRefused reason={refusal} />
        {refusal === 'ASSIGNMENT_COMPLETED' && redirectUrl && <CompletionRedirect url={redirectUrl} />}
      </>
    );
  }

  return (
    <>
      <InstrumentRenderer
        disableSummaryActions
        savesSubmissions
        beforeBegin={
          resumeIndex === undefined ? (
            // A solved widget stays disabled until its token expires, so each failure needs a new one.
            <CapWidget key={failedVerificationCount} onSolve={(capToken) => void handleSolve(capToken)} />
          ) : (
            <SeriesResumeNotice />
          )
        }
        className="min-h-full w-full"
        // A celebration is drawn only where somebody could have turned it off. Traffic flows API ->
        // gateway alone, and the push carries no such setting, so a participant completing an
        // assignment here cannot be covered by the instance or group choice an administrator makes.
        completionAnimation="none"
        disableBegin={!token}
        initialSeriesIndex={resumeIndex ?? initialSeriesIndex}
        // Mounted again at each new position, since the renderer reads the initial one only once.
        key={resumeIndex}
        target={target}
        onSubmit={handleSubmit}
      />
      {isComplete && redirectUrl && <CompletionRedirect url={redirectUrl} />}
      {/* libui draws a notification without announcing it, so a screen reader is told here. */}
      <div className="sr-only" role="status">
        {notifications.notifications.map(({ id, message, title, type }) => (
          <p key={id}>
            {title ?? t(`libui.notifications.types.${type}`)} {message}
          </p>
        ))}
      </div>
    </>
  );
};

const RootContent = (props: RootProps) => {
  switch (props.kind) {
    case 'assignment':
      return <Assignment {...props} />;
    case 'landing':
      return <Landing />;
    case 'unavailable':
      return <Unavailable reason={props.reason} />;
  }
};

// `language` is not read here: the entry points apply it to the translator before render, so that
// the server and the client start from the same resolved language.
export const Root = (props: RootProps) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current!.style.display = 'flex';
  }, []);

  return (
    <CoreProvider>
      <div className="flex h-screen flex-col" ref={ref} style={{ display: 'none' }}>
        <header className="fixed top-0 z-10 w-full bg-white/80 text-slate-700 shadow-sm backdrop-blur-lg dark:bg-slate-800/75 dark:text-slate-300">
          <div className="container flex items-center justify-between py-3 font-medium">
            <Branding className="[&>span]:hidden sm:[&>span]:block" fontSize="md" />
            <div className="flex gap-3">
              <ThemeToggle className="h-9 w-9" />
              <LanguageToggle activeLanguages={props.activeLanguages} triggerClassName="h-9 w-9" />
            </div>
          </div>
        </header>
        <main className="container flex min-h-0 max-w-3xl grow flex-col pt-32 pb-16 xl:max-w-5xl">
          <RootContent {...props} />
        </main>
      </div>
    </CoreProvider>
  );
};

export type { RootProps };
