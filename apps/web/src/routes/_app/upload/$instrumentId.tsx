import React, { useState } from 'react';

import { serializeError } from '@douglasneuroinformatics/libjs';
import { Button, Dialog, FileDropzone, Heading, Select, Spinner } from '@douglasneuroinformatics/libui/components';
import { useDownload, useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Language } from '@douglasneuroinformatics/libui/i18n';
import type { AnyUnilingualFormInstrument } from '@opendatacapture/runtime-core';
import type { UploadDuplicates, UploadInstrumentRecordsData } from '@opendatacapture/schemas/instrument-records';
import { createFileRoute, useLocation } from '@tanstack/react-router';
import { BadgeHelpIcon, DownloadIcon } from 'lucide-react';

import { PageHeader } from '@/components/PageHeader';
import { useFindUploadDuplicatesMutation } from '@/hooks/useFindUploadDuplicatesMutation';
import { useInstrument } from '@/hooks/useInstrument';
import { useUploadInstrumentRecordsMutation } from '@/hooks/useUploadInstrumentRecordsMutation';
import { useUsersQuery } from '@/hooks/useUsersQuery';
import { useAppStore } from '@/store';
import { requireRecordAccess } from '@/utils/group-access';
import { getValueForLanguage } from '@/utils/language';
import {
  createUploadTemplateCSV,
  findRepeatedRowIndexes,
  processInstrumentCSV,
  reformatInstrumentData,
  UploadError
} from '@/utils/upload';

const MAX_LISTED_ROW_NUMBERS = 10;

type DuplicateRows = UploadDuplicates & {
  repeatedRowIndexes: number[];
  upload: UploadInstrumentRecordsData;
};

type PageError = {
  description?: UploadError['description'];
  title: { [L in Language]: string };
};

/** One-based, as the CSV processor numbers data rows in its own errors */
function formatRowNumbers(indexes: number[]) {
  const listed = indexes
    .slice(0, MAX_LISTED_ROW_NUMBERS)
    .map((index) => index + 1)
    .join(', ');
  return indexes.length > MAX_LISTED_ROW_NUMBERS ? `${listed}, …` : listed;
}

type DuplicateRowsDialogProps = {
  duplicateRows: DuplicateRows;
  onCancel: () => void;
  onUpload: (upload: UploadInstrumentRecordsData) => void;
};

