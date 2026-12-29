import React, { useState } from 'react';

import { Button, Dialog } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Language } from '@opendatacapture/schemas/core';
import type { SubjectIdentificationMethod } from '@opendatacapture/schemas/subject';
import { $UpdateSubjectIdentificationSettingsData } from '@opendatacapture/schemas/subject-identification';
import type { SubjectIdentificationSettings } from '@opendatacapture/schemas/subject-identification';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { isEqual } from 'lodash-es';
import { Loader2Icon } from 'lucide-react';

import { useSavedSubjectNamesQuery } from '@/hooks/useSavedSubjectNamesQuery';
import { useSubjectIdentificationCountsQuery } from '@/hooks/useSubjectIdentificationCountsQuery';
import { useSubjectIdentificationMethodOptions } from '@/hooks/useSubjectIdentificationMethodOptions';
import { subjectIdentificationSettingsQueryOptions } from '@/hooks/useSubjectIdentificationSettingsQuery';
import { useUpdateSubjectIdentificationSettingsMutation } from '@/hooks/useUpdateSubjectIdentificationSettingsMutation';
import { sortByLabel } from '@/utils/sort-by-label';
import {
  toSubjectIdentificationDraft,
  toUpdateSubjectIdentificationSettingsData
} from '@/utils/subject-identification-draft';
import type { SubjectIdentificationDraft } from '@/utils/subject-identification-draft';

import { CustomFieldsEditor } from './CustomFieldsEditor';
import { DeleteNamesWarning } from './DeleteNamesWarning';
import { OfferedMethodsSection } from './OfferedMethodsSection';
import { SubjectNamesSection } from './SubjectNamesSection';

const fieldKeys = ({ customFields }: SubjectIdentificationDraft) => customFields?.fields.map(({ key }) => key) ?? [];

export type SubjectIdentificationSettingsFormProps = {
  activeLanguages: readonly Language[];
  settings: SubjectIdentificationSettings;
};

/**
 * The Subject Identification tab's one form. Every section edits its part of one draft, and the
 * save button sends the whole draft in one request.
 */
