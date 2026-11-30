import React, { useState } from 'react';

import { Button, Checkbox } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { BulkAssignmentFailure, BulkAssignmentIssue } from '@opendatacapture/schemas/assignment';

import { usePluralTranslation } from '@/hooks/usePluralTranslation';
import { unavailableSubjectIds } from '@/utils/bulk-assignments';
import type { BulkParseError } from '@/utils/bulk-assignments';

import { ErrorList } from './ErrorList';
import { StepLayout } from './StepLayout';
import { TimepointTable } from './TimepointTable';

import type { DraftTimepoint, WizardStep } from './types';

type ReviewStepProps = {
  /** Renders a subject id as something the user recognises, ideally their own uploaded row. */
  describeSubject: (subjectId: string) => string;
  failure: BulkAssignmentFailure | null;
  isSubmitting: boolean;
  onBack: () => void;
  onStepChange: (step: WizardStep) => void;
  onSubmit: (options: { allowDuplicates: boolean; skipUnavailable: boolean }) => void;
  /** Applied to every assignment in the batch; blank for none. */
  redirectUrl: string;
  subjectCount: number;
  timepoints: DraftTimepoint[];
  transportError: boolean;
};

/**
 * Render a refusal as sentences a clinician can act on. The API reports ids rather than names - it
 * has never been told the names - so a count plus the ids is all there is to show, and all that
 * should be shown.
 */
const useIssueMessages = (describeSubject: (subjectId: string) => string) => {
  const { t } = useTranslation();
  const tCount = usePluralTranslation();
  return (issues: BulkAssignmentIssue[]): BulkParseError[] => {
    return issues.map((issue) => {
      switch (issue.kind) {
        case 'CONFLICT':
          return {
            items: issue.conflicts.map(({ subjectId }) => describeSubject(subjectId)),
            message: tCount(issue.conflicts.length, {
              one: {
                en: '{} subject already has an outstanding assignment for one of these instruments:',
                es: '{} sujeto ya tiene una tarea pendiente para uno de estos instrumentos:',
                fr: '{} sujet a déjà une tâche en cours pour l’un de ces instruments :'
              },
              other: {
                en: '{} subjects already have an outstanding assignment for one of these instruments:',
                es: '{} sujetos ya tienen una tarea pendiente para uno de estos instrumentos:',
                fr: '{} sujets ont déjà une tâche en cours pour l’un de ces instruments :'
              }
            })
          };
        case 'INSTRUMENT_UNAVAILABLE':
          return {
            items: issue.instrumentIds,
            message: t({
              en: `This group cannot assign ${issue.instrumentIds.length} of the selected instruments:`,
              es: `Este grupo no puede asignar ${issue.instrumentIds.length} de los instrumentos seleccionados:`,
              fr: `Ce groupe ne peut pas attribuer ${issue.instrumentIds.length} des instruments sélectionnés :`
            })
          };
        case 'SUBJECT_UNAVAILABLE':
          return {
            items: issue.subjectIds.map((subjectId) => describeSubject(subjectId)),
            message: tCount(issue.subjectIds.length, {
              one: {
                en: '{} subject is not available in this group:',
                es: '{} sujeto no está disponible en este grupo:',
                fr: '{} sujet n’est pas disponible dans ce groupe :'
              },
              other: {
                en: '{} subjects are not available in this group:',
                es: '{} sujetos no están disponibles en este grupo:',
                fr: '{} sujets ne sont pas disponibles dans ce groupe :'
              }
            })
          };
      }
    });
  };
};

