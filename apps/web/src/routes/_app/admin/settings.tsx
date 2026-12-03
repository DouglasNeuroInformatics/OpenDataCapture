import React, { useCallback, useEffect, useRef, useState } from 'react';

import { Card, Checkbox, Heading, Input, Separator } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { DEFAULT_ASSIGNMENT_DURATION_DAYS } from '@opendatacapture/schemas/assignment';
import type { Language } from '@opendatacapture/schemas/core';
import { MAX_ASSIGNMENT_DURATION_DAYS } from '@opendatacapture/schemas/setup';
import { createFileRoute } from '@tanstack/react-router';

import { HelpBubble } from '@/components/HelpBubble';
import { PageHeader } from '@/components/PageHeader';
import { SaveStatus } from '@/components/SaveStatus';
import { SelectSeriesCompletionAnimation } from '@/components/SelectSeriesCompletionAnimation';
import { SelectTableColorMode } from '@/components/SelectTableColorMode';
import { SeriesCompletionAnimationPreview } from '@/components/SeriesCompletionAnimationPreview';
import { config } from '@/config';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useUpdateSetupStateMutation } from '@/hooks/useUpdateSetupStateMutation';
import { parseDurationDays } from '@/utils/assignment-duration';
import { LANGUAGE_LABELS, LANGUAGES } from '@/utils/language';

/** libui ships no Switch, so this is hand-rolled — `label` names it for assistive technology. */
const Toggle = ({
  checked,
  label,
  onCheckedChange
}: {
  checked: boolean;
  label: string;
  onCheckedChange: (val: boolean) => void;
}) => (
  <button
    aria-checked={checked}
    aria-label={label}
    className={cn(
      'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors',
      checked ? 'bg-primary' : 'bg-slate-400 dark:bg-slate-600'
    )}
    role="switch"
    type="button"
    onClick={() => onCheckedChange(!checked)}
  >
    <span
      className={cn(
        'pointer-events-none block h-5 w-5 rounded-full bg-slate-200 shadow-lg ring-0 transition-transform',
        checked ? 'translate-x-5' : 'translate-x-0'
      )}
    />
  </button>
);

/** A setting's label sits above its control until the card is wide enough to hold them side by side. */
const SETTING_ROW_CLASSNAME = 'flex flex-col gap-2 @2xl:flex-row @2xl:items-center';

const SettingSection = ({ children, title }: { children: React.ReactNode; title: string }) => (
  <section className="flex flex-col gap-4 p-6">
    <h3 className="text-base font-semibold">{title}</h3>
    {children}
  </section>
);

const DURATION_AUTOSAVE_DELAY = 700;

