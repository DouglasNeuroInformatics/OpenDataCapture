import React from 'react';

import { Checkbox, Select } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Language } from '@opendatacapture/schemas/core';
import { $DisplayTimeZone } from '@opendatacapture/schemas/setup';

import { SelectSeriesCompletionAnimation } from '@/components/SelectSeriesCompletionAnimation';
import { SelectTableColorMode } from '@/components/SelectTableColorMode';
import { SeriesCompletionAnimationPreview } from '@/components/SeriesCompletionAnimationPreview';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { LANGUAGE_LABELS, LANGUAGES } from '@/utils/language';
import { sortByLabel } from '@/utils/sort-by-label';

import { SettingsCard } from './SettingsCard';

import type { AutosaveSetupState } from './types';

type InterfaceTabProps = {
  autosave: AutosaveSetupState;
};

export const InterfaceTab = ({ autosave }: InterfaceTabProps) => {
  const { t } = useTranslation();
  const { data: setupState } = useSetupStateQuery();

  const { activeLanguages } = setupState;
  const timeZoneLabel = t({ en: 'Time Zone', es: 'Zona horaria', fr: 'Fuseau horaire' });

  // Rebuilt by filtering LANGUAGES rather than appending, so the stored order is always the
  // canonical one — the first entry is what a user stranded by a deactivation falls back to,
  // and it must not depend on the order an admin happened to click.
  const toggleLanguage = (language: Language) => {
    const updated = LANGUAGES.filter((code) => {
      return code === language ? !activeLanguages.includes(code) : activeLanguages.includes(code);
    });
    const [first, ...rest] = updated;
    if (!first) {
      return;
    }
    autosave({ activeLanguages: [first, ...rest] });
  };

  return (
    <SettingsCard
      sections={[
        {
          content: (
            <React.Fragment>
              <p className="text-muted-foreground text-sm">
                {t({
                  en: 'Applies to the interface and data exports. Local time uses each user’s browser time zone.',
                  es: 'Se aplica a la interfaz y a las exportaciones de datos. La hora local usa la zona horaria del navegador de cada usuario.',
                  fr: 'Ce réglage s’applique à l’interface et aux exportations de données. L’heure locale utilise le fuseau horaire du navigateur de chaque utilisateur.'
                })}
              </p>
              <Select
                value={setupState.displayTimeZone}
                onValueChange={(value) => autosave({ displayTimeZone: $DisplayTimeZone.parse(value) })}
              >
                <Select.Trigger aria-label={timeZoneLabel} className="w-full max-w-80" data-testid="display-time-zone">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="UTC">{t({ en: 'UTC', es: 'UTC', fr: 'UTC' })}</Select.Item>
                  <Select.Item value="local">
                    {t({ en: 'Local Time', es: 'Hora local', fr: 'Heure locale' })}
                  </Select.Item>
                </Select.Content>
              </Select>
            </React.Fragment>
          ),
          label: timeZoneLabel
        },
        {
          content: (
            <SelectTableColorMode
              className="w-full max-w-80"
              value={setupState.tableColorMode}
              onSelect={(tableColorMode) => autosave({ tableColorMode })}
            />
          ),
          label: t({
            en: 'Colored Text in Tables',
            es: 'Texto de color en las tablas',
            fr: 'Texte coloré dans les tableaux'
          })
        },
        {
          content: (
            <React.Fragment>
              <p className="text-muted-foreground text-sm">
                {t({
                  en: 'The languages in which users of this instance can read the interface.',
                  es: 'Los idiomas en los que los usuarios de esta instancia pueden leer la interfaz.',
                  fr: "Les langues dans lesquelles les utilisateurs de cette instance peuvent lire l'interface."
                })}
              </p>
              <div className="flex flex-col gap-3" data-testid="active-languages">
                {sortByLabel(LANGUAGES.map((language) => ({ label: t(LANGUAGE_LABELS[language]), language }))).map(
                  ({ label, language }) => {
                    const isActive = activeLanguages.includes(language);
                    return (
                      <div className="flex items-center gap-2.5" key={language}>
                        <Checkbox
                          checked={isActive}
                          data-testid={`active-language-${language}`}
                          disabled={isActive && activeLanguages.length === 1}
                          id={`active-language-${language}`}
                          onCheckedChange={() => toggleLanguage(language)}
                        />
                        <label className="text-sm font-medium" htmlFor={`active-language-${language}`}>
                          {label}
                        </label>
                      </div>
                    );
                  }
                )}
              </div>
            </React.Fragment>
          ),
          label: t({ en: 'Languages', es: 'Idiomas', fr: 'Langues' })
        },
        {
          content: (
            <div className="flex w-full items-center gap-3">
              <SelectSeriesCompletionAnimation
                className="w-full max-w-80"
                data-testid="series-completion-animation-select"
                value={setupState.seriesCompletionAnimation}
                onSelect={(seriesCompletionAnimation) => autosave({ seriesCompletionAnimation })}
              />
              <SeriesCompletionAnimationPreview animation={setupState.seriesCompletionAnimation} />
            </div>
          ),
          help: t({
            en: 'What is drawn over the thank-you message when a series instrument is completed here, in person. It applies across the instance, and any group may choose its own on its management page. Set it to “None” for studies where a celebration could distress the person in front of it. A remote assignment celebrates nothing either way. A screen whose system asks for reduced motion is shown nothing, whatever is chosen here.',
            es: 'Lo que se muestra sobre el mensaje de agradecimiento cuando una serie de instrumentos se completa aquí, en persona. Se aplica a toda la instancia, y cada grupo puede elegir la suya en su página de gestión. Seleccione «Ninguna» en los estudios en los que una celebración podría incomodar a la persona que la ve. Una tarea remota no celebra nada en ningún caso. Una pantalla cuyo sistema solicita movimiento reducido no muestra nada, sea cual sea la opción elegida aquí.',
            fr: 'Ce qui est affiché par-dessus le message de remerciement lorsqu’un instrument en série est complété ici, en personne. Ce choix s’applique à toute l’instance, et chaque groupe peut choisir le sien sur sa page de gestion. Choisissez « Aucune » pour les études où une célébration pourrait troubler la personne devant l’écran. Une tâche à distance ne célèbre rien dans tous les cas. Un écran dont le système demande un mouvement réduit n’affiche rien, quel que soit le choix fait ici.'
          }),
          label: t({
            en: 'Series Completion Animation',
            es: 'Animación al completar una serie',
            fr: 'Animation à la fin d’une série'
          })
        }
      ]}
    />
  );
};
