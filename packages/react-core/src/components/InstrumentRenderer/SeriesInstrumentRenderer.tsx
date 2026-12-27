import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { replacer } from '@douglasneuroinformatics/libjs';
import { Heading, Spinner } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { getSeriesInstrumentParams } from '@opendatacapture/instrument-utils';
import type { AnyUnilingualScalarInstrument, Json, UnilingualSeriesInstrument } from '@opendatacapture/runtime-core';
import { DEFAULT_SERIES_COMPLETION_ANIMATION } from '@opendatacapture/schemas/core';
import type { Language, SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import type { SeriesInstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import { CircleCheckIcon } from 'lucide-react';
import { match } from 'ts-pattern';

import { useInstrumentLanguage } from '../../hooks/useInstrumentLanguage';
import { useInterpretedInstrument } from '../../hooks/useInterpretedInstrument';
import { FormContent } from '../FormContent';
import { InstrumentOverview } from '../InstrumentOverview';
import { InteractiveContent } from '../InteractiveContent';
import { CompletionCelebration } from './CompletionCelebration';
import { ContentPlaceholder } from './ContentPlaceholder';
import { InstrumentRendererContainer } from './InstrumentRendererContainer';
import { SeriesInterstitial } from './SeriesInterstitial';
import { SeriesProgressBar } from './SeriesProgressBar';
import { SubmissionSavedLine } from './SubmissionSavedNotice';
import { useAcceptedSave } from './useAcceptedSave';
import { validateSubmission } from './validateSubmission';

import type { LocalizedText } from '../../types';
import type { FormContentSubmitResult } from '../FormContent';
import type { InteractiveContentSubmitResult } from '../InteractiveContent';
import type { NavigationBlockerComponent } from '../NavigationBlockerDialog';
import type { InstrumentSubmitHandler } from './types';

export type SeriesInstrumentRendererProps = {
  /** Content rendered directly above the "Begin" button on the overview screen. */
  beforeBegin?: ReactNode;
  className?: string;
  /**
   * The celebration drawn over the completion message. Defaults to
   * `DEFAULT_SERIES_COMPLETION_ANIMATION`, which is new behaviour rather than inherited: the screen
   * drew no celebration before it, so a host that configures nothing now celebrates. `none` draws
   * nothing at all.
   */
  completionAnimation?: SeriesCompletionAnimation;
  /** When true, the "Begin" button on the overview screen is disabled. */
  disableBegin?: boolean;
  initialSeriesIndex?: number;
  /**
   * The language to run the instrument in, leaving the interface language alone. Defaults to the interface language.
   * Naming one also skips an interactive instrument's own language selection screen, since the choice is made.
   */
  language?: Language;
  NavigationBlocker?: NavigationBlockerComponent;
  onSubmit: InstrumentSubmitHandler<'SERIES'>;
  /**
   * Whether the host's `onSubmit` persists each submission, and so whether the subject may be told
   * their results were saved. A preview leaves it off, since nothing it submits is kept.
   */
  savesSubmissions?: boolean;
  /** A localizable label for each constituent form's submit button. */
  submitButtonLabel?: LocalizedText;
  target: SeriesInstrumentBundleContainer;
};

export const SeriesInstrumentRenderer = ({
  beforeBegin,
  className,
  completionAnimation,
  disableBegin,
  initialSeriesIndex,
  language,
  NavigationBlocker,
  onSubmit,
  savesSubmissions,
  submitButtonLabel,
  target
}: SeriesInstrumentRendererProps) => {
  const [index, setIndex] = useState<0 | 1 | 2>(0);
  // The check mark on the completion screen, which the ripple celebration spreads its rings from.
  const checkMarkRef = useRef<SVGSVGElement>(null);
  const [currentItemIndex, setCurrentItemIndex] = useState(() => {
    if (!initialSeriesIndex) {
      return 0;
    } else if (initialSeriesIndex >= target.items.length) {
      throw new Error(
        `Initial series index '${initialSeriesIndex}' must be less than length of items '${target.items.length}'`
      );
    }
    return initialSeriesIndex;
  });
  const { t } = useTranslation();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  // Keyed by position, not by instrument: a series may administer the same instrument twice.
  const { acceptSave, getAcceptedSave } = useAcceptedSave(currentItemIndex);

  const scalarBundle = target.items[currentItemIndex]?.bundle;
  const scalarId = target.items[currentItemIndex]?.id;

  const { changeContentLanguage, contentLanguage, holdContentLanguage, releaseContentLanguage } =
    useInstrumentLanguage(language);
  const rootState = useInterpretedInstrument<UnilingualSeriesInstrument>(target.bundle, undefined, contentLanguage);
  const scalarState = useInterpretedInstrument<AnyUnilingualScalarInstrument>(
    scalarBundle ?? null,
    undefined,
    contentLanguage
  );

  const [isInstrumentInProgress, setIsInstrumentInProgress] = useState(false);
  const [completion, setCompletion] = useState<null | { itemName?: string; terminated: boolean }>(null);

  const params = rootState.status === 'DONE' ? getSeriesInstrumentParams(rootState.instrument.content) : {};
  const skipProgress = params.skipProgress ?? false;

  const createSubmitHandler = (instrument: AnyUnilingualScalarInstrument) => {
    return async ({ data }: FormContentSubmitResult | InteractiveContentSubmitResult) => {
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
      const isLastItem = currentItemIndex === target.items.length - 1;
      // The item name is the predicate context `terminate` receives.
      const itemName = instrument.internal?.name ?? '';
      let shouldTerminate: boolean;
      try {
        shouldTerminate = params.terminate?.(data, { itemIndex: currentItemIndex, itemName }) ?? false;
      } catch (error) {
        // Refused rather than read as "continue": a consent form whose predicate throws would otherwise
        // go on to administer the items that declining consent is meant to skip.
        addNotification({
          message: t({
            en: 'An error occurred while determining whether to continue after this instrument, so your answers were not saved. Contact the platform administrator.',
            es: 'Se produjo un error al determinar si se debe continuar después de este instrumento, por lo que sus respuestas no se guardaron. Comuníquese con el administrador de la plataforma.',
            fr: "Une erreur s'est produite au moment de déterminer s'il faut continuer après cet instrument, donc vos réponses n'ont pas été enregistrées. Contactez l'administrateur de la plateforme."
          }),
          type: 'error'
        });
        throw error;
      }

      await acceptSave(
        onSubmit({
          complete: isLastItem || shouldTerminate,
          data: serializedData,
          instrumentId: scalarId!,
          itemIndex: currentItemIndex,
          kind: 'SERIES',
          seriesInstrumentId: target.id,
          skipProgress
        })
      );

      if (isLastItem || shouldTerminate) {
        setCompletion({ itemName, terminated: shouldTerminate });
      }
      releaseContentLanguage();
      if (shouldTerminate) {
        setIndex(2);
        return;
      }
      setCurrentItemIndex(currentItemIndex + 1);
      if (isLastItem) {
        // Decided here rather than left to an effect: an effect runs after the commit, so the
        // interstitial would first paint an invitation to begin an item that does not exist.
        setIndex(2);
        return;
      }
      if (!skipProgress) {
        setIsInstrumentInProgress(false);
      }
    };
  };

  const completionMessage =
    params.completionMessage?.({ itemName: completion?.itemName, terminated: completion?.terminated ?? false }) ?? null;

  return (
    <InstrumentRendererContainer className={className} index={index} NavigationBlocker={NavigationBlocker}>
      {match(rootState)
        .with({ status: 'LOADING' }, () => <Spinner />)
        .with({ status: 'ERROR' }, () => (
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
        ))
        .with({ status: 'DONE' }, ({ instrument }) => {
          const content = match({ index, instrument, isInstrumentInProgress })
            .with({ index: 0 }, () => (
              <InstrumentOverview
                beforeBegin={beforeBegin}
                disableBegin={disableBegin}
                instrument={instrument}
                onNext={() => {
                  setIndex(1);
                  if (skipProgress) {
                    setIsInstrumentInProgress(true);
                  }
                }}
              />
            ))
            .with({ index: 1, isInstrumentInProgress: false }, () => (
              <SeriesInterstitial
                completedItem={currentItemIndex > (initialSeriesIndex ?? 0)}
                savesSubmissions={savesSubmissions ?? false}
                onBegin={() => setIsInstrumentInProgress(true)}
              />
            ))
            .with({ index: 1, isInstrumentInProgress: true }, () => {
              return match(scalarState)
                .with({ status: 'ERROR' }, () => (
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
                ))
                .with({ status: 'LOADING' }, () => <Spinner />)
                .with({ status: 'DONE' }, () => {
                  return match(scalarState)
                    .with({ instrument: { kind: 'FORM' } }, ({ instrument }) => (
                      // Keyed by position, not by instrument: a series may administer the same
                      // instrument twice, and its two items then carry byte-identical bundles. With
                      // `skipProgress` there is no interstitial to unmount the form, so without this
                      // React reconciles the next item onto the previous one and the answers of one
                      // administration are presented to the subject as their own in the next.
                      <FormContent
                        instrument={instrument}
                        key={currentItemIndex}
                        submitButtonLabel={submitButtonLabel}
                        onSubmit={createSubmitHandler(instrument)}
                      />
                    ))
                    .with({ instrument: { kind: 'INTERACTIVE' } }, ({ instrument }) => (
                      <InteractiveContent
                        bundle={scalarBundle!}
                        instrument={instrument}
                        key={currentItemIndex}
                        language={contentLanguage}
                        skipLanguageSelect={language !== undefined}
                        onChangeLanguage={changeContentLanguage}
                        onLockLanguage={holdContentLanguage}
                        onSubmit={createSubmitHandler(instrument)}
                      />
                    ))
                    .otherwise(() => null);
                })
                .exhaustive();
            })
            .with({ index: 2 }, () => (
              <div className="relative flex grow flex-col items-center justify-center py-32">
                {/*
                 * A series the terminate predicate ended is not an accomplishment: the subject
                 * declined consent, or screened out, and the message under the celebration says the
                 * instrument was not administered. Nothing is drawn over that.
                 */}
                {!completion?.terminated && (
                  <CompletionCelebration
                    animation={completionAnimation ?? DEFAULT_SERIES_COMPLETION_ANIMATION}
                    checkMark={checkMarkRef}
                  />
                )}
                <div className="mx-auto flex max-w-prose flex-col items-center space-y-1 text-center">
                  <CircleCheckIcon
                    className="fill-green-600 stroke-white [&>circle]:stroke-transparent"
                    ref={checkMarkRef}
                    style={{ height: '36px', width: '36px' }}
                  />
                  <Heading variant="h3">
                    {t({
                      en: 'Thank You',
                      es: 'Gracias',
                      fr: 'Merci'
                    })}
                  </Heading>
                  {savesSubmissions && <SubmissionSavedLine />}
                  <p className="text-muted-foreground text-sm">
                    {/*
                     * `completionMessage?.en` is deliberate on the Spanish line, not a typo.
                     * `CompletionMessage` is keyed by runtime-core's `Language`, which is `'en' | 'fr'`
                     * — instruments are authored in those two only, while Spanish is an interface
                     * language. So a Spanish reader gets the author's English message when there is
                     * one, and the Spanish default when there is not.
                     */}
                    {t({
                      en: completionMessage?.en ?? 'You have successfully completed all steps of this instrument.',
                      es: completionMessage?.en ?? 'Ha completado con éxito todos los pasos de este instrumento.',
                      fr: completionMessage?.fr ?? 'Vous avez terminé avec succès toutes les étapes de cet instrument.'
                    })}
                  </p>
                </div>
              </div>
            ))
            .exhaustive();
          // Rendered outside `content` so it stays mounted between items and animates each advance.
          return (
            <>
              {index === 1 && (
                <SeriesProgressBar
                  completed={Math.min(currentItemIndex, target.items.length)}
                  total={target.items.length}
                />
              )}
              {content}
            </>
          );
        })
        .exhaustive()}
    </InstrumentRendererContainer>
  );
};
