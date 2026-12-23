import { replacer, toBasicISOString } from '@douglasneuroinformatics/libjs';
import { Button, Heading, Separator } from '@douglasneuroinformatics/libui/components';
import { useDownload, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { computeInstrumentMeasures } from '@opendatacapture/instrument-utils';
import { CopyButton } from '@opendatacapture/react-core';
import type { AnyUnilingualInstrument } from '@opendatacapture/runtime-core';
import { isSubjectWithPersonalInfo, removeSubjectIdScope } from '@opendatacapture/subject-utils';
import { filter } from 'lodash-es';
import { DownloadIcon, PrinterIcon } from 'lucide-react';

import { InstrumentSummaryGroup } from './InstrumentSummaryGroup';

import type { SubjectDisplayInfo } from '../../types';

export type InstrumentSummaryProps = {
  data: any;
  disableActions?: boolean;
  displayAllMeasures?: boolean;
  instrument: AnyUnilingualInstrument;
  subject?: SubjectDisplayInfo;
  timeCollected: number;
  timeZone?: string;
};

export const InstrumentSummary = ({
  data,
  disableActions,
  displayAllMeasures,
  instrument,
  subject,
  timeCollected,
  timeZone
}: InstrumentSummaryProps) => {
  const download = useDownload();
  const { resolvedLanguage, t } = useTranslation();

  if (instrument.kind === 'SERIES') {
    return null;
  }

  const computedMeasures = filter(computeInstrumentMeasures(instrument, data), (_, key) => {
    if (displayAllMeasures) {
      return true;
    }
    const measure = instrument.measures?.[key];
    if (measure?.visibility === 'hidden' || measure?.hidden === true) {
      return false;
    } else if (measure?.visibility === 'visible' || measure?.hidden === false) {
      return true;
    }
    return instrument.defaultMeasureVisibility === 'visible';
  });

  const handleDownload = () => {
    const filename = `${instrument.internal.name}_${instrument.internal.edition}_${new Date(timeCollected).toISOString()}.json`;
    void download(filename, () => JSON.stringify(data, replacer, 2));
  };

  let language: string;
  if (instrument.language === 'en') {
    language = t({
      en: 'English',
      es: 'Inglés',
      fr: 'Anglais'
    });
  } else if (instrument.language === 'fr') {
    language = t({
      en: 'French',
      es: 'Francés',
      fr: 'Français'
    });
  } else {
    language = instrument.language;
  }

  const dateTime = new Intl.DateTimeFormat(resolvedLanguage, { dateStyle: 'long', timeStyle: 'long', timeZone });
  const dateCompleted = dateTime.format(timeCollected);
  const results = computedMeasures.map(({ label, value }) => {
    if (!(value instanceof Date)) {
      return { label, value };
    }
    // Date-only answers are stored at UTC midnight and must keep their calendar day.
    const isCalendarDate = value.toISOString().endsWith('T00:00:00.000Z');
    return { label, value: isCalendarDate ? toBasicISOString(value) : dateTime.format(value) };
  });
  const copyText = results.map(({ label, value }) => `${label}: ${value?.toString() ?? 'NA'}`).join('\n');

  const title = (instrument.clientDetails?.title ?? instrument.details.title).trim();

  return (
    <div className="print:bg-primary-foreground space-y-6 print:fixed print:top-0 print:left-0 print:z-50 print:h-screen print:w-screen">
      <div className="flex">
        <div className="grow">
          <Heading variant="h4">
            {title
              ? t({
                  en: `Summary of Results for ${title}`,
                  // Leading with the title avoids `del`, which would force a gender onto every title.
                  es: `${title}: resumen de resultados`,
                  fr: `${title} : résumé des résultats`
                })
              : t({
                  en: 'Summary of Results',
                  es: 'Resumen de resultados',
                  fr: 'Résumé des résultats'
                })}
          </Heading>
          <p className="text-muted-foreground text-sm">
            {t({
              en: `Completed on ${dateCompleted}`,
              es: `Completado el ${dateCompleted}`,
              fr: `Remplie le ${dateCompleted}`
            })}
          </p>
        </div>
        {!disableActions && (
          <div className="hidden sm:flex sm:items-center sm:gap-1 print:hidden">
            <CopyButton text={copyText} variant="ghost" />
            <Button
              aria-label={t({
                en: 'Download Results',
                es: 'Descargar los resultados',
                fr: 'Télécharger les résultats'
              })}
              size="icon"
              type="button"
              variant="ghost"
              onClick={handleDownload}
            >
              <DownloadIcon />
            </Button>
            <Button
              aria-label={t({ en: 'Print', es: 'Imprimir', fr: 'Imprimer' })}
              size="icon"
              type="button"
              variant="ghost"
              onClick={print}
            >
              <PrinterIcon />
            </Button>
          </div>
        )}
      </div>
      <Separator />
      {subject && (
        <InstrumentSummaryGroup
          items={
            isSubjectWithPersonalInfo(subject)
              ? [
                  {
                    label: 'ID',
                    value: subject.id
                  },
                  {
                    label: t({
                      en: 'Full Name',
                      es: 'Nombre completo',
                      fr: 'Nom et prénom'
                    }),
                    value:
                      subject?.firstName && subject.lastName
                        ? `${subject.firstName} ${subject.lastName}`
                        : t({
                            en: 'Anonymous',
                            es: 'Anónimo',
                            fr: 'Anonyme'
                          })
                  },
                  {
                    label: t({
                      en: 'Date of Birth',
                      es: 'Fecha de nacimiento',
                      fr: 'Date de naissance'
                    }),
                    value: toBasicISOString(subject.dateOfBirth)
                  },
                  {
                    label: t({
                      en: 'Sex at Birth',
                      es: 'Sexo al nacer',
                      fr: 'Sexe à la naissance'
                    }),
                    value:
                      subject.sex === 'MALE'
                        ? t({
                            en: 'Male',
                            es: 'Masculino',
                            fr: 'Masculin'
                          })
                        : t({
                            en: 'Female',
                            es: 'Femenino',
                            fr: 'Féminin'
                          })
                  }
                ]
              : [
                  {
                    label: 'ID',
                    value: removeSubjectIdScope(subject.id)
                  }
                ]
          }
          title={t({
            en: 'Subject',
            es: 'Sujeto',
            fr: 'Sujet'
          })}
        />
      )}
      <InstrumentSummaryGroup
        items={[
          {
            label: t({
              en: 'Title',
              es: 'Título',
              fr: 'Titre'
            }),
            value: title
          },
          {
            label: t({
              en: 'Language',
              es: 'Idioma',
              fr: 'Langue'
            }),
            value: language
          },
          {
            label: t({
              en: 'Edition',
              es: 'Edición',
              fr: 'Édition'
            }),
            value: instrument.internal.edition
          }
        ]}
        title={t({
          en: 'Instrument',
          es: 'Instrumento',
          fr: 'Instrument'
        })}
      />
      {results.length > 0 && (
        <InstrumentSummaryGroup
          items={results}
          title={t({
            en: 'Results',
            es: 'Resultados',
            fr: 'Résultats'
          })}
        />
      )}
    </div>
  );
};