const DuplicateRowsDialog = ({ duplicateRows, onCancel, onUpload }: DuplicateRowsDialogProps) => {
  const { t } = useTranslation();
  const { existingRowIndexes, repeatedRowIndexes, upload } = duplicateRows;
  const duplicateRowIndexes = new Set([...(existingRowIndexes ?? []), ...repeatedRowIndexes]);
  const newRecords = upload.records.filter((_, index) => !duplicateRowIndexes.has(index));

  return (
    // With no trigger, the only change the dialog reports is a dismissal: Escape or a click outside.
    <Dialog open onOpenChange={onCancel}>
      <Dialog.Content data-testid="duplicate-rows-dialog">
        <Dialog.Header>
          <Dialog.Title>
            {t({ en: 'Possible Duplicate Rows', es: 'Posibles filas duplicadas', fr: 'Lignes possiblement en double' })}
          </Dialog.Title>
          <Dialog.Description>
            {t({
              en: 'Uploading every row could store the same measurement more than once.',
              es: 'Si carga todas las filas, la misma medición podría guardarse más de una vez.',
              fr: 'Téléverser toutes les lignes pourrait enregistrer la même mesure plus d’une fois.'
            })}
          </Dialog.Description>
        </Dialog.Header>
        {existingRowIndexes === null && (
          <p className="text-sm" data-testid="not-compared-notice">
            {t({
              en: 'These rows were not compared with the records already in this group, because your account cannot read them.',
              es: 'Estas filas no se compararon con los registros que ya existen en este grupo, porque su cuenta no puede leerlos.',
              fr: 'Ces lignes n’ont pas été comparées aux entrées déjà présentes dans ce groupe, car votre compte ne peut pas les lire.'
            })}
          </p>
        )}
        {existingRowIndexes && existingRowIndexes.length > 0 && (
          <p className="text-sm" data-testid="existing-rows">
            {t({
              en: `Rows that match a record already in this group (${existingRowIndexes.length}): ${formatRowNumbers(existingRowIndexes)}`,
              es: `Filas que coinciden con un registro que ya existe en este grupo (${existingRowIndexes.length}): ${formatRowNumbers(existingRowIndexes)}`,
              fr: `Lignes identiques à une entrée déjà présente dans ce groupe (${existingRowIndexes.length}) : ${formatRowNumbers(existingRowIndexes)}`
            })}
          </p>
        )}
        {repeatedRowIndexes.length > 0 && (
          <p className="text-sm" data-testid="repeated-rows">
            {t({
              en: `Rows that repeat an earlier row of this file (${repeatedRowIndexes.length}): ${formatRowNumbers(repeatedRowIndexes)}`,
              es: `Filas que repiten una fila anterior de este archivo (${repeatedRowIndexes.length}): ${formatRowNumbers(repeatedRowIndexes)}`,
              fr: `Lignes qui répètent une ligne précédente de ce fichier (${repeatedRowIndexes.length}) : ${formatRowNumbers(repeatedRowIndexes)}`
            })}
          </p>
        )}
        <Dialog.Footer>
          {duplicateRowIndexes.size > 0 && (
            <Button
              disabled={newRecords.length === 0}
              type="button"
              onClick={() => onUpload({ ...upload, records: newRecords })}
            >
              {t({
                en: 'Upload Only New Rows',
                es: 'Cargar solo las filas nuevas',
                fr: 'Téléverser seulement les nouvelles lignes'
              })}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => onUpload(upload)}>
            {t({ en: 'Upload All Rows', es: 'Cargar todas las filas', fr: 'Téléverser toutes les lignes' })}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('core.cancel')}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};

const RouteComponent = () => {
  const [file, setFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [duplicateRows, setDuplicateRows] = useState<DuplicateRows | null>(null);
  const [errors, setErrors] = useState<{ [id: string]: PageError }>({});
  const download = useDownload();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const currentGroup = useAppStore((store) => store.currentGroup);
  const currentUser = useAppStore((store) => store.currentUser);
  const findUploadDuplicatesMutation = useFindUploadDuplicatesMutation();
  const uploadInstrumentRecordsMutation = useUploadInstrumentRecordsMutation();
  // With no read rule on records at all the route refuses the comparison, so only repeats within the
  // file are found. A rule confined to other groups passes this check; the API answers that one with
  // `existingRowIndexes: null`.
  const canReadSomeRecords = currentUser?.ability.can('read', 'InstrumentRecord') ?? false;
  const [selectedGroupId, setSelectedGroupId] = useState<string | undefined>(currentGroup?.id);
  const [selectedUsername, setSelectedUsername] = useState<null | string | undefined>(undefined);

  const groupUsers = useUsersQuery({
    params: {
      groupId: selectedGroupId
    }
  });

  const params = Route.useParams();
  const { uploadErrorId } = useLocation().state;
  const error = uploadErrorId === undefined ? undefined : errors[uploadErrorId];
  const navigate = Route.useNavigate();

  const instrument = useInstrument(params.instrumentId) as (AnyUnilingualFormInstrument & { id: string }) | null;
  const { resolvedLanguage, t } = useTranslation();

  // The history entry lets Back leave the error. It only holds an id, because the error can quote an
  // answer from the file, and the browser keeps its history on the workstation. The id is random, so an
  // entry left from before a reload matches no later error. `crypto.randomUUID` is missing over plain HTTP.
  const showError = (cause: unknown, title: PageError['title']) => {
    console.error(cause);
    const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
    const description = cause instanceof UploadError ? cause.description : undefined;
    setErrors((errors) => ({ ...errors, [id]: { description, title } }));
    void navigate({ state: { uploadErrorId: id }, to: '.' });
  };

  const handleTemplateDownload = () => {
    try {
      const { content, filename } = createUploadTemplateCSV(instrument!);
      void download(filename, content);
    } catch (error) {
      showError(error, {
        en: 'Sample Template Download Failed',
        es: `Error al descargar la plantilla de ejemplo`,
        fr: 'Échec du téléchargement du modèle'
      });
    }
  };

  const whileLoading = async (task: () => Promise<void>) => {
    try {
      setIsLoading(true);
      await task();
    } catch (error) {
      showError(error, { en: 'Request Failed', es: 'Solicitud fallida', fr: 'Échec de la requête' });
    } finally {
      setIsLoading(false);
    }
  };

  const uploadRecords = async (upload: UploadInstrumentRecordsData) => {
    if (upload.records.length > 1000) {
      addNotification({
        message: t({
          en: 'Uploading a large number of entries…',
          es: 'Cargando un gran número de entradas…',
          fr: "Téléversement d'un grand nombre d'entrées en cours…"
        }),
        type: 'info'
      });
    }
    await uploadInstrumentRecordsMutation.mutateAsync(upload);
    setFile(null);
  };

  const handleInstrumentCSV = () => {
    return whileLoading(async () => {
      const processedDataResult = await processInstrumentCSV(file!, instrument!);
      const upload = reformatInstrumentData({
        currentGroup,
        currentUsername: selectedUsername === 'N/A' ? undefined : (selectedUsername ?? currentUser?.username),
        data: processedDataResult,
        instrument: instrument!
      });
      const repeatedRowIndexes = findRepeatedRowIndexes(upload.records);
      const { existingRowIndexes } = canReadSomeRecords
        ? await findUploadDuplicatesMutation.mutateAsync({
            groupId: upload.groupId,
            instrumentId: upload.instrumentId,
            records: upload.records
          })
        : { existingRowIndexes: [] };
      if (existingRowIndexes === null || existingRowIndexes.length > 0 || repeatedRowIndexes.length > 0) {
        setDuplicateRows({ existingRowIndexes, repeatedRowIndexes, upload });
        return;
      }
      await uploadRecords(upload);
    });
  };

  if (!instrument) {
    return null;
  }

  const pageHeader = (
    <PageHeader>
      <Heading className="text-center" variant="h2">
        {t({
          en: `Upload Data for ${instrument.details.title}`,
          es: `Cargar datos de ${instrument.details.title}`,
          fr: `Téléverser les données pour l'instrument : ${instrument.details.title}`
        })}
      </Heading>
    </PageHeader>
  );

  if (error) {
    return (
      <React.Fragment>
        {pageHeader}
        {/* Centred in the room the layout leaves it, beside the page header and above the footer. */}
        <div className="flex grow flex-col items-center justify-center gap-1 p-3 text-center">
          <h3 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t(error.title)}</h3>
          {error.description && (
            <p className="text-muted-foreground mt-2 max-w-prose text-sm sm:text-base">
              {getValueForLanguage(error.description, resolvedLanguage)}
            </p>
          )}
          <div className="mt-6 flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void download('error.json', JSON.stringify(serializeError(error), null, 2));
              }}
            >
              {t({
                en: 'Error Report',
                es: 'Informe de error',
                fr: "Rapport d'erreur"
              })}
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                void navigate({ to: '.' });
              }}
            >
              {t({
                en: 'Try Again',
                es: 'Vuelva a intentarlo',
                fr: 'Réessayer'
              })}
            </Button>
          </div>
        </div>
      </React.Fragment>
    );
  }

  return (
    <React.Fragment>
      {pageHeader}
      {!isLoading ? (
        <div className="mx-auto flex w-full max-w-3xl grow flex-col justify-center gap-2">
          <div className="space-y-4">
            <FileDropzone
              acceptedFileTypes={{ 'text/csv': ['.csv'] }}
              className="flex h-80 w-full flex-col"
              file={file}
              setFile={setFile}
            />
            {!canReadSomeRecords && (
              <p className="text-muted-foreground text-xs" data-testid="duplicate-check-notice">
                {t({
                  en: 'Rows are checked for repeats within the file only. Your account cannot read records, so rows are not compared with records already uploaded.',
                  es: 'Solo se comprueba si hay filas repetidas dentro del archivo. Su cuenta no puede leer registros, por lo que las filas no se comparan con los registros ya cargados.',
                  fr: 'Seules les lignes répétées dans le fichier sont détectées. Votre compte ne peut pas lire les entrées, donc les lignes ne sont pas comparées aux entrées déjà téléversées.'
                })}
              </p>
            )}
          </div>
          <div className="bg-muted/30 border-muted rounded-lg border p-4 transition-colors">
            <div className="flex flex-col gap-4 sm:flex-row">
              {(currentUser?.groups.length ?? 0) > 0 && (
                <div className="flex w-full shrink-0 flex-col gap-1 sm:w-48">
                  <p className="text-muted-foreground text-xs">
                    {t({
                      en: 'Filter users by group.',
                      es: 'Filtrar los usuarios por grupo.',
                      fr: 'Filtrer les utilisateurs par groupe.'
                    })}
                  </p>
                  <Select
                    value={selectedGroupId}
                    onValueChange={(id) => {
                      setSelectedGroupId(id);
                      setSelectedUsername(undefined);
                    }}
                  >
                    <Select.Trigger>
                      <Select.Value
                        placeholder={t({ en: 'Select group', es: 'Seleccione un grupo', fr: 'Sélectionner un groupe' })}
                      />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Group>
                        {currentUser?.groups.map((group) => (
                          <Select.Item key={group.id} value={group.id}>
                            {group.name}
                          </Select.Item>
                        ))}
                      </Select.Group>
                    </Select.Content>
                  </Select>
                </div>
              )}
              <div className="flex flex-1 flex-col gap-1">
                <p className="text-muted-foreground text-xs">
                  {t({
                    en: 'Select the username to associate with these records for audit and traceability.',
                    es: 'Seleccione el nombre de usuario que se asociará a estos registros para fines de auditoría y trazabilidad.',
                    fr: "Sélectionnez le nom d'utilisateur à associer à ces entrées pour l'audit et la traçabilité."
                  })}
                </p>
                <Select value={selectedUsername ?? currentUser?.username} onValueChange={setSelectedUsername}>
                  <Select.Trigger>
                    <Select.Value placeholder={currentUser?.username} />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Group>
                      {groupUsers.data.map((user) => (
                        <Select.Item key={user.username} value={user.username}>
                          {user.username}
                        </Select.Item>
                      ))}
                      <Select.Item value="N/A">{t({ en: 'N/A', es: 'N/D', fr: 'S.O.' })}</Select.Item>
                    </Select.Group>
                  </Select.Content>
                </Select>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button disabled={!(file && instrument)} variant="primary" onClick={() => void handleInstrumentCSV()}>
              {t('core.submit')}
            </Button>

            <div className="flex gap-2">
              <Button className="gap-2" size="sm" variant="outline" onClick={handleTemplateDownload}>
                <DownloadIcon size={16} />
                {t({ en: 'Template', es: 'Plantilla', fr: 'Modèle' })}
              </Button>
              <Button
                className="gap-2"
                size="sm"
                variant="outline"
                onClick={() => window.open('https://opendatacapture.org/en/docs/guides/how-to-upload-data/')}
              >
                <BadgeHelpIcon size={16} />
                {t({ en: 'Help', es: 'Ayuda', fr: 'Aide' })}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-3xl grow flex-col justify-center">
          <Spinner className="mx-auto size-24" />
          <Heading className="mt-4 text-center" variant="h3">
            {t({
              en: 'Uploading Data…',
              es: 'Cargando datos…',
              fr: 'Téléversement des données en cours…'
            })}
          </Heading>
        </div>
      )}
      {duplicateRows && (
        <DuplicateRowsDialog
          duplicateRows={duplicateRows}
          onCancel={() => setDuplicateRows(null)}
          onUpload={(upload) => {
            setDuplicateRows(null);
            void whileLoading(() => uploadRecords(upload));
          }}
        />
      )}
    </React.Fragment>
  );
};

export const Route = createFileRoute('/_app/upload/$instrumentId')({
  beforeLoad: () => {
    requireRecordAccess(useAppStore.getState());
  },
  component: RouteComponent
});
