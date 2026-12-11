import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';

type BulkReviewPreviewProps = {
  /** The part of the screen the step showing this picture is about, which is drawn ringed. */
  emphasis: 'checks' | 'create';
};

/**
 * A drawing of the bulk wizard's Review screen, for the tutorial steps that describe it. They show
 * it rather than drive the wizard to it: reaching the real screen means assembling a real batch of
 * a real subject and instrument, which a user who then dismissed the tutorial would be left holding
 * one click away from creating. Example values throughout — nothing here reads this instance.
 */
export const BulkReviewPreview = ({ emphasis }: BulkReviewPreviewProps) => {
  const { t } = useTranslation();

  /** A value the real screen fills from the batch, drawn as a bar so the picture invents no data. */
  const placeholder = (className: string) => (
    <span className={cn('bg-muted-foreground/25 h-2 rounded-sm', className)} />
  );

  return (
    <figure
      className="bg-background text-foreground/80 mt-3 rounded-md border text-xs"
      data-testid="bulk-review-preview"
    >
      <div className="flex items-baseline justify-between gap-2 border-b px-2.5 py-2">
        <span className="text-foreground font-medium">
          {t({ en: 'Review and Create', es: 'Revisar y crear', fr: 'Réviser et créer' })}
        </span>
        <span>
          {t({
            en: '2 subjects × 1 instrument = 2 assignments',
            es: '2 sujetos × 1 instrumento = 2 tareas',
            fr: '2 sujets × 1 instrument = 2 tâches'
          })}
        </span>
      </div>
      <div
        className={cn(
          'm-2 flex flex-col gap-2 rounded-sm p-2',
          emphasis === 'checks' && 'ring-primary bg-primary/5 ring-2'
        )}
        data-testid="bulk-review-preview-checks"
      >
        <div className="flex items-center gap-2">
          <span className="w-20 shrink-0">{t({ en: 'Instrument', es: 'Instrumento', fr: 'Instrument' })}</span>
          {placeholder('w-24')}
          <span className="ml-auto shrink-0">{t({ en: 'Expires On', es: 'Vence el', fr: 'Expire le' })}</span>
          {placeholder('w-10')}
        </div>
        <p className="text-destructive">
          {t({
            en: '1 subject already has an outstanding assignment for one of these instruments:',
            es: '1 sujeto ya tiene una tarea pendiente para uno de estos instrumentos:',
            fr: '1 sujet a déjà une tâche en cours pour l’un de ces instruments :'
          })}
        </p>
        <span className="flex items-start gap-2">
          <span aria-hidden className="bg-primary mt-0.5 h-3 w-3 shrink-0 rounded-sm" />
          <span className="font-medium">
            {t({
              en: 'Assign anyway, creating a second assignment for those subjects',
              es: 'Asignar de todos modos, creando una segunda tarea para esos sujetos',
              fr: 'Attribuer quand même, en créant une seconde tâche pour ces sujets'
            })}
          </span>
        </span>
      </div>
      <div className="flex items-center justify-end gap-2 border-t px-2.5 py-2">
        <span className="rounded-sm border px-2 py-1">{t({ en: 'Back', es: 'Atrás', fr: 'Retour' })}</span>
        <span
          className={cn(
            'bg-primary text-primary-foreground rounded-sm px-2 py-1',
            emphasis === 'create' && 'ring-primary ring-2 ring-offset-2'
          )}
          data-testid="bulk-review-preview-create"
        >
          {t({ en: 'Create Assignments', es: 'Crear las tareas', fr: 'Créer les tâches' })}
        </span>
      </div>
      <figcaption className="sr-only">
        {t({
          en: 'A drawing of the Review screen, with example numbers rather than your own.',
          es: 'Un dibujo de la pantalla de revisión, con números de ejemplo en lugar de los suyos.',
          fr: "Un dessin de l'écran de révision, avec des nombres d'exemple plutôt que les vôtres."
        })}
      </figcaption>
    </figure>
  );
};
