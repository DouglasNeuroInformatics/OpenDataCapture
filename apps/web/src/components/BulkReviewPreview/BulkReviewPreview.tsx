import React from 'react';

import { Button, Checkbox } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';

import { ErrorList } from '@/components/BulkRemoteAssignmentWizard/ErrorList';
import { StepLayout } from '@/components/BulkRemoteAssignmentWizard/StepLayout';
import { TimepointTable } from '@/components/BulkRemoteAssignmentWizard/TimepointTable';
import { exampleExpiryDate } from '@/utils/walkthrough';

type BulkReviewPreviewProps = {
  /** The part of the screen the step showing this drawing is about, which is drawn ringed. */
  emphasis: 'checks' | 'create';
};

/**
 * A drawing of the bulk wizard's Review screen, shown in the tutorial where the page's own content
 * is. It is drawn rather than opened for real: reaching the real screen means assembling a batch of
 * a real subject and a real instrument, which a user who then dismissed the tutorial would be left
 * holding one click away from creating. Built from the wizard's own frame and tables, so it keeps
 * the shape of the screen it stands for, and every value in it is an example.
 */
export const BulkReviewPreview = ({ emphasis }: BulkReviewPreviewProps) => {
  const { t } = useTranslation();

  return (
    <div className="max-w-2xl pt-4" data-testid="bulk-review-preview">
      <StepLayout
        description={t({
          en: '2 subjects × 1 instrument = 2 assignments',
          es: '2 sujetos × 1 instrumento = 2 tareas',
          fr: '2 sujets × 1 instrument = 2 tâches'
        })}
        footer={
          <React.Fragment>
            <Button type="button" variant="outline">
              {t({ en: 'Back', es: 'Atrás', fr: 'Retour' })}
            </Button>
            <span
              className={cn('rounded-md', emphasis === 'create' && 'ring-primary ring-2 ring-offset-2')}
              data-testid="bulk-review-preview-create"
            >
              <Button type="button">
                {t({ en: 'Create Assignments', es: 'Crear las tareas', fr: 'Créer les tâches' })}
              </Button>
            </span>
          </React.Fragment>
        }
        step="REVIEW"
        title={t({ en: 'Review and Create', es: 'Revisar y crear', fr: 'Réviser et créer' })}
      >
        <TimepointTable
          timepoints={[
            {
              expiresAt: exampleExpiryDate(),
              instrumentId: 'example-instrument',
              instrumentTitle: t({
                en: 'Example Instrument',
                es: 'Instrumento de ejemplo',
                fr: "Instrument d'exemple"
              })
            }
          ]}
        />
        <div
          className={cn(
            'flex flex-col gap-4 rounded-md p-2',
            emphasis === 'checks' && 'ring-primary bg-primary/5 ring-2'
          )}
          data-testid="bulk-review-preview-checks"
        >
          <ErrorList
            errors={[
              {
                items: [t({ en: 'Example Subject', es: 'Sujeto de ejemplo', fr: "Sujet d'exemple" })],
                message: t({
                  en: '1 subject already has an outstanding assignment for one of these instruments:',
                  es: '1 sujeto ya tiene una tarea pendiente para uno de estos instrumentos:',
                  fr: '1 sujet a déjà une tâche en cours pour un de ces instruments :'
                })
              }
            ]}
          />
          <label className="flex items-center gap-2 text-sm font-semibold">
            <Checkbox checked={false} />
            {t({
              en: 'Assign anyway, creating a second assignment for those subjects',
              es: 'Asignar de todos modos, creando una segunda tarea para esos sujetos',
              fr: 'Attribuer quand même, en créant une seconde tâche pour ces sujets'
            })}
          </label>
        </div>
      </StepLayout>
    </div>
  );
};
