import { Badge, Button, Checkbox, Input } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

/** The name the example series carries, which is the placeholder the real dialog suggests. */
const EXAMPLE_TITLE = 'Baseline Battery';

/**
 * The instruments the example series is built from, in the order they were ticked: the two selected
 * carry the position they are administered in, and the third shows what an unticked row looks like.
 */
const EXAMPLE_INSTRUMENTS = [
  { order: 1, title: 'Brief Psychiatric Rating Scale' },
  { order: 2, title: 'Happiness Questionnaire' },
  { order: null, title: 'Montreal Cognitive Assessment' }
] as const;

/** What the real dialog counts beside the heading: how many of the rows are ticked. */
const SELECTED_COUNT = EXAMPLE_INSTRUMENTS.filter((instrument) => instrument.order !== null).length;

/**
 * An inert drawing of the Create Series pop-up, with no mutation behind it: the tutorial shows what
 * the pop-up asks for without opening the real one, which would leave a user who dismissed the
 * tutorial there holding a half-filled series. A schematic rather than a copy - the real pop-up's
 * optional description and instructions, and the search over a long instrument list, are left out,
 * since the card beside it speaks only of the name and the instruments.
 */
export const CreateSeriesPreview = () => {
  const { t } = useTranslation();

  return (
    <div className="flex h-full items-center justify-center">
      <div
        inert
        className="bg-background flex w-full max-w-150 flex-col gap-4 rounded-md border p-6 shadow-lg"
        data-testid="create-series-preview"
      >
        <div className="flex flex-col gap-1.5">
          <h2 className="text-lg font-semibold">
            {t({
              en: 'Create Series Instrument',
              es: 'Crear serie de instrumentos',
              fr: 'Créer un instrument en série'
            })}
          </h2>
          <p className="text-muted-foreground text-sm">
            {t({
              en: 'Give the series a unique name, then select at least two instruments to include in order.',
              es: 'Asigne un nombre único a la serie y seleccione al menos dos instrumentos para incluirlos en orden.',
              fr: 'Donnez un nom unique à la série, puis sélectionnez au moins deux instruments à inclure dans l’ordre.'
            })}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium" htmlFor="preview-series-name">
            {t({ en: 'Name', es: 'Nombre', fr: 'Nom' })}
          </label>
          <Input readOnly id="preview-series-name" value={EXAMPLE_TITLE} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">
            {t({
              en: `Available Instruments (${SELECTED_COUNT})`,
              es: `Instrumentos disponibles (${SELECTED_COUNT})`,
              fr: `Instruments disponibles (${SELECTED_COUNT})`
            })}
          </span>
          <div className="text-muted-foreground flex items-center justify-between px-2 text-xs font-medium uppercase">
            <span>{t({ en: 'Instrument', es: 'Instrumento', fr: 'Instrument' })}</span>
            <span>{t({ en: 'Series Order', es: 'Orden de la serie', fr: 'Ordre de la série' })}</span>
          </div>
          <div className="space-y-1">
            {EXAMPLE_INSTRUMENTS.map(({ order, title }) => (
              <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-md px-2 py-1.5" key={title}>
                <Checkbox checked={order !== null} />
                <span className="truncate text-sm">{title}</span>
                {order !== null && <Badge variant="secondary">{order}</Badge>}
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline">
            {t('core.cancel')}
          </Button>
          <Button type="button" variant="primary">
            {t({ en: 'Create', es: 'Crear', fr: 'Créer' })}
          </Button>
        </div>
      </div>
    </div>
  );
};
