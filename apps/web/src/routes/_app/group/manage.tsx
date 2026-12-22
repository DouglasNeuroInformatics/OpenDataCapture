import React, { useEffect, useMemo, useState } from 'react';

import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  Form,
  Heading,
  Input,
  SearchBar,
  Separator,
  TextArea
} from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { InstrumentKind, ScalarInstrumentInternal } from '@opendatacapture/runtime-core';
import { $RegexString, toInstrumentAuthoringLanguage } from '@opendatacapture/schemas/core';
import type { SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import type { $CreateSeriesInstrumentData } from '@opendatacapture/schemas/instrument';
import { $SubjectIdentificationMethod } from '@opendatacapture/schemas/subject';
import { createFileRoute } from '@tanstack/react-router';
import { EyeIcon, TrashIcon } from 'lucide-react';
import { z } from 'zod/v4';

import { EmptyState } from '@/components/EmptyState';
import { HelpBubble } from '@/components/HelpBubble';
import { InstrumentPreviewDialog } from '@/components/InstrumentPreviewDialog';
import type { InstrumentPreviewItem, InstrumentSource } from '@/components/InstrumentPreviewDialog';
import { PageHeader } from '@/components/PageHeader';
import { SelectSeriesCompletionAnimation } from '@/components/SelectSeriesCompletionAnimation';
import { SeriesCompletionAnimationPreview } from '@/components/SeriesCompletionAnimationPreview';
import { WithFallback } from '@/components/WithFallback';
import { useCreateSeriesInstrumentMutation } from '@/hooks/useCreateSeriesInstrumentMutation';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { useDeleteSeriesInstrumentMutation } from '@/hooks/useDeleteSeriesInstrumentMutation';
import { useGroupQuery } from '@/hooks/useGroupQuery';
import { useInstrumentInfoQuery } from '@/hooks/useInstrumentInfoQuery';
import { useSaveGroupRevision } from '@/hooks/useSaveGroupRevision';
import type { RevisionPinnedUpdate, SaveGroupRevisionResult } from '@/hooks/useSaveGroupRevision';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useSubjectIdentificationMethodOptions } from '@/hooks/useSubjectIdentificationMethodOptions';
import {
  subjectIdentificationSettingsQueryOptions,
  useSubjectIdentificationSettingsQuery
} from '@/hooks/useSubjectIdentificationSettingsQuery';
import { useAppStore } from '@/store';
import { requireGroupAccess } from '@/utils/group-access';
import { changedGroupSettings } from '@/utils/group-settings';
import type { GroupSettingsUpdate } from '@/utils/group-settings';
import { buildSeriesAvailability } from '@/utils/series-availability';

/**
 * The row's trailing columns, as one set of measurements: an ISO date is a fixed width, the trash is
 * hung in padding of its own width plus the column gap, and the create-series button spans the date
 * and the eye. Written once because the four places that use them only line up while they agree.
 */
const DATE_COLUMN_WIDTH = '6.25rem';
const COLUMN_GAP = '0.75rem';
const ACTION_WIDTH = '1.5rem';
const ACTION_GUTTER = `calc(${ACTION_WIDTH} + ${COLUMN_GAP})`;

type InstrumentItem = InstrumentPreviewItem & {
  // Whether this group owns the instrument and may therefore delete it. Only a series created by this
  // group qualifies: scalar instruments are never deletable, and a series with no owning group is
  // shared across the whole instance.
  isDeletable: boolean;
};

type SeriesInstrumentItem = InstrumentItem & { seriesItems: { id: string }[] };

// Keyed by kind, so that a kind added to the enum fails to compile rather than being listed nowhere.
type CategorizedInstruments = {
  [K in InstrumentKind]: K extends 'SERIES' ? SeriesInstrumentItem[] : InstrumentItem[];
};

const expandSelectedSeriesIds = ({
  selectedIds,
  series
}: {
  selectedIds: Set<string>;
  series: SeriesInstrumentItem[];
}) => {
  const expandedIds = new Set(selectedIds);
  for (const item of series) {
    if (!selectedIds.has(item.id)) {
      continue;
    }
    for (const seriesItem of item.seriesItems) {
      expandedIds.add(seriesItem.id);
    }
  }
  return expandedIds;
};

/** The select's value for a group requiring no session instrument; instrument ids are hashes, so none is this. */
const NO_SESSION_INSTRUMENT = 'NONE';

const storedSessionInstrumentId = (selected: string | undefined) => {
  return selected === NO_SESSION_INSTRUMENT ? null : selected;
};

// The select holds a string, since which methods it offers is known only at runtime.
const storedIdentificationMethod = (selected: string | undefined) => {
  return $SubjectIdentificationMethod.optional().parse(selected);
};

type SettingsValues = {
  defaultIdentificationMethod?: string;
  idValidationRegex?: null | string;
  idValidationRegexErrorMessageEn?: null | string;
  idValidationRegexErrorMessageFr?: null | string;
  minimumAge?: null | number;
  minimumAgeApplied?: boolean | null;
  sessionInstrumentId?: string;
  subjectIdDisplayLength?: null | number;
};

type ManageGroupFormProps = {
  data: {
    // Every visible instrument the group can administer, as the API last reported it, and the
    // `updatedAt` of that same revision: the save replaces the whole list, so the server refuses one
    // composed against a revision it has moved on from.
    accessibleIds: string[];
    // The titles of every visible instrument, used to enforce unique new series instrument names.
    existingTitles: string[];
    expectedUpdatedAt: Date;
    groupId: string;
    // Accessible instrument ids that are not in the visible list; preserved as-is on save.
    hiddenAccessibleIds: string[];
    /** What the instance draws, which is what this group follows until it chooses for itself. */
    instanceAnimation: SeriesCompletionAnimation;
    instruments: CategorizedInstruments;
    /** The group's own choice of completion animation, or null while it follows the instance. */
    seriesCompletionAnimation: null | SeriesCompletionAnimation;
    settingsInitialValues: SettingsValues;
  };
  identificationMethodOptions: { [method: string]: string };
  // Reports what became of the save, so an edit that is now the group's own state stops being pending.
  onSubmit: (data: RevisionPinnedUpdate) => Promise<SaveGroupRevisionResult>;
  readOnly: boolean;
};