export const SubjectIdentificationSettingsForm = ({
  activeLanguages,
  settings
}: SubjectIdentificationSettingsFormProps) => {
  const { t } = useTranslation();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const queryClient = useQueryClient();
  const updateMutation = useUpdateSubjectIdentificationSettingsMutation();
  const [draft, setDraft] = useState<SubjectIdentificationDraft>(() => toSubjectIdentificationDraft(settings));
  const [showErrors, setShowErrors] = useState(false);
  // The checked body awaiting confirmation, so what is confirmed is exactly what is sent. It stays, and
  // the dialog with it, until its save is settled: the draft behind the dialog cannot change meanwhile, so
  // the body can be confirmed again.
  const [confirmingUpdate, setConfirmingUpdate] = useState<$UpdateSubjectIdentificationSettingsData | null>(null);

  // The body of a save that may have been carried out although it seemed to fail, such as one whose answer
  // was lost, until another succeeds. Nothing read meanwhile tells what is stored, since that save may
  // still be running. So a choice about names made in it is kept and sent, a change or not.
  const [uncertainUpdate, setUncertainUpdate] = useState<$UpdateSubjectIdentificationSettingsData | null>(null);
  const isNameChoiceUncertain = uncertainUpdate?.isNameSavingEnabled !== undefined;
  const [isReadingSettings, setIsReadingSettings] = useState(false);

  // A choice that matches the stored value, because it was undone or saved, or another administrator
  // made the same one, is no longer a change. Kept, it would undo whatever anyone stores next. While a
  // save is in flight the stored value is about to change, so what matches it may be a new choice.
  if (
    !updateMutation.isPending &&
    !isNameChoiceUncertain &&
    draft.isNameSavingEnabled === settings.isNameSavingEnabled
  ) {
    setDraft({ ...draft, isNameSavingEnabled: undefined });
  }

  const parsedUpdateData = $UpdateSubjectIdentificationSettingsData.safeParse(
    toUpdateSubjectIdentificationSettingsData(draft)
  );
  const isValid = parsedUpdateData.success;

  // A method being turned off strands the subjects it identifies until it is offered again.
  const findMethodsTurnedOff = (stored: SubjectIdentificationSettings) => {
    return stored.offeredMethods.filter((method) => !draft.offeredMethods.includes(method));
  };
  const methodsTurnedOff = findMethodsTurnedOff(settings);
  const countsQuery = useSubjectIdentificationCountsQuery({ isEnabled: methodsTurnedOff.length > 0 });
  const { options: methodLabels } = useSubjectIdentificationMethodOptions(settings);
  const isFirstDefinitionOver = (stored: SubjectIdentificationSettings) => {
    return stored.customFields === null && draft.customFields !== null;
  };
  const isFirstDefinition = isFirstDefinitionOver(settings);
  // Read off the body awaiting confirmation, so the dialog warns whenever what it sends would delete names.
  const isTurningNamesOff = confirmingUpdate?.isNameSavingEnabled === false;
  const savedNamesQuery = useSavedSubjectNamesQuery({ isEnabled: isTurningNamesOff });
  // Unknown while it is read again, since names may have been saved since the dialog was last open.
  const namedSubjectCount =
    savedNamesQuery.isSuccess && !savedNamesQuery.isFetching ? savedNamesQuery.data.subjectCount : undefined;
  const willDeleteNames = isTurningNamesOff && namedSubjectCount !== undefined && namedSubjectCount > 0;

  const save = async (updateData: $UpdateSubjectIdentificationSettingsData) => {
    const saveFailedTitle = t({ en: 'Save failed', es: 'Error al guardar', fr: "Échec de l'enregistrement" });
    // The fields stay editable while the save is in flight, so the list sent is told by its keys.
    const sentFieldKeys = fieldKeys(draft);
    try {
      const saved = await updateMutation.mutateAsync(updateData);
      // The list sent is now the stored one, so the lock it came back with is the draft's from now on:
      // a first definition saved beside a `cf_` subject comes back locked already. A list reordered or
      // resized since keeps the lock it was read under, so its next save is refused and reloads.
      setDraft((current) => {
        return isEqual(fieldKeys(current), sentFieldKeys)
          ? { ...current, expectedIsCustomFieldsLocked: saved.isCustomFieldsLocked }
          : current;
      });
      setConfirmingUpdate(null);
      setUncertainUpdate(null);
      setShowErrors(false);
      addNotification({ type: 'success' });
    } catch (error) {
      const isRefused = isAxiosError(error) && error.response !== undefined && error.response.status < 500;
      if (!isRefused) {
        setUncertainUpdate(updateData);
      }
      // The server answers 412 only when the number of saved names is no longer the one confirmed, so
      // the same changes are confirmed again, for the number there is now.
      if (isAxiosError(error) && error.response?.status === 412) {
        addNotification({
          message: t({
            en: 'The number of subjects with a saved name changed before your changes were saved, so nothing was saved or deleted. Check the new number and confirm again.',
            es: 'El número de sujetos con un nombre guardado cambió antes de que se guardaran sus cambios, por lo que no se guardó ni se eliminó nada. Compruebe el nuevo número y confirme de nuevo.',
            fr: "Le nombre de sujets ayant un nom enregistré a changé avant l'enregistrement de vos modifications : rien n'a été enregistré ni supprimé. Vérifiez le nouveau nombre et confirmez de nouveau."
          }),
          title: saveFailedTitle,
          type: 'warning'
        });
        await savedNamesQuery.refetch();
        return;
      }
      setConfirmingUpdate(null);
      // The server answers 409 only to a change the lock forbids, so a subject was identified with the
      // fields after this draft was read, and its field list can never be saved.
      if (!(isAxiosError(error) && error.response?.status === 409)) {
        addNotification({
          message: isRefused
            ? t({
                en: 'Your changes were not saved. Check your connection and try again.',
                es: 'Sus cambios no se guardaron. Compruebe su conexión e inténtelo de nuevo.',
                fr: "Vos modifications n'ont pas été enregistrées. Vérifiez votre connexion et réessayez."
              })
            : t({
                en: 'It is not known whether your changes were saved. Check your connection and save again.',
                es: 'No se sabe si se guardaron sus cambios. Compruebe su conexión y guarde de nuevo.',
                fr: 'Impossible de savoir si vos modifications ont été enregistrées. Vérifiez votre connexion et enregistrez de nouveau.'
              }),
          title: saveFailedTitle,
          type: 'error'
        });
        return;
      }
      addNotification({
        message: t({
          en: 'A subject was identified with these fields while you were editing, so the field list is now locked. The saved definition has been reloaded; make your other changes again.',
          es: 'Se identificó a un sujeto con estos campos mientras usted editaba, por lo que la lista de campos está ahora bloqueada. Se ha vuelto a cargar la definición guardada; vuelva a hacer sus demás cambios.',
          fr: 'Un sujet a été identifié avec ces champs pendant votre édition : la liste des champs est désormais verrouillée. La définition enregistrée a été rechargée ; refaites vos autres modifications.'
        }),
        title: saveFailedTitle,
        type: 'error'
      });
      setDraft(toSubjectIdentificationDraft(await queryClient.fetchQuery(subjectIdentificationSettingsQueryOptions())));
    }
  };

  /** The settings as stored now, or null once the failure to read them has been reported. */
  const readSettings = async () => {
    const settingsQueryOptions = subjectIdentificationSettingsQueryOptions();
    setIsReadingSettings(true);
    try {
      // A read already under way may have begun before the uncertain save took effect.
      await queryClient.cancelQueries({ queryKey: settingsQueryOptions.queryKey });
      // Offline, the read fails like the save did, instead of waiting for the connection.
      return await queryClient.fetchQuery({ ...settingsQueryOptions, networkMode: 'always' });
    } catch (error) {
      // The default handling of a failed request has reported it already.
      if (!isAxiosError(error)) {
        addNotification({
          message: t({
            en: 'The saved settings could not be read, so your changes were not saved.',
            es: 'No se pudo leer la configuración guardada, por lo que sus cambios no se guardaron.',
            fr: "Les paramètres enregistrés n'ont pas pu être lus : vos modifications n'ont pas été enregistrées."
          }),
          title: t({ en: 'Save failed', es: 'Error al guardar', fr: "Échec de l'enregistrement" }),
          type: 'error'
        });
      }
      return null;
    } finally {
      setIsReadingSettings(false);
    }
  };

  const handleSave = async () => {
    if (!parsedUpdateData.success) {
      setShowErrors(true);
      return;
    }
    const stored = uncertainUpdate ? await readSettings() : settings;
    if (!stored) {
      return;
    }
    if (
      isFirstDefinitionOver(stored) ||
      findMethodsTurnedOff(stored).length > 0 ||
      parsedUpdateData.data.isNameSavingEnabled === false
    ) {
      setConfirmingUpdate(parsedUpdateData.data);
    } else {
      void save(parsedUpdateData.data);
    }
  };

  const customFieldsTitle = t({
    en: 'Custom Identifying Fields',
    es: 'Campos de identificación personalizados',
    fr: "Champs d'identification personnalisés"
  });
  const offeredMethodsTitle = t({ en: 'Offered Methods', es: 'Métodos ofrecidos', fr: 'Méthodes proposées' });
  const subjectNamesTitle = t({ en: 'Subject Names', es: 'Nombres de los sujetos', fr: 'Noms des sujets' });
  const sections = sortByLabel([
    {
      content: (
        <CustomFieldsEditor
          activeLanguages={activeLanguages}
          isDefinitionStored={settings.customFields !== null}
          isLocked={settings.isCustomFieldsLocked}
          showErrors={showErrors}
          title={customFieldsTitle}
          value={draft.customFields}
          onChange={(customFields) => {
            setDraft((current) => ({
              ...current,
              customFields,
              // Custom fields can be offered only while they are defined.
              offeredMethods: customFields
                ? current.offeredMethods
                : current.offeredMethods.filter((method) => method !== 'CUSTOM_FIELDS')
            }));
          }}
        />
      ),
      key: 'custom-fields',
      label: customFieldsTitle
    },
    {
      content: (
        <OfferedMethodsSection
          customFields={draft.customFields}
          showErrors={showErrors}
          title={offeredMethodsTitle}
          value={draft.offeredMethods}
          onChange={(offeredMethods) => setDraft((current) => ({ ...current, offeredMethods }))}
        />
      ),
      key: 'offered-methods',
      label: offeredMethodsTitle
    },
    {
      content: (
        <SubjectNamesSection
          title={subjectNamesTitle}
          value={draft.isNameSavingEnabled ?? settings.isNameSavingEnabled}
          onChange={(isNameSavingEnabled) => setDraft((current) => ({ ...current, isNameSavingEnabled }))}
        />
      ),
      key: 'subject-names',
      label: subjectNamesTitle
    }
  ]);

  return (
    <div className="flex flex-col gap-6" data-testid="subject-identification-settings">
      {/* Held as it is while the settings are read, so what is then saved is what was on screen. */}
      <fieldset className="flex min-w-0 flex-col gap-6" disabled={isReadingSettings}>
        {sections.map(({ content, key }) => (
          <React.Fragment key={key}>{content}</React.Fragment>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          data-testid="subject-identification-save"
          disabled={updateMutation.isPending || isReadingSettings}
          type="button"
          variant="primary"
          onClick={() => void handleSave()}
        >
          {(updateMutation.isPending || isReadingSettings) && <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />}
          {t('core.save')}
        </Button>
        {showErrors && !isValid && (
          <p className="text-destructive text-sm font-medium" data-testid="subject-identification-invalid">
            {t({
              en: 'Complete the entries marked above, then save again.',
              es: 'Complete las entradas señaladas arriba y vuelva a guardar.',
              fr: 'Complétez les entrées signalées ci-dessus, puis enregistrez de nouveau.'
            })}
          </p>
        )}
      </div>
      {confirmingUpdate && (
        <Dialog open onOpenChange={() => !updateMutation.isPending && setConfirmingUpdate(null)}>
          <Dialog.Content className="max-w-md" data-testid="subject-identification-confirm-dialog">
            <Dialog.Header>
              <Dialog.Title>
                {t({
                  en: 'Save the subject identification settings?',
                  es: '¿Guardar la configuración de identificación de sujetos?',
                  fr: "Enregistrer les paramètres d'identification des sujets ?"
                })}
              </Dialog.Title>
              {isTurningNamesOff && (
                <DeleteNamesWarning isCountFailed={savedNamesQuery.isError} subjectCount={namedSubjectCount} />
              )}
              {methodsTurnedOff.length > 0 && (
                <div className="flex flex-col gap-2 text-sm" data-testid="subject-identification-turn-off-warning">
                  <p>
                    {t({
                      en: 'Staff will not be able to start a session for the subjects these methods identify until the method is offered again:',
                      es: 'El personal no podrá iniciar una sesión para los sujetos que identifican estos métodos hasta que el método vuelva a ofrecerse:',
                      fr: 'Le personnel ne pourra plus démarrer de session pour les sujets identifiés par ces méthodes tant que la méthode ne sera pas de nouveau proposée :'
                    })}
                  </p>
                  <ul className="list-disc pl-5">
                    {methodsTurnedOff.map((method: SubjectIdentificationMethod) => (
                      <li data-testid={`turn-off-count-${method}`} key={method}>
                        {t(
                          { en: '{}: {} subjects', es: '{}: {} sujetos', fr: '{} : {} sujets' },
                          { args: [methodLabels[method], countsQuery.data?.[method] ?? '…'] }
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {isFirstDefinition && (
                <Dialog.Description>
                  {t({
                    en: 'Once a subject has been identified with these fields, the field list cannot change: no field can be added, removed or moved, and the definition cannot be removed. Labels, help text, patterns and error messages stay editable.',
                    es: 'Una vez que se haya identificado a un sujeto con estos campos, la lista de campos no podrá cambiar: no se podrá agregar, eliminar ni mover ningún campo, ni eliminar la definición. Las etiquetas, los textos de ayuda, los patrones y los mensajes de error seguirán siendo editables.',
                    fr: "Dès qu'un sujet aura été identifié avec ces champs, la liste des champs ne pourra plus changer : aucun champ ne pourra être ajouté, supprimé ou déplacé, et la définition ne pourra plus être supprimée. Les étiquettes, les textes d'aide, les motifs et les messages d'erreur resteront modifiables."
                  })}
                </Dialog.Description>
              )}
            </Dialog.Header>
            <Dialog.Footer>
              <Button
                data-testid="subject-identification-cancel-save"
                disabled={updateMutation.isPending}
                type="button"
                variant="outline"
                onClick={() => setConfirmingUpdate(null)}
              >
                {t('core.cancel')}
              </Button>
              <Button
                data-testid="subject-identification-confirm-save"
                disabled={updateMutation.isPending || (isTurningNamesOff && namedSubjectCount === undefined)}
                type="button"
                variant={willDeleteNames ? 'danger' : 'primary'}
                onClick={() => {
                  void save(
                    isTurningNamesOff
                      ? { ...confirmingUpdate, expectedSavedNameCount: namedSubjectCount }
                      : confirmingUpdate
                  );
                }}
              >
                {updateMutation.isPending && <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />}
                {willDeleteNames
                  ? t({
                      en: 'Delete Names and Save',
                      es: 'Eliminar los nombres y guardar',
                      fr: 'Supprimer les noms et enregistrer'
                    })
                  : t('core.save')}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog>
      )}
    </div>
  );
};
