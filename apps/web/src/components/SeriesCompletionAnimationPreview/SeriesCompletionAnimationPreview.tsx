import { useEffect, useRef, useState } from 'react';

import { Button } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CompletionCelebration } from '@opendatacapture/react-core';
import type { SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import { useReducedMotion } from 'motion/react';

/**
 * How long a preview is left playing, in milliseconds. Every celebration runs for five seconds, so
 * this leaves each of them seen out rather than cut off partway.
 */
const PREVIEW_DURATION = 5500;

type SeriesCompletionAnimationPreviewProps = {
  /** The animation to play, which is whatever a subject finishing a series would be shown today. */
  animation: SeriesCompletionAnimation;
};

/** Plays the configured celebration over the page, so a choice can be seen before it is lived with. */
export const SeriesCompletionAnimationPreview = ({ animation }: SeriesCompletionAnimationPreviewProps) => {
  const { t } = useTranslation();
  // A celebration is never drawn for a reader whose system asks for reduced motion, so the preview
  // says so rather than flashing an empty overlay at the one person it cannot show anything to.
  const prefersReducedMotion = useReducedMotion();
  // What is playing is captured when the button is pressed, not read off the prop as it runs: a
  // reader who changes the selection mid-preview sees the one they asked for play out, and presses
  // again to see the new one. The count is what remounts the celebration, so pressing again restarts
  // it instead of leaving the finished one mounted.
  const [playing, setPlaying] = useState<null | { animation: SeriesCompletionAnimation; count: number }>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  const handleClick = () => {
    clearTimeout(timerRef.current);
    setPlaying((previous) => ({ animation, count: (previous?.count ?? 0) + 1 }));
    timerRef.current = setTimeout(() => setPlaying(null), PREVIEW_DURATION);
  };

  return (
    <>
      <Button
        data-testid="series-completion-animation-preview-button"
        disabled={animation === 'none' || prefersReducedMotion === true}
        size="sm"
        type="button"
        variant="outline"
        onClick={handleClick}
      >
        {t({ en: 'Preview', es: 'Previsualizar', fr: 'Aperçu' })}
      </Button>
      {prefersReducedMotion === true && animation !== 'none' && (
        <p className="text-muted-foreground text-sm" data-testid="series-completion-animation-reduced-motion">
          {t({
            en: 'This system asks for reduced motion, so nothing plays here. A subject who has not asked for it still sees the celebration.',
            es: 'Este sistema solicita movimiento reducido, por lo que aquí no se reproduce nada. Un participante que no lo haya solicitado sigue viendo la celebración.',
            fr: 'Ce système demande un mouvement réduit, donc rien ne joue ici. Un participant qui ne l’a pas demandé voit toujours la célébration.'
          })}
        </p>
      )}
      {playing && (
        // Fixed rather than absolute, so the celebration plays across the page the way it would
        // across a completed instrument rather than inside the row holding this button.
        <div className="pointer-events-none fixed inset-0 z-50" data-testid="series-completion-animation-preview">
          <CompletionCelebration animation={playing.animation} key={playing.count} />
        </div>
      )}
    </>
  );
};