const RouteComponent = () => {
  const { t } = useTranslation();
  const setupStateQuery = useSetupStateQuery();
  const updateSetupStateMutation = useUpdateSetupStateMutation({ throwOnError: false });

  // `mutate` is referentially stable across renders, so callbacks that depend on `autosave` stay stable too.
  const { mutate } = updateSetupStateMutation;
  const [saveState, setSaveState] = useState<'error' | 'idle' | 'saved' | 'saving'>('idle');
  const savedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // A failed save leaves its status showing rather than clearing on a timer: the controls all render
  // from server state, so once the pill is gone nothing else tells the admin their change never landed.
  const autosave = useCallback(
    (data: Parameters<typeof mutate>[0]) => {
      clearTimeout(savedTimerRef.current);
      setSaveState('saving');
      mutate(data, {
        onError: () => setSaveState('error'),
        onSuccess: () => {
          setSaveState('saved');
          savedTimerRef.current = setTimeout(() => setSaveState('idle'), 2000);
        }
      });
    },
    [mutate]
  );

  const uploaderLabel = t({ en: 'Enable Uploader', es: 'Activar la carga de datos', fr: 'Activer le téléversement' });
  const uploaderEnabled = setupStateQuery.data.isExperimentalFeaturesEnabled ?? false;

  const bulkLabel = t({
    en: 'Enable Remote Assignments',
    es: 'Activar las tareas remotas',
    fr: 'Activer les tâches à distance'
  });
  const bulkEnabled = setupStateQuery.data.isBulkRemoteAssignmentsEnabled ?? true;

  const activeLanguages = setupStateQuery.data.activeLanguages;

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

  // The input holds its own draft while the admin types. The saved draft is committed after a brief pause,
  // on blur, and on unmount — so navigating away (e.g. clicking a sidebar link) still persists the value.
  // It is resynced whenever the server value changes underneath (a save invalidates and refetches).
  const savedDurationDays = setupStateQuery.data.defaultAssignmentDurationDays ?? DEFAULT_ASSIGNMENT_DURATION_DAYS;
  const [durationDays, setDurationDays] = useState(String(savedDurationDays));
  const [syncedDurationDays, setSyncedDurationDays] = useState(savedDurationDays);
  if (syncedDurationDays !== savedDurationDays) {
    setSyncedDurationDays(savedDurationDays);
    setDurationDays(String(savedDurationDays));
  }

  const durationDebounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const durationDraftRef = useRef(durationDays);
  durationDraftRef.current = durationDays;
  const savedDurationRef = useRef(savedDurationDays);
  savedDurationRef.current = savedDurationDays;

  const saveDurationIfChanged = useCallback(() => {
    const parsed = parseDurationDays(durationDraftRef.current);
    if (parsed !== null && parsed !== savedDurationRef.current) {
      autosave({ defaultAssignmentDurationDays: parsed });
    }
    return parsed;
  }, [autosave]);

  const handleDurationBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    clearTimeout(durationDebounceRef.current);
    const parsed = parseDurationDays(event.target.value);
    if (parsed !== null && parsed !== savedDurationRef.current) {
      setDurationDays(String(parsed));
      autosave({ defaultAssignmentDurationDays: parsed });
    } else if (parsed === null) {
      setDurationDays(String(savedDurationRef.current));
    }
  };

  useEffect(() => {
    return () => {
      clearTimeout(durationDebounceRef.current);
      saveDurationIfChanged();
    };
  }, [saveDurationIfChanged]);

  return (
    <React.Fragment>
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t({
            en: 'Application Settings',
            es: 'Configuración de la aplicación',
            fr: "Paramètres de l'application"
          })}
        </Heading>
      </PageHeader>
      <div className="mx-auto w-full max-w-4xl">
        <Card>
          <Card.Content className="@container p-0">
            <SettingSection title={t({ en: 'Features', es: 'Funcionalidades', fr: 'Fonctionnalités' })}>
              <div className={cn(SETTING_ROW_CLASSNAME, 'items-start @2xl:justify-between @2xl:gap-4')}>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium">{uploaderLabel}</p>
                  <HelpBubble>
                    {t({
                      en: 'When enabled, an upload menu item appears in the sidebar that allows users to upload instrument records directly from data files, bypassing the normal session workflow.',
                      es: 'Cuando está activada, aparece un elemento de menú de carga en la barra lateral que permite a los usuarios cargar registros de instrumentos directamente desde archivos de datos, sin pasar por el flujo de trabajo habitual de las sesiones.',
                      fr: "Lorsqu'elle est activée, un élément de menu Téléversement apparaît dans le menu latéral et permet aux utilisateurs de téléverser des enregistrements d'instruments directement à partir de fichiers de données."
                    })}
                  </HelpBubble>
                </div>
                <Toggle
                  checked={uploaderEnabled}
                  label={uploaderLabel}
                  onCheckedChange={(checked) => autosave({ isExperimentalFeaturesEnabled: checked })}
                />
              </div>
              <div className={cn(SETTING_ROW_CLASSNAME, 'items-start @2xl:justify-between @2xl:gap-4')}>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium">{bulkLabel}</p>
                  <HelpBubble>
                    {t({
                      en: 'When enabled, the group links are collected under a Group Actions menu with an added page for assigning one or more instruments to many subjects at once. When disabled, those links stay where they are.',
                      es: 'Cuando está activada, los enlaces del grupo se reúnen bajo un menú Acciones del grupo con una página adicional para asignar uno o varios instrumentos a muchos sujetos a la vez. Cuando está desactivada, esos enlaces permanecen donde están.',
                      fr: 'Lorsqu’elle est activée, les liens de groupe sont regroupés sous un menu Actions de groupe avec une page permettant d’attribuer un ou plusieurs instruments à plusieurs sujets à la fois. Lorsqu’elle est désactivée, ces liens restent inchangés.'
                    })}
                  </HelpBubble>
                </div>
                <Toggle
                  checked={bulkEnabled}
                  label={bulkLabel}
                  onCheckedChange={(checked) => autosave({ isBulkRemoteAssignmentsEnabled: checked })}
                />
              </div>
            </SettingSection>
            {/* The only thing this section configures is the expiry of a remote assignment, which
                an instance deployed without the gateway can never create */}
            {config.setup.isGatewayEnabled && (
              <React.Fragment>
                <Separator />
                <SettingSection title={t({ en: 'Settings', es: 'Configuración', fr: 'Paramètres' })}>
                  <div className={cn(SETTING_ROW_CLASSNAME, '@2xl:gap-10')}>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">
                        {t({
                          en: 'Default Assignment Validity (Days)',
                          es: 'Validez predeterminada de las tareas (días)',
                          fr: 'Validité par défaut des tâches (jours)'
                        })}
                      </p>
                      <HelpBubble>
                        {t({
                          en: 'The number of days a new remote assignment stays valid by default. This only sets the initial expiry date when creating an assignment, which can still be changed for each one.',
                          es: 'El número de días que una nueva tarea remota permanece válida de forma predeterminada. Esto solo define la fecha de vencimiento inicial al crear una tarea, que se puede cambiar en cada caso.',
                          fr: "Le nombre de jours pendant lesquels une nouvelle tâche à distance reste valide par défaut. Ceci ne définit que la date d'expiration initiale lors de la création d'une tâche, qui peut toujours être modifiée pour chacune."
                        })}
                      </HelpBubble>
                    </div>
                    <Input
                      className="w-full max-w-80 shrink-0 @2xl:w-22.5"
                      data-testid="default-assignment-duration-input"
                      inputMode="numeric"
                      max={MAX_ASSIGNMENT_DURATION_DAYS}
                      min={1}
                      type="number"
                      value={durationDays}
                      onBlur={handleDurationBlur}
                      onChange={(event) => {
                        setDurationDays(event.target.value);
                        clearTimeout(durationDebounceRef.current);
                        durationDebounceRef.current = setTimeout(saveDurationIfChanged, DURATION_AUTOSAVE_DELAY);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.currentTarget.blur();
                        }
                      }}
                    />
                  </div>
                </SettingSection>
              </React.Fragment>
            )}
            <Separator />
            <SettingSection title={t({ en: 'Languages', es: 'Idiomas', fr: 'Langues' })}>
              <div className="flex items-center gap-2">
                <p className="text-muted-foreground text-sm">
                  {t({
                    en: 'The languages in which users of this instance can read the interface.',
                    es: 'Los idiomas en los que los usuarios de esta instancia pueden leer la interfaz.',
                    fr: "Les langues dans lesquelles les utilisateurs de cette instance peuvent lire l'interface."
                  })}
                </p>
              </div>
              <div className="flex flex-col gap-3" data-testid="active-languages">
                {[...LANGUAGES]
                  .sort((a, b) => t(LANGUAGE_LABELS[a]).localeCompare(t(LANGUAGE_LABELS[b])))
                  .map((language) => {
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
                          {t(LANGUAGE_LABELS[language])}
                        </label>
                      </div>
                    );
                  })}
              </div>
            </SettingSection>
            <Separator />
            <SettingSection
              title={t({ en: 'UI Preferences', es: 'Preferencias de la interfaz', fr: "Préférences de l'interface" })}
            >
              <div className={cn(SETTING_ROW_CLASSNAME, '@2xl:gap-10')}>
                <p className="text-sm font-medium whitespace-nowrap">
                  {t({
                    en: 'Colored Text in Tables',
                    es: 'Texto de color en las tablas',
                    fr: 'Texte coloré dans les tableaux'
                  })}
                </p>
                <SelectTableColorMode
                  className="w-full max-w-80 @2xl:w-80"
                  value={setupStateQuery.data.tableColorMode}
                  onSelect={(tableColorMode) => autosave({ tableColorMode })}
                />
              </div>
              <div className={cn(SETTING_ROW_CLASSNAME, '@2xl:gap-10')}>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium whitespace-nowrap">
                    {t({
                      en: 'Series Completion Animation',
                      es: 'Animación al completar una serie',
                      fr: 'Animation à la fin d’une série'
                    })}
                  </p>
                  <HelpBubble data-testid="series-completion-animation-help">
                    {t({
                      en: 'What is drawn over the thank-you message when a series instrument is completed here, in person. It applies across the instance, and any group may choose its own on its management page. Set it to “None” for studies where a celebration could distress the person in front of it. A remote assignment celebrates nothing either way. A screen whose system asks for reduced motion is shown nothing, whatever is chosen here.',
                      es: 'Lo que se muestra sobre el mensaje de agradecimiento cuando una serie de instrumentos se completa aquí, en persona. Se aplica a toda la instancia, y cada grupo puede elegir la suya en su página de gestión. Seleccione «Ninguna» en los estudios en los que una celebración podría incomodar a la persona que la ve. Una tarea remota no celebra nada en ningún caso. Una pantalla cuyo sistema solicita movimiento reducido no muestra nada, sea cual sea la opción elegida aquí.',
                      fr: 'Ce qui est affiché par-dessus le message de remerciement lorsqu’un instrument en série est complété ici, en personne. Ce choix s’applique à toute l’instance, et chaque groupe peut choisir le sien sur sa page de gestion. Choisissez « Aucune » pour les études où une célébration pourrait troubler la personne devant l’écran. Une tâche à distance ne célèbre rien dans tous les cas. Un écran dont le système demande un mouvement réduit n’affiche rien, quel que soit le choix fait ici.'
                    })}
                  </HelpBubble>
                </div>
                <div className="flex w-full items-center gap-3 @2xl:w-auto">
                  <SelectSeriesCompletionAnimation
                    className="w-full max-w-80 @2xl:w-60"
                    data-testid="series-completion-animation-select"
                    value={setupStateQuery.data.seriesCompletionAnimation}
                    onSelect={(seriesCompletionAnimation) => autosave({ seriesCompletionAnimation })}
                  />
                  <SeriesCompletionAnimationPreview animation={setupStateQuery.data.seriesCompletionAnimation} />
                </div>
              </div>
            </SettingSection>
          </Card.Content>
        </Card>
      </div>
      <SaveStatus state={saveState} />
    </React.Fragment>
  );
};

export const Route = createFileRoute('/_app/admin/settings')({
  component: RouteComponent
});