export const ReviewStep = ({
  describeSubject,
  failure,
  isSubmitting,
  onBack,
  onStepChange,
  onSubmit,
  redirectUrl,
  subjectCount,
  timepoints,
  transportError
}: ReviewStepProps) => {
  const { t } = useTranslation();
  const tCount = usePluralTranslation();
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const [skipUnavailable, setSkipUnavailable] = useState(false);
  const toMessages = useIssueMessages(describeSubject);

  const hasConflict = failure?.issues.some(({ kind }) => kind === 'CONFLICT') ?? false;
  const hasUnavailableSubjects = failure?.issues.some(({ kind }) => kind === 'SUBJECT_UNAVAILABLE') ?? false;
  const unavailableCount = unavailableSubjectIds(failure).length;
  const hasBlockingIssue =
    (failure?.issues.some(({ kind }) => kind === 'INSTRUMENT_UNAVAILABLE') ?? false) ||
    (hasUnavailableSubjects && !skipUnavailable);
  const effectiveSubjectCount = skipUnavailable ? subjectCount - unavailableCount : subjectCount;
  const messages = failure ? toMessages(failure.issues) : [];
  const subjectsLabel = tCount(effectiveSubjectCount, {
    one: { en: '{} subject', es: '{} sujeto', fr: '{} sujet' },
    other: { en: '{} subjects', es: '{} sujetos', fr: '{} sujets' }
  });
  const instrumentsLabel = tCount(timepoints.length, {
    one: { en: '{} instrument', es: '{} instrumento', fr: '{} instrument' },
    other: { en: '{} instruments', es: '{} instrumentos', fr: '{} instruments' }
  });
  const assignmentsLabel = tCount(effectiveSubjectCount * timepoints.length, {
    one: { en: '{} assignment', es: '{} tarea', fr: '{} tâche' },
    other: { en: '{} assignments', es: '{} tareas', fr: '{} tâches' }
  });
  if (transportError) {
    messages.push({
      message: t({
        en: 'The request could not be completed. Nothing has been created.',
        es: 'No se pudo completar la solicitud. No se ha creado nada.',
        fr: 'La requête n’a pas pu être complétée. Rien n’a été créé.'
      })
    });
  }

  return (
    <StepLayout
      description={`${subjectsLabel} × ${instrumentsLabel} = ${assignmentsLabel}`}
      footer={
        <React.Fragment>
          <Button disabled={isSubmitting} type="button" variant="outline" onClick={onBack}>
            {t({ en: 'Back', es: 'Atrás', fr: 'Retour' })}
          </Button>
          <Button
            data-testid="bulk-submit"
            disabled={isSubmitting || hasBlockingIssue || (hasConflict && !allowDuplicates)}
            type="button"
            onClick={() => onSubmit({ allowDuplicates, skipUnavailable })}
          >
            {t({ en: 'Create Assignments', es: 'Crear las tareas', fr: 'Créer les tâches' })}
          </Button>
        </React.Fragment>
      }
      step="REVIEW"
      title={t({ en: 'Review and Create', es: 'Revisar y crear', fr: 'Réviser et créer' })}
      onStepChange={onStepChange}
    >
      <div className="flex flex-col gap-4" data-testid="bulk-review-step">
        <TimepointTable timepoints={timepoints} />

        {redirectUrl && (
          <p className="text-muted-foreground text-sm break-all" data-testid="bulk-review-redirect-url">
            {t(
              {
                en: 'Once they finish, subjects are sent to {}',
                es: 'Al terminar, los sujetos se envían a {}',
                fr: 'Une fois terminé, les sujets sont redirigés vers {}'
              },
              { args: [redirectUrl] }
            )}
          </p>
        )}

        <ErrorList errors={messages} />

        {hasConflict && (
          <label className="flex items-center gap-2 text-sm font-semibold">
            <Checkbox
              checked={allowDuplicates}
              data-testid="bulk-allow-duplicates"
              onCheckedChange={(checked) => setAllowDuplicates(checked === true)}
            />
            {t({
              en: 'Assign anyway, creating a second assignment for those subjects',
              es: 'Asignar de todos modos, creando una segunda tarea para esos sujetos',
              fr: 'Attribuer quand même, en créant une seconde tâche pour ces sujets'
            })}
          </label>
        )}
        {hasUnavailableSubjects && (
          <label className="flex items-center gap-2 text-sm font-semibold">
            <Checkbox
              checked={skipUnavailable}
              data-testid="bulk-skip-unavailable"
              onCheckedChange={(checked) => setSkipUnavailable(checked === true)}
            />
            {tCount(unavailableCount, {
              one: {
                en: 'Create assignments anyway, skipping the unavailable subject',
                es: 'Crear las tareas de todos modos, omitiendo el sujeto no disponible',
                fr: 'Créer les tâches quand même, en ignorant le sujet non disponible'
              },
              other: {
                en: 'Create assignments anyway, skipping the unavailable subjects',
                es: 'Crear las tareas de todos modos, omitiendo los sujetos no disponibles',
                fr: 'Créer les tâches quand même, en ignorant les sujets non disponibles'
              }
            })}
          </label>
        )}
      </div>
    </StepLayout>
  );
};