const InstrumentSection = ({
  items,
  onDelete,
  onPreview,
  onToggle,
  readOnly,
  search,
  selectedIds,
  title
}: {
  items: InstrumentItem[];
  // When provided, a delete affordance is shown for items where it returns true.
  onDelete?: (item: InstrumentItem) => void;
  onPreview: (item: InstrumentItem) => void;
  onToggle: (id: string) => void;
  readOnly: boolean;
  search: string;
  selectedIds: Set<string>;
  title: string;
}) => {
  const { t } = useTranslation();
  const { formatISODate } = useDateFormatters();
  const filtered = useMemo(() => {
    if (!search) {
      return items;
    }
    const lower = search.toLowerCase();
    return items.filter((item) => item.title.toLowerCase().includes(lower));
  }, [items, search]);

  return (
    <div className="mb-6">
      {title && <h3 className="mb-2 text-sm font-semibold">{title}</h3>}
      {filtered.length === 0 ? (
        <p className="text-muted-foreground text-sm italic">
          {t({
            en: 'No instruments available.',
            es: 'No hay instrumentos disponibles.',
            fr: 'Aucun instrument disponible.'
          })}
        </p>
      ) : (
        // The tracks live on the section, not the row: a row that is its own grid sizes its columns
        // from its own content and lines up with nothing. On a phone the two tags move under the
        // title, which would otherwise be left a few letters wide.
        <div className="grid grid-cols-[auto_1fr_auto] gap-y-1 sm:grid-cols-[auto_1fr_auto_auto_auto]">
          {filtered.map((item) => (
            <div
              // The hover background is set explicitly, so pin the text against it rather than leaving it
              // to whatever `--foreground` the surface resolves to.
              // The trash is hung in the right padding, so the eye stops short of the section edge and
              // the trash lands on it.
              className="hover:text-foreground relative col-span-3 grid grid-cols-subgrid items-center gap-x-3 rounded-md py-1.5 pl-2 hover:bg-slate-50 sm:col-span-5 dark:hover:bg-slate-800"
              key={item.id}
              style={{ paddingRight: ACTION_GUTTER }}
            >
              <Checkbox
                checked={selectedIds.has(item.id)}
                data-testid={`instrument-checkbox-${item.title}`}
                disabled={readOnly}
                id={`instrument-${item.id}`}
                onCheckedChange={() => onToggle(item.id)}
              />
              <label
                className="cursor-pointer truncate text-sm peer-disabled:cursor-default"
                htmlFor={`instrument-${item.id}`}
                title={item.title}
              >
                {item.title}
              </label>
              {/* A line of its own under the title on a phone; from `sm` up, `contents` hands the two
                  tags back to the section's grid as columns of their own. */}
              <div className="col-start-2 row-start-2 flex gap-3 sm:contents">
                {/* Repo names vary in length, so only their right edge can form a column. */}
                <div className="flex justify-start sm:justify-end">
                  <Badge variant={item.source.kind === 'repo' ? 'secondary' : 'outline'}>
                    {item.source.kind === 'repo'
                      ? item.source.name
                      : t({ en: 'No Repository', es: 'Sin repositorio', fr: 'Aucun dépôt' })}
                  </Badge>
                </div>
                {/* Fixed rather than content width, so a section whose rows have no date still reserves
                    the column and its repo tags stay on the same line as every other section's. */}
                <div className="flex justify-start sm:justify-end" style={{ width: DATE_COLUMN_WIDTH }}>
                  {item.createdAt && (
                    <Badge
                      className="whitespace-nowrap"
                      data-testid={`instrument-created-at-${item.title}`}
                      variant="outline"
                    >
                      {formatISODate(item.createdAt)}
                    </Badge>
                  )}
                </div>
              </div>
              {/* Lucide's eye leaves its iris `circle` unfilled; `fill-current` fills it with whatever
                  colour the hover rule above has already set. */}
              <button
                aria-label={t({
                  en: 'Preview Instrument',
                  es: 'Vista previa del instrumento',
                  fr: "Aperçu de l'instrument"
                })}
                className="text-muted-foreground hover:text-foreground p-1 transition-colors hover:[&_circle]:fill-current"
                data-testid={`instrument-preview-${item.title}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPreview(item);
                }}
              >
                <EyeIcon className="h-4 w-4" />
              </button>
              {/* Not a sixth column: one would collapse on rows without a delete and take the eye's
                  position with it. */}
              {onDelete && !readOnly && item.isDeletable && (
                <button
                  aria-label={t({
                    en: 'Delete Instrument',
                    es: 'Eliminar instrumento',
                    fr: "Supprimer l'instrument"
                  })}
                  className="text-muted-foreground hover:text-destructive absolute top-1/2 right-0 -translate-y-1/2 p-1 transition-colors"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item);
                  }}
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const CreateSeriesInstrumentDialog = ({
  existingTitles,
  forms,
  groupId,
  onClose,
  onCreated
}: {
  existingTitles: string[];
  forms: InstrumentItem[];
  groupId: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) => {
  const { resolvedLanguage, t } = useTranslation();
  const createMutation = useCreateSeriesInstrumentMutation();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [search, setSearch] = useState('');
  // Ordered list of selected instrument ids — order determines the sequence of the series.
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  // Set when the server reports another series already uses the same forms; holds that series' name so
  // we can ask the user whether they really want to create a duplicate.
  const [duplicateOf, setDuplicateOf] = useState<null | string>(null);

  // Only scalar instruments (which carry a name + edition) can be assembled into a series.
  const selectableForms = useMemo(() => forms.filter((form) => form.internal !== null), [forms]);

  const filteredForms = useMemo(() => {
    if (!search) {
      return selectableForms;
    }
    const lower = search.toLowerCase();
    return selectableForms.filter((form) => form.title.toLowerCase().includes(lower));
  }, [selectableForms, search]);

  const normalizedTitle = title.trim().toLowerCase();
  const titleTaken = useMemo(
    () => existingTitles.some((existing) => existing.trim().toLowerCase() === normalizedTitle),
    [existingTitles, normalizedTitle]
  );

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
  };

  const canCreate = title.trim().length > 0 && !titleTaken && selectedIds.length >= 2 && !createMutation.isPending;

  const buildItems = () => {
    return selectedIds
      .map((id) => selectableForms.find((form) => form.id === id)?.internal)
      .filter((internal): internal is ScalarInstrumentInternal => internal !== null && internal !== undefined);
  };

  // The series is authored in the creator's current language, so the details/instructions are stored as
  // plain (unilingual) strings tagged with that language — the same shape any instrument would use.
  const buildPayload = (items: ScalarInstrumentInternal[]): $CreateSeriesInstrumentData => ({
    clientDetails: instructions.trim() ? { instructions: [instructions.trim()] } : undefined,
    // An instrument's details require a description, and the server falls back to the title when none
    // is given — so omitting the key leaves the series describing itself by name.
    details: { ...(description.trim() ? { description: description.trim() } : {}), title: title.trim() },
    groupId,
    items,
    language: toInstrumentAuthoringLanguage(resolvedLanguage)
  });

  const handleCreate = async () => {
    const items = buildItems();
    if (items.length < 2) {
      return;
    }
    // Failures are surfaced by the mutation's onError notification; catch here so the rejection does
    // not escape the void call site, and leave the dialog open for retry.
    try {
      const result = await createMutation.mutateAsync(buildPayload(items));
      if (result.outcome === 'duplicate') {
        // The existing title comes back in its stored form (a plain string, or multilingual object).
        setDuplicateOf(
          typeof result.existingTitle === 'string'
            ? result.existingTitle
            : result.existingTitle[toInstrumentAuthoringLanguage(resolvedLanguage)]
        );
        return;
      }
      onCreated(result.instrumentId);
      onClose();
    } catch {
      // no-op: notification already shown by the mutation's onError
    }
  };

  const handleConfirmDuplicate = async () => {
    const items = buildItems();
    if (items.length < 2) {
      return;
    }
    try {
      const result = await createMutation.mutateAsync({ ...buildPayload(items), confirmDuplicate: true });
      if (result.outcome === 'created') {
        onCreated(result.instrumentId);
      }
      onClose();
    } catch {
      // no-op: notification already shown by the mutation's onError; dialog stays open for retry
    }
  };

  return (
    <React.Fragment>
      <Dialog open onOpenChange={onClose}>
        <Dialog.Content className="sm:max-w-150">
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: 'Create Series Instrument',
                es: 'Crear serie de instrumentos',
                fr: 'Créer un instrument en série'
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: 'Give the series a unique name, then select at least two instruments to include in order.',
                es: 'Asigne un nombre único a la serie y seleccione al menos dos instrumentos para incluirlos en orden.',
                fr: 'Donnez un nom unique à la série, puis sélectionnez au moins deux instruments à inclure dans l’ordre.'
              })}
            </Dialog.Description>
          </Dialog.Header>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium" htmlFor="series-name">
                {t({ en: 'Name', es: 'Nombre', fr: 'Nom' })}
              </label>
              <Input
                id="series-name"
                placeholder={t({
                  en: 'e.g. Baseline Battery',
                  es: 'p. ej. Batería inicial',
                  fr: 'p. ex. Batterie de base'
                })}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
              {titleTaken && (
                <p className="text-destructive text-xs">
                  {t({
                    en: 'An instrument with this name already exists.',
                    es: 'Ya existe un instrumento con este nombre.',
                    fr: 'Un instrument portant ce nom existe déjà.'
                  })}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium" htmlFor="series-description">
                {t({ en: 'Description', es: 'Descripción', fr: 'Description' })}
              </label>
              <TextArea
                id="series-description"
                placeholder={t({
                  en: 'Optional summary of the series, shown wherever it is listed.',
                  es: 'Resumen opcional de la serie, mostrado en todos los lugares donde aparece.',
                  fr: 'Résumé facultatif de la série, affiché partout où elle est listée.'
                })}
                rows={2}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium" htmlFor="series-instructions">
                {t({ en: 'Instructions', es: 'Instrucciones', fr: 'Instructions' })}
              </label>
              <TextArea
                id="series-instructions"
                placeholder={t({
                  en: 'Optional instructions shown before the series begins.',
                  es: 'Instrucciones opcionales que se muestran antes de que comience la serie.',
                  fr: 'Instructions facultatives affichées avant le début de la série.'
                })}
                rows={3}
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">
                {t({ en: 'Available Instruments', es: 'Instrumentos disponibles', fr: 'Instruments disponibles' })}
                {selectedIds.length > 0 && ` (${selectedIds.length})`}
              </span>
              <SearchBar
                placeholder={t({
                  en: 'Search instruments...',
                  es: 'Buscar instrumentos...',
                  fr: 'Rechercher des instruments...'
                })}
                value={search}
                onValueChange={setSearch}
              />
              <div className="text-muted-foreground flex items-center justify-between px-2 text-xs font-medium uppercase">
                <span>{t({ en: 'Instrument', es: 'Instrumento', fr: 'Instrument' })}</span>
                <span>{t({ en: 'Series Order', es: 'Orden de la serie', fr: 'Ordre de la série' })}</span>
              </div>
              <div className="max-h-[40vh] space-y-1 overflow-auto">
                {filteredForms.length === 0 ? (
                  <p className="text-muted-foreground text-sm italic">
                    {t({
                      en: 'No instruments available.',
                      es: 'No hay instrumentos disponibles.',
                      fr: 'Aucun instrument disponible.'
                    })}
                  </p>
                ) : (
                  filteredForms.map((form) => {
                    const order = selectedIds.indexOf(form.id);
                    return (
                      <label
                        className="hover:text-foreground grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-3 rounded-md px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                        key={form.id}
                      >
                        <Checkbox checked={order !== -1} onCheckedChange={() => toggle(form.id)} />
                        <span className="truncate text-sm" title={form.title}>
                          {form.title}
                        </span>
                        {order !== -1 && <Badge variant="secondary">{order + 1}</Badge>}
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>
          <Dialog.Footer>
            <Button type="button" variant="outline" onClick={onClose}>
              {t({ en: 'Cancel', es: 'Cancelar', fr: 'Annuler' })}
            </Button>
            <Button disabled={!canCreate} type="button" onClick={() => void handleCreate()}>
              {t({ en: 'Create', es: 'Crear', fr: 'Créer' })}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>
      {duplicateOf !== null && (
        <Dialog open onOpenChange={() => setDuplicateOf(null)}>
          <Dialog.Content className="sm:max-w-112.5">
            <Dialog.Header>
              <Dialog.Title>
                {t({ en: 'Series Already Exists', es: 'La serie ya existe', fr: 'La série existe déjà' })}
              </Dialog.Title>
              <Dialog.Description>
                {t({
                  en: `A series named "${duplicateOf}" already contains the same forms — you can use it instead. Do you still want to create "${title.trim()}"?`,
                  es: `Una serie llamada "${duplicateOf}" ya contiene los mismos formularios: puede usarla en su lugar. ¿Aun así desea crear "${title.trim()}"?`,
                  fr: `Une série nommée « ${duplicateOf} » contient déjà les mêmes formulaires — vous pouvez l’utiliser à la place. Voulez-vous quand même créer « ${title.trim()} » ?`
                })}
              </Dialog.Description>
            </Dialog.Header>
            <Dialog.Footer>
              <Button type="button" variant="outline" onClick={() => setDuplicateOf(null)}>
                {t({ en: 'No', es: 'No', fr: 'Non' })}
              </Button>
              <Button disabled={createMutation.isPending} type="button" onClick={() => void handleConfirmDuplicate()}>
                {t({ en: 'Yes, Create Anyway', es: 'Sí, crearla de todos modos', fr: 'Oui, créer quand même' })}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog>
      )}
    </React.Fragment>
  );
};

const DeleteInstrumentDialog = ({
  item,
  onClose,
  onDeleted
}: {
  item: InstrumentItem;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) => {
  const { t } = useTranslation();
  const deleteMutation = useDeleteSeriesInstrumentMutation();

  // Close on either outcome: a series that is already in use is refused by the API, and leaving the
  // confirmation open after the user has been notified only invites them to press the button again.
  const handleDelete = () => {
    deleteMutation.mutate({ id: item.id }, { onSettled: onClose, onSuccess: () => onDeleted(item.id) });
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <Dialog.Content className="sm:max-w-112.5">
        <Dialog.Header>
          <Dialog.Title>
            {t({
              en: 'Delete Series Instrument',
              es: 'Eliminar serie de instrumentos',
              fr: 'Supprimer l’instrument en série'
            })}
          </Dialog.Title>
          <Dialog.Description>
            {t({
              en: `Are you sure you want to delete "${item.title}"? This cannot be undone.`,
              es: `¿Seguro que desea eliminar "${item.title}"? Esta acción no se puede deshacer.`,
              fr: `Êtes-vous sûr de vouloir supprimer « ${item.title} » ? Cette action est irréversible.`
            })}
          </Dialog.Description>
        </Dialog.Header>
        <Dialog.Footer>
          <Button type="button" variant="outline" onClick={onClose}>
            {t({ en: 'No', es: 'No', fr: 'Non' })}
          </Button>
          <Button disabled={deleteMutation.isPending} type="button" variant="danger" onClick={handleDelete}>
            {t({ en: 'Yes, Delete', es: 'Sí, eliminar', fr: 'Oui, supprimer' })}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};

const ManageGroupForm = ({ data, identificationMethodOptions, onSubmit, readOnly }: ManageGroupFormProps) => {
  const {
    accessibleIds,
    existingTitles,
    expectedUpdatedAt,
    groupId,
    hiddenAccessibleIds,
    instanceAnimation,
    instruments,
    seriesCompletionAnimation,
    settingsInitialValues
  } = data;
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [previewId, setPreviewId] = useState<null | string>(null);
  const [showCreateSeries, setShowCreateSeries] = useState(false);
  const [deletingItem, setDeletingItem] = useState<InstrumentItem | null>(null);
  // What the user has changed and not yet saved, as a difference against the `accessibleIds` the API
  // reports rather than a copy of them. The list a save replaces is therefore always composed from the
  // revision it names: a grant another manager made in the meantime survives unless this user took
  // that same instrument away, and a save after a series was created or deleted here — each of which
  // moves the group's own revision — is not a conflict with the user's own action. The two sets are
  // disjoint, and empty again once a save has made them the group's own state.
  const [pending, setPending] = useState<{ granted: Set<string>; revoked: Set<string> }>(() => ({
    granted: new Set(),
    revoked: new Set()
  }));
  // The settings the fields below were seeded with. The libui `Form` seeds its values once, so this is
  // what a submitted value has to be compared against to say whether the user changed it.
  const [seededSettings, setSeededSettings] = useState<GroupSettingsUpdate>(() => ({
    defaultIdentificationMethod: storedIdentificationMethod(settingsInitialValues.defaultIdentificationMethod),
    idValidationRegex: settingsInitialValues.idValidationRegex,
    idValidationRegexErrorMessage: {
      en: settingsInitialValues.idValidationRegexErrorMessageEn,
      fr: settingsInitialValues.idValidationRegexErrorMessageFr
    },
    minimumAge: settingsInitialValues.minimumAge,
    seriesCompletionAnimation,
    sessionInstrumentId: storedSessionInstrumentId(settingsInitialValues.sessionInstrumentId),
    subjectIdDisplayLength: settingsInitialValues.subjectIdDisplayLength
  }));

  const selectedIds = useMemo(() => {
    const ids = new Set(accessibleIds);
    for (const id of pending.granted) {
      ids.add(id);
    }
    for (const id of pending.revoked) {
      ids.delete(id);
    }
    return ids;
  }, [accessibleIds, pending]);

  const handleSelect = (id: string) => {
    setPending(({ granted, revoked }) => ({
      granted: new Set(granted).add(id),
      revoked: new Set([...revoked].filter((value) => value !== id))
    }));
  };

  const handleDeselect = (id: string) => {
    setPending(({ granted, revoked }) => ({
      granted: new Set([...granted].filter((value) => value !== id)),
      revoked: new Set(revoked).add(id)
    }));
  };

  const handleToggle = (id: string) => (selectedIds.has(id) ? handleDeselect(id) : handleSelect(id));

  const handlePreview = (item: InstrumentItem) => setPreviewId(item.id);

  const handleSubmit = async (update: RevisionPinnedUpdate, submittedSettings: GroupSettingsUpdate) => {
    const result = await onSubmit(update);
    if (result.outcome === 'saved') {
      // The response is now the group's state, so what was pending is in `accessibleIds` and the
      // fields on screen are what the group holds. Keeping either as pending would re-apply this edit
      // over every later revision, undoing whatever changed it since.
      setPending({ granted: new Set(), revoked: new Set() });
      setSeededSettings(submittedSettings);
    }
  };

  // Held as a draft and written with the rest of the page's settings when the manager saves them;
  // null is the group following the administrator's choice again.
  const [animationDraft, setAnimationDraft] = useState<null | SeriesCompletionAnimation>(seriesCompletionAnimation);

  // The group's UI preferences, rendered as the form's own footer — between its fields and its Save
  // button — so that one Save writes the group's settings and this preference together.
  const uiPreferences = (
    // The padding at the foot is what keeps the form's Save button off the animation row above it.
    <section className="mt-2 flex flex-col gap-4 pb-12">
      <Separator />
      <Heading variant="h4">
        {t({
          en: 'UI Preferences',
          es: 'Preferencias de la interfaz',
          fr: 'Préférences de l’interface'
        })}
      </Heading>
      <div className="flex flex-wrap items-center gap-x-10 gap-y-3">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">
            {t({
              en: 'Series Completion Animation',
              es: 'Animación al completar una serie',
              fr: 'Animation à la fin d’une série'
            })}
          </p>
          <HelpBubble data-testid="series-completion-animation-help">
            {t({
              en: 'What is drawn over the thank-you message when one of this group’s subjects completes a series instrument in person. Whatever is chosen here overrides the instance-wide setting for this group alone. Choose “None” for studies where a celebration could distress the person in front of it. A remote assignment celebrates nothing either way. A screen whose system asks for reduced motion is shown nothing, whatever is chosen here.',
              es: 'Lo que se muestra sobre el mensaje de agradecimiento cuando un sujeto de este grupo completa una serie de instrumentos en persona. Lo que se elija aquí anula la configuración de toda la instancia únicamente para este grupo. Elija «Ninguna» en los estudios en los que una celebración podría incomodar a la persona que la ve. Una tarea remota no celebra nada en ningún caso. Una pantalla cuyo sistema solicita movimiento reducido no muestra nada, sea cual sea la opción elegida aquí.',
              fr: 'Ce qui est affiché par-dessus le message de remerciement lorsqu’un sujet de ce groupe complète un instrument en série en personne. Ce choix remplace le paramètre de l’instance pour ce groupe seulement. Choisissez « Aucune » pour les études où une célébration pourrait troubler la personne devant l’écran. Une tâche à distance ne célèbre rien dans tous les cas. Un écran dont le système demande un mouvement réduit n’affiche rien, quel que soit le choix fait ici.'
            })}
          </HelpBubble>
        </div>
        <div className="flex items-center gap-3">
          <SelectSeriesCompletionAnimation
            data-testid="group-series-completion-animation-select"
            disabled={readOnly}
            inherit={{
              label: t({
                en: 'Use admin setting',
                es: 'Usar la configuración del administrador',
                fr: 'Utiliser le paramètre de l’administrateur'
              }),
              onSelect: () => setAnimationDraft(null)
            }}
            value={animationDraft}
            onSelect={setAnimationDraft}
          />
          {/* What this group's subjects would be shown by the choice on screen: the group's own, or
              the administrator's where it has made none. */}
          <SeriesCompletionAnimationPreview animation={animationDraft ?? instanceAnimation} />
        </div>
      </div>
    </section>
  );

  let description = t('group.manage.accessibleInstrumentsDesc');
  if (readOnly) {
    description += ` ${t('group.manage.accessibleInstrumentDemoNote')}`;
  }

  // The preview dialog resolves a series' item titles against the full list; a fresh array each render
  // would invalidate the memo it does that lookup in.
  const allItems = useMemo(() => Object.values(instruments).flat(), [instruments]);
  // Looked up rather than held, so its details follow a language chosen inside the preview.
  const previewItem = allItems.find((item) => item.id === previewId);

  // Only a form the group will be able to access may be required, so the options follow the selection.
  // The list holds the latest edition of each form, so a shared title is two forms, told apart by name.
  const selectedForms = instruments.FORM.filter((item) => selectedIds.has(item.id));
  const sessionInstrumentOptions = Object.fromEntries(
    selectedForms.map((item) => {
      const isTitleShared = selectedForms.some((other) => other !== item && other.title === item.title);
      const label = isTitleShared && item.internal ? `${item.title} (${item.internal.name})` : item.title;
      return [item.id, label];
    })
  );

  return (
    <div className="mx-auto max-w-4xl">
      {previewItem && (
        <InstrumentPreviewDialog item={previewItem} items={allItems} onClose={() => setPreviewId(null)} />
      )}
      {showCreateSeries && (
        <CreateSeriesInstrumentDialog
          existingTitles={existingTitles}
          forms={[...instruments.FORM, ...instruments.INTERACTIVE]}
          groupId={groupId}
          onClose={() => setShowCreateSeries(false)}
          onCreated={handleSelect}
        />
      )}
      {deletingItem && (
        <DeleteInstrumentDialog
          item={deletingItem}
          onClose={() => setDeletingItem(null)}
          // The server has detached it from the group already; deselecting it here keeps it out of the
          // saved list until the delete's own refetch drops it from `accessibleIds`.
          onDeleted={handleDeselect}
        />
      )}
      {/* The heading, what the list is for and the search over it, together: a tutorial points at the
          three as one, since the heading alone says nothing about what ticking a row does. */}
      <div data-testid="group-accessible-instruments">
        <Heading variant="h4">{t('group.manage.accessibleInstruments')}</Heading>
        <p className="text-muted-foreground mt-1 mb-3 text-sm">{description}</p>
        <div className="mb-4">
          <SearchBar
            placeholder={t({
              en: 'Search instruments...',
              es: 'Buscar instrumentos...',
              fr: 'Rechercher des instruments...'
            })}
            value={search}
            onValueChange={setSearch}
          />
        </div>
      </div>
      <InstrumentSection
        items={instruments.FORM}
        readOnly={readOnly}
        search={search}
        selectedIds={selectedIds}
        title={t('group.manage.forms')}
        onPreview={handlePreview}
        onToggle={handleToggle}
      />
      <InstrumentSection
        items={instruments.INTERACTIVE}
        readOnly={readOnly}
        search={search}
        selectedIds={selectedIds}
        title={t('group.manage.interactive')}
        onPreview={handlePreview}
        onToggle={handleToggle}
      />
      <InstrumentSection
        items={instruments.FILE}
        readOnly={readOnly}
        search={search}
        selectedIds={selectedIds}
        title={t({ en: 'File Uploads', es: 'Carga de archivos', fr: 'Téléversement de fichiers' })}
        onPreview={handlePreview}
        onToggle={handleToggle}
      />
      {/* The same right padding the rows carry, so the button ends on the eye's line rather than the
          trash's. */}
      <div
        className="mb-2 flex items-center justify-between"
        data-testid="group-series-section"
        style={{ paddingRight: ACTION_GUTTER }}
      >
        <h3 className="text-sm font-semibold">{t('group.manage.series')}</h3>
        {!readOnly && (
          // The date column, the gap after it and the eye: the button spans exactly the two columns it
          // sits above. Written from the same values those columns use, so the three stay in step.
          <Button
            size="sm"
            style={{ width: `calc(${DATE_COLUMN_WIDTH} + ${COLUMN_GAP} + ${ACTION_WIDTH})` }}
            type="button"
            variant="primary"
            onClick={() => setShowCreateSeries(true)}
          >
            {t({ en: 'Create Series', es: 'Crear serie', fr: 'Créer une série' })}
          </Button>
        )}
      </div>
      <InstrumentSection
        items={instruments.SERIES}
        readOnly={readOnly}
        search={search}
        selectedIds={selectedIds}
        title=""
        onDelete={setDeletingItem}
        onPreview={handlePreview}
        onToggle={handleToggle}
      />
      <Form
        preventResetValuesOnReset
        content={[
          {
            fields: {
              subjectIdDisplayLength: {
                kind: 'number',
                label: t({
                  en: 'Preferred Subject ID Display Length',
                  es: 'Longitud preferida del identificador de sujeto que se muestra',
                  fr: "Longueur d'affichage préférée de l'identifiant du sujet"
                }),
                variant: 'input'
              }
            },
            title: t({
              en: 'Display Settings',
              es: 'Configuración de visualización',
              fr: "Paramètres d'affichage"
            })
          },
          {
            fields: {
              minimumAgeApplied: {
                kind: 'boolean',
                label: t({
                  en: 'Apply Minimum Age for Subjects',
                  es: 'Aplicar una edad mínima a los sujetos',
                  fr: 'Appliquer un âge minimum aux sujets'
                }),
                variant: 'radio'
              },
              // eslint-disable-next-line perfectionist/sort-objects -- fields render in key order, so the dynamic minimumAge must follow the minimumAgeApplied toggle it depends on
              minimumAge: {
                deps: ['minimumAgeApplied'],
                kind: 'dynamic',
                render: (data) => {
                  if (data.minimumAgeApplied) {
                    return {
                      kind: 'number',
                      label: t({
                        en: 'Minimum Age',
                        es: 'Edad mínima',
                        fr: 'Âge minimum'
                      }),
                      variant: 'input'
                    };
                  }
                  return null;
                }
              }
            },
            title: t({
              en: 'Age Limit Settings',
              es: 'Configuración del límite de edad',
              fr: "Paramètres de limite d'âge"
            })
          },
          {
            fields: {
              defaultIdentificationMethod: {
                kind: 'string',
                label: t('group.manage.defaultSubjectIdMethod'),
                options: identificationMethodOptions,
                variant: 'select'
              },
              idValidationRegex: {
                description: t({
                  en: 'Define a custom regular expression to validate subject IDs (see https://regexr.com for help designing your regular expression).',
                  es: 'Defina una expresión regular personalizada para validar los identificadores de sujeto (consulte https://regexr.com para obtener ayuda al diseñarla).',
                  fr: "Définir une expression régulière pour valider les identifiants des sujets (voir https://regexr.com pour obtenir de l'aide dans la conception de votre expression régulière)."
                }),
                kind: 'string',
                label: t({
                  en: 'ID Validation Pattern',
                  es: 'Patrón de validación del identificador',
                  fr: "Modèle de validation d'identifiant"
                }),
                variant: 'input'
              },
              idValidationRegexErrorMessageEn: {
                deps: ['idValidationRegex'],
                kind: 'dynamic',
                render: (data) => {
                  if (!data.idValidationRegex) {
                    return null;
                  }
                  return {
                    kind: 'string',
                    label: t({
                      en: 'Custom ID Validation Message (English)',
                      es: 'Mensaje personalizado de validación del identificador (inglés)',
                      fr: 'Message de validation spécifique (en anglais)'
                    }),
                    variant: 'input'
                  };
                }
              },
              idValidationRegexErrorMessageFr: {
                deps: ['idValidationRegex'],
                kind: 'dynamic',
                render: (data) => {
                  if (!data.idValidationRegex) {
                    return null;
                  }
                  return {
                    kind: 'string',
                    label: t({
                      en: 'Custom ID Validation Message (French)',
                      es: 'Mensaje personalizado de validación del identificador (francés)',
                      fr: 'Message de validation spécifique (en français)'
                    }),
                    variant: 'input'
                  };
                }
              }
            },
            title: t('group.manage.groupSettings')
          },
          {
            fields: {
              sessionInstrumentId: {
                description: t({
                  en: 'A form completed as part of starting every session in this group. The session is created only once the form is submitted.',
                  es: 'Un formulario que se completa al iniciar cada sesión en este grupo. La sesión se crea solo cuando se envía el formulario.',
                  fr: "Un formulaire rempli au démarrage de chaque session dans ce groupe. La session n'est créée qu'une fois le formulaire soumis."
                }),
                kind: 'string',
                label: t({ en: 'Session Instrument', es: 'Instrumento de sesión', fr: 'Instrument de session' }),
                options: {
                  [NO_SESSION_INSTRUMENT]: t({ en: 'None', es: 'Ninguno', fr: 'Aucun' }),
                  ...sessionInstrumentOptions
                },
                variant: 'select'
              }
            },
            title: t({ en: 'Starting a Session', es: 'Inicio de una sesión', fr: "Démarrage d'une session" })
          }
        ]}
        data-testid="group-settings-form"
        fieldsFooter={uiPreferences}
        initialValues={settingsInitialValues}
        readOnly={readOnly}
        validationSchema={z
          .object({
            defaultIdentificationMethod: z.enum(Object.keys(identificationMethodOptions)).optional(),
            idValidationRegex: $RegexString.optional(),
            idValidationRegexErrorMessageEn: z.string().optional(),
            idValidationRegexErrorMessageFr: z.string().optional(),
            minimumAge: z.number().int().positive().optional(),
            minimumAgeApplied: z.boolean().optional(),
            sessionInstrumentId: z.string().optional(),
            subjectIdDisplayLength: z.number().int().min(1).optional()
          })
          .check((ctx) => {
            const { sessionInstrumentId } = ctx.value;
            if (
              sessionInstrumentId &&
              sessionInstrumentId !== NO_SESSION_INSTRUMENT &&
              !(selectedIds.has(sessionInstrumentId) || hiddenAccessibleIds.includes(sessionInstrumentId))
            ) {
              ctx.issues.push({
                code: 'custom',
                input: sessionInstrumentId,
                message: t({
                  en: "The session instrument must be one of the group's instruments. Select it above, or choose another session instrument.",
                  es: 'El instrumento de sesión debe ser uno de los instrumentos del grupo. Selecciónelo arriba o elija otro instrumento de sesión.',
                  fr: "L'instrument de session doit faire partie des instruments du groupe. Sélectionnez-le ci-dessus ou choisissez un autre instrument de session."
                }),
                path: ['sessionInstrumentId']
              });
            }
            if (ctx.value.minimumAgeApplied && !ctx.value.minimumAge) {
              ctx.issues.push({
                code: 'custom',
                input: ctx.value.minimumAge,
                message: t({
                  en: 'Enter an age',
                  es: 'Introduzca una edad',
                  fr: 'Entrez un âge'
                }),
                path: ['minimumAge']
              });
            }
            return;
          })}
        onSubmit={(formData) => {
          const submittedSettings: GroupSettingsUpdate = {
            defaultIdentificationMethod: storedIdentificationMethod(formData.defaultIdentificationMethod),
            idValidationRegex: formData.idValidationRegex,
            idValidationRegexErrorMessage: {
              en: formData.idValidationRegexErrorMessageEn,
              fr: formData.idValidationRegexErrorMessageFr
            },
            minimumAge: formData.minimumAgeApplied ? formData.minimumAge : null,
            seriesCompletionAnimation: animationDraft,
            sessionInstrumentId: storedSessionInstrumentId(formData.sessionInstrumentId),
            subjectIdDisplayLength: formData.subjectIdDisplayLength
          };
          // Returned rather than voided, so the form's own submit overlay stands until the save
          // settles: a second click would otherwise send the same revision and be refused as though
          // another manager had changed the group.
          return handleSubmit(
            {
              accessibleInstrumentIds: [
                // An id the user revoked is dropped from the hidden ids alone: a series deleted here is
                // hidden rather than listed when the instrument list refetches before the group does.
                // The expansion below then decides every visible id, so an item of a selected series is
                // saved with it however that item's own row was left.
                ...hiddenAccessibleIds.filter((id) => !pending.revoked.has(id)),
                ...expandSelectedSeriesIds({
                  selectedIds,
                  series: instruments.SERIES
                })
              ],
              expectedUpdatedAt,
              // Only the settings the user changed since the fields were seeded: the form keeps its
              // values after a save and reseeds on nothing, so sending them all back would overwrite
              // a setting another manager changed since with the value this form still shows.
              settings: changedGroupSettings(submittedSettings, seededSettings)
            },
            submittedSettings
          );
        }}
      />
    </div>
  );
};

const RouteComponent = () => {
  const { resolvedLanguage, t } = useTranslation('group');
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const currentGroupId = useAppStore((store) => store.currentGroup?.id);
  const refreshGroup = useAppStore((store) => store.refreshGroup);
  const setupState = useSetupStateQuery();
  const { save: saveGroup } = useSaveGroupRevision({
    conflictMessage: t({
      en: 'Someone else changed this group while you were editing. Your changes were not saved, but they have been kept — press Save again to apply them.',
      es: 'Otra persona modificó este grupo mientras usted editaba. Sus cambios no se guardaron, pero se han conservado: vuelva a pulsar Guardar para aplicarlos.',
      fr: "Quelqu'un d'autre a modifié ce groupe pendant votre édition. Vos modifications n'ont pas été enregistrées, mais elles ont été conservées — appuyez de nouveau sur Enregistrer pour les appliquer."
    })
  });
  // The group is read from the API rather than taken from the store, whose copy is decoded from the
  // access token: it carries none of the group's instruments, and its settings are as they were when
  // the token was last renewed, which is only on activity.
  // Only a first read that fails reaches the error boundary: a background refetch that fails keeps
  // the group already on screen, since the boundary would throw away every edit the user has not saved.
  const groupQuery = useGroupQuery(currentGroupId, { throwOnError: (_, query) => query.state.data === undefined });
  const instanceAnimation = setupState.data.seriesCompletionAnimation;
  const subjectIdentificationSettingsQuery = useSubjectIdentificationSettingsQuery();
  const { options: identificationMethodOptions, preferMethod } = useSubjectIdentificationMethodOptions(
    subjectIdentificationSettingsQuery.data
  );

  const availableInstruments = instrumentInfoQuery.data;
  const currentGroup = groupQuery.data;

  // The session pages read the group's settings off the store, so what this page has just read is
  // pushed there rather than waited for on the next token renewal. A save pushes its own result.
  useEffect(() => {
    if (currentGroup) {
      refreshGroup(currentGroup);
    }
  }, [currentGroup, refreshGroup]);

  // A default the instance no longer offers would leave the select empty, so it shows the first offered.
  // The form saves only the settings a manager changed, so that stand-in never replaces the group's
  // own preference unless the manager picks another method.
  const defaultIdentificationMethod = preferMethod(currentGroup?.settings.defaultIdentificationMethod);

  const data = useMemo(() => {
    if (!availableInstruments || !currentGroup) {
      return null;
    }

    const accessibleSet = new Set(currentGroup.accessibleInstrumentIds);
    const assignedRepos = new Set(currentGroup.instrumentRepoIds);

    const instruments: CategorizedInstruments = { FILE: [], FORM: [], INTERACTIVE: [], SERIES: [] };
    const visibleIds = new Set<string>();

    for (const instrument of availableInstruments) {
      // An archived series is left out of the list but not the group's selection: `hiddenAccessibleIds`
      // carries it through a save, so unarchiving restores it here without the group opting back in.
      if (instrument.kind === 'SERIES' && instrument.archivedAt) {
        continue;
      }
      const repoId = instrument.sourceRepo?.id ?? null;
      // Show an instrument if it was uploaded manually, comes from a repo currently assigned to this
      // group, or has already been selected by the group (so selections survive repo removal).
      const isVisible = repoId === null || assignedRepos.has(repoId) || accessibleSet.has(instrument.id);
      if (!isVisible) {
        continue;
      }
      visibleIds.add(instrument.id);
      // Provenance is determined by the repo id, not the name: a legacy repo instrument may have a null
      // name but is still repo-sourced (and so must not get the "manual" delete affordance). We fall back
      // to a placeholder label only for display.
      const source: InstrumentSource = repoId
        ? {
            kind: 'repo',
            name:
              instrument.sourceRepo?.name ??
              t({ en: 'Unknown Repository', es: 'Repositorio desconocido', fr: 'Dépôt inconnu' })
          }
        : { kind: 'manual' };
      const seriesGroupId = instrument.kind === 'SERIES' ? (instrument.seriesGroupId ?? null) : null;
      const item: InstrumentItem = {
        authors: instrument.details.authors,
        availability: buildSeriesAvailability({ currentGroup, instrumentKind: instrument.kind, seriesGroupId }),
        createdAt: instrument.createdAt ?? null,
        description: instrument.details.description,
        id: instrument.id,
        internal: instrument.kind === 'SERIES' ? null : instrument.internal,
        isDeletable: instrument.kind === 'SERIES' && seriesGroupId === currentGroup.id,
        kind: instrument.kind,
        seriesItems: instrument.kind === 'SERIES' ? instrument.seriesItems : undefined,
        source,
        title: instrument.details.title
      };
      if (instrument.kind === 'SERIES') {
        instruments.SERIES.push({ ...item, seriesItems: instrument.seriesItems });
      } else {
        instruments[instrument.kind].push(item);
      }
    }

    const accessibleIds = [...accessibleSet].filter((id) => visibleIds.has(id));
    // Preserve any accessible ids we are not displaying (defensive: e.g. instruments that failed to load).
    const hiddenAccessibleIds = [...accessibleSet].filter((id) => !visibleIds.has(id));

    const settings = currentGroup.settings;
    const settingsInitialValues: SettingsValues = {
      defaultIdentificationMethod,
      idValidationRegex: settings.idValidationRegex,
      idValidationRegexErrorMessageEn: settings.idValidationRegexErrorMessage?.en,
      idValidationRegexErrorMessageFr: settings.idValidationRegexErrorMessage?.fr,
      minimumAge: settings.minimumAge,
      minimumAgeApplied: typeof settings.minimumAge === 'number',
      sessionInstrumentId: settings.sessionInstrumentId ?? NO_SESSION_INSTRUMENT,
      subjectIdDisplayLength: settings.subjectIdDisplayLength
    };

    const existingTitles = Object.values(instruments)
      .flat()
      .map((item) => item.title);

    return {
      accessibleIds,
      existingTitles,
      expectedUpdatedAt: currentGroup.updatedAt,
      groupId: currentGroup.id,
      hiddenAccessibleIds,
      instanceAnimation,
      instruments,
      seriesCompletionAnimation: settings.seriesCompletionAnimation ?? null,
      settingsInitialValues
    };
  }, [availableInstruments, currentGroup, defaultIdentificationMethod, instanceAnimation, resolvedLanguage, t]);

  return (
    <React.Fragment>
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {t('manage.pageTitle')}
        </Heading>
      </PageHeader>
      {currentGroupId ? (
        // The key remounts the form on a group switch, which discards the difference the user has
        // built up: it describes the instruments of the group they were in.
        <WithFallback
          Component={ManageGroupForm}
          key={currentGroupId}
          props={{
            data,
            identificationMethodOptions,
            // The user's edit is held as a difference, so the group the save hook reads back after a
            // conflict is enough: saving again applies that same edit over the revision that refused it
            // instead of discarding what it conflicted with.
            onSubmit: (update) => saveGroup({ data: update, groupId: currentGroupId }),
            readOnly: Boolean(setupState.data?.isDemo && import.meta.env.PROD)
          }}
        />
      ) : (
        <div className="mx-auto w-full max-w-4xl">
          <EmptyState>
            {t({
              en: 'Select a group to manage it.',
              es: 'Seleccione un grupo para gestionarlo.',
              fr: 'Sélectionnez un groupe pour le gérer.'
            })}
          </EmptyState>
        </div>
      )}
    </React.Fragment>
  );
};

export const Route = createFileRoute('/_app/group/manage')({
  beforeLoad: () => {
    requireGroupAccess(useAppStore.getState());
  },
  component: RouteComponent,
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(subjectIdentificationSettingsQueryOptions());
  }
});
