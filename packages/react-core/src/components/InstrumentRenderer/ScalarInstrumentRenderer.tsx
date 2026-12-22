import { useState } from 'react';
import type { ReactNode } from 'react';

import { replacer } from '@douglasneuroinformatics/libjs';
import { Spinner } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { InterpretOptions } from '@opendatacapture/instrument-interpreter';
import type { AnyScalarInstrument, AnyUnilingualScalarInstrument, Json } from '@opendatacapture/runtime-core';
import type { Language } from '@opendatacapture/schemas/core';
import type { ScalarInstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import { match } from 'ts-pattern';

import { useInstrumentLanguage } from '../../hooks/useInstrumentLanguage';
import { useInterpretedInstrument } from '../../hooks/useInterpretedInstrument';
import { FileInstrumentContent } from '../FileInstrumentContent';
import { FormContent } from '../FormContent';
import { InstrumentOverview } from '../InstrumentOverview';
import { InstrumentSummary } from '../InstrumentSummary';
import { InteractiveContent } from '../InteractiveContent';
import { ContentPlaceholder } from './ContentPlaceholder';
import { InstrumentRendererContainer } from './InstrumentRendererContainer';
import { SubmissionSavedNotice } from './SubmissionSavedNotice';
import { useAcceptedSave } from './useAcceptedSave';
import { validateSubmission } from './validateSubmission';

import type { LocalizedText, SubjectDisplayInfo } from '../../types';
import type { NavigationBlockerComponent } from '../NavigationBlockerDialog';
import type { AnyContentResult, InstrumentSubmitHandler } from './types';

export type ScalarInstrumentRendererProps = {
  /** Content rendered directly above the "Begin" button on the overview screen. */
  beforeBegin?: ReactNode;
  className?: string;
  /** When true, the "Begin" button on the overview screen is disabled. */
  disableBegin?: boolean;
  /** Whether to disable copy, download, print in the final summary */
  disableSummaryActions?: boolean;
  /**
   * The language to run the instrument in, leaving the interface language alone. Defaults to the interface language.
   * Naming one also skips an interactive instrument's own language selection screen, since the choice is made.
   */
  language?: Language;
  NavigationBlocker?: NavigationBlockerComponent;
  /** @deprecated */
  onCompileError?: (error: Error) => void;
  onSubmit: InstrumentSubmitHandler<AnyScalarInstrument['kind']>;
  /** @deprecated */
  options?: InterpretOptions;
  /**
   * Whether the host's `onSubmit` persists the submission, and so whether the subject may be told
   * their results were saved. A preview leaves it off, since nothing it submits is kept.
   */
  savesSubmissions?: boolean;
  subject?: SubjectDisplayInfo;
  /** A localizable label for the form's submit button. */
  submitButtonLabel?: LocalizedText;
  target: Pick<ScalarInstrumentBundleContainer, 'bundle' | 'id'>;
  /** The collection timestamp saved with the record, including for retrospective sessions. */
  timeCollected?: number;
  /** Time zone for the completion summary, using the host browser by default. */
  timeZone?: string;
};

export const ScalarInstrumentRenderer = ({
  beforeBegin,
  className,
  disableBegin,
  disableSummaryActions,
  language,
  NavigationBlocker,
  onCompileError,
  onSubmit,
  options,
  savesSubmissions,
  subject,
  submitButtonLabel,
  target,
  timeCollected,
  timeZone
}: ScalarInstrumentRendererProps) => {
  const [data, setData] = useState<unknown>();
  const { changeContentLanguage, contentLanguage, holdContentLanguage } = useInstrumentLanguage(language);
  const interpreted = useInterpretedInstrument<AnyUnilingualScalarInstrument>(target.bundle, options, contentLanguage);
  const [index, setIndex] = useState<0 | 1 | 2>(0);
  const { t } = useTranslation();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const { acceptSave, getAcceptedSave } = useAcceptedSave(target.id);

  const createSubmitHandler = (instrument: AnyUnilingualScalarInstrument) => {
    return async ({ data, ...result }: AnyContentResult) => {
      const acceptedSave = getAcceptedSave();
      if (acceptedSave) {
        return acceptedSave;
      }
      const serializedData = JSON.parse(JSON.stringify(data, replacer)) as Json;
      const validationResult = validateSubmission(instrument, serializedData);
      if (!validationResult.success) {
        addNotification({
          message: t({
            en: 'The information submitted is invalid and cannot be saved. Contact the platform administrator.',
            es: 'La información enviada no es válida y no se puede guardar. Comuníquese con el administrador de la plataforma.',
            fr: "Les informations soumises sont invalides et ne peuvent pas être enregistrées. Contactez l'administrateur de la plateforme."
          }),
          type: 'error'
        });
        throw new Error('Refused a submission that its validation schema rejects', { cause: validationResult.issues });
      }
      await acceptSave(
        onSubmit({
          ...result,
          // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- validateSubmission has just checked this round-trip against the instrument's schema, but onSubmit's data type varies by instrument kind and cannot be derived from what JSON.parse returns
          data: JSON.parse(JSON.stringify(data, replacer)),
          instrumentId: target.id
        })
      );
      setIndex(2);
      setData(data);
    };
  };

  return (
    <InstrumentRendererContainer className={className} index={index} NavigationBlocker={NavigationBlocker}>
      {match(interpreted)
        .with({ status: 'LOADING' }, () => <Spinner />)
        .with({ status: 'ERROR' }, ({ error }) => {
          if (onCompileError) {
            onCompileError(error);
          }
          return (
            <ContentPlaceholder
              message={t({
                en: 'An unexpected error occurred while loading this instrument. Contact the platform administrator for assistance.',
                es: 'Se produjo un error inesperado al cargar este instrumento. Comuníquese con el administrador de la plataforma para obtener ayuda.',
                fr: "Une erreur inattendue s'est produite lors du chargement de cet instrument. Contactez l'administrateur de la plateforme pour obtenir de l'aide."
              })}
              title={t({
                en: 'Failed to Load Instrument',
                es: 'Error al cargar el instrumento',
                fr: "Échec du chargement de l'instrument"
              })}
            />
          );
        })
        .with({ status: 'DONE' }, ({ instrument }) => {
          return match({ index, instrument })
            .with({ index: 0 }, () => (
              <InstrumentOverview
                beforeBegin={beforeBegin}
                disableBegin={disableBegin}
                instrument={instrument}
                onNext={() => setIndex(1)}
              />
            ))
            .with({ index: 1, instrument: { kind: 'FORM' } }, ({ instrument }) => (
              <FormContent
                instrument={instrument}
                submitButtonLabel={submitButtonLabel}
                onSubmit={createSubmitHandler(instrument)}
              />
            ))
            .with({ index: 1, instrument: { kind: 'INTERACTIVE' } }, ({ instrument }) => (
              <InteractiveContent
                bundle={target.bundle}
                instrument={instrument}
                language={contentLanguage}
                skipLanguageSelect={language !== undefined}
                onChangeLanguage={changeContentLanguage}
                onLockLanguage={holdContentLanguage}
                onSubmit={createSubmitHandler(instrument)}
              />
            ))
            .with({ index: 1, instrument: { kind: 'FILE' } }, ({ instrument }) => {
              return <FileInstrumentContent instrument={instrument} onSubmit={createSubmitHandler(instrument)} />;
            })
            .with({ index: 2 }, () => (
              <div className="space-y-8">
                {savesSubmissions && <SubmissionSavedNotice />}
                <InstrumentSummary
                  data={data}
                  disableActions={disableSummaryActions}
                  instrument={instrument}
                  subject={subject}
                  timeCollected={timeCollected ?? Date.now()}
                  timeZone={timeZone}
                />
              </div>
            ))
            .otherwise(() => null);
        })
        .exhaustive()}
    </InstrumentRendererContainer>
  );
};
