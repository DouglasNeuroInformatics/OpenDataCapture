import { useEffect, useRef, useState } from 'react';

import { ThemeToggle } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CoreProvider } from '@douglasneuroinformatics/libui/providers';
import { Branding, InstrumentRenderer, LanguageToggle } from '@opendatacapture/react-core';
import type { InstrumentSubmitHandler } from '@opendatacapture/react-core';
import type { UpdateRemoteAssignmentData } from '@opendatacapture/schemas/assignment';
import type { ActiveLanguages, Language } from '@opendatacapture/schemas/core';
import type { InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import axios from 'axios';

import CapWidget from './components/Cap';
import CompletionRedirect from './components/CompletionRedirect';
import Landing from './components/Landing';
import Unavailable from './components/Unavailable';

import type { UnavailableReason } from './components/Unavailable';

import './services/axios';
import './services/i18n';

type BaseRootProps = {
  activeLanguages: ActiveLanguages;
  language: Language;
};

type AssignmentProps = {
  id: string;
  initialSeriesIndex?: number;
  redirectUrl?: string;
  target: InstrumentBundleContainer;
  token: string;
};

type AssignmentRootProps = AssignmentProps & BaseRootProps & { kind: 'assignment' };

type LandingRootProps = BaseRootProps & { kind: 'landing' };

type UnavailableRootProps = BaseRootProps & { kind: 'unavailable'; reason: UnavailableReason };

type RootProps = AssignmentRootProps | LandingRootProps | UnavailableRootProps;

const Assignment = ({ id, initialSeriesIndex, redirectUrl, target, token }: AssignmentProps) => {
  const { t } = useTranslation();
  const notifications = useNotificationsStore();

  const [verified, setVerified] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  // Solving the Cap challenge redeems a short-lived token; exchange it immediately for a
  // server-side verification flag so the form is not bound by the token's 20-minute lifetime.
  const handleSolve = async (token: string) => {
    try {
      await axios.post('/api/auth/verify', { id, token });
      setVerified(true);
    } catch {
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

  const handleSubmit: InstrumentSubmitHandler = async (result) => {
    if (!verified) {
      notifications.addNotification({
        message: t({
          en: 'Complete the verification challenge first.',
          es: 'Complete primero el desafío de verificación.',
          fr: "Relevez d'abord le défi de vérification."
        }),
        type: 'error'
      });
      return;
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
      return;
    }
    await axios.patch(`/api/assignments/${id}`, updateData, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    notifications.addNotification({ type: 'success' });
    if (updateData.status === 'COMPLETE') {
      setIsComplete(true);
    }
  };

  return (
    <>
      <InstrumentRenderer
        disableSummaryActions
        beforeBegin={<CapWidget onSolve={(token) => void handleSolve(token)} />}
        className="min-h-full w-full"
        // A celebration is drawn only where somebody could have turned it off. Traffic flows API ->
        // gateway alone, and the push carries no such setting, so a participant completing an
        // assignment here cannot be covered by the instance or group choice an administrator makes.
        completionAnimation="none"
        disableBegin={!verified}
        initialSeriesIndex={initialSeriesIndex}
        target={target}
        onSubmit={handleSubmit}
      />
      {isComplete && redirectUrl && <CompletionRedirect url={redirectUrl} />}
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
