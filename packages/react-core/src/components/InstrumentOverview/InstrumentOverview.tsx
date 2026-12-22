import type { ReactNode } from 'react';

import { Button, Heading } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { AnyUnilingualInstrument } from '@opendatacapture/runtime-core';

import { InstrumentInstructions } from '../InstrumentInstructions';

export type InstrumentOverviewProps = {
  /** Content rendered directly above the "Begin" button (e.g., a verification gate). */
  beforeBegin?: ReactNode;
  /** When true, the "Begin" button is disabled. */
  disableBegin?: boolean;
  instrument: AnyUnilingualInstrument;
  onNext: () => void;
};

export const InstrumentOverview = ({ beforeBegin, disableBegin, instrument, onNext }: InstrumentOverviewProps) => {
  const { t } = useTranslation();

  const estimatedDuration = instrument.clientDetails?.estimatedDuration ?? instrument.details.estimatedDuration;
  const instructions = instrument.clientDetails?.instructions ?? instrument.details.instructions;

  return (
    <div className="space-y-6">
      <Heading variant="h4">{instrument.clientDetails?.title ?? instrument.details.title}</Heading>
      <div className="mb-8 space-y-6">
        <div>
          {estimatedDuration && (
            <>
              <Heading variant="h5">
                {t({
                  en: 'Estimated Duration',
                  es: 'Duración estimada',
                  fr: 'Durée estimée'
                })}
              </Heading>
              <p className="text-muted-foreground text-sm">
                {t(
                  {
                    en: estimatedDuration === 1 ? '{} minute' : '{} minutes',
                    es: estimatedDuration === 1 ? '{} minuto' : '{} minutos',
                    fr: estimatedDuration === 1 ? '{} minute' : '{} minutes'
                  },
                  { args: [estimatedDuration] }
                )}
              </p>
            </>
          )}
        </div>
        {instructions && instructions.length > 0 && (
          <div>
            <Heading variant="h5">
              {t({
                en: 'Instructions',
                es: 'Instrucciones',
                fr: 'Instructions'
              })}
            </Heading>
            <InstrumentInstructions instructions={instructions} />
          </div>
        )}
      </div>
      {beforeBegin}
      <Button
        className="w-full"
        disabled={disableBegin}
        label={t({
          en: 'Begin',
          es: 'Comenzar',
          fr: 'Commencer'
        })}
        onClick={() => {
          onNext();
        }}
      />
    </div>
  );
};
