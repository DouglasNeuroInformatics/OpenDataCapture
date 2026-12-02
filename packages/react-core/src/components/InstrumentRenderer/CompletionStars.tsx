import { useMemo } from 'react';

import { motion } from 'motion/react';

import { CelebrationOverlay } from './CelebrationOverlay';
import { placeClearOfMessage } from './celebrationPlacement';

const STAR_COLORS = ['#eab308', '#0284c7', '#db2777', '#16a34a', '#7c3aed'];

/** How many stars of one colour flicker to one rhythm; the field is this times colours times rhythms. */
const STARS_PER_RHYTHM = 2;

/** How long the field is up, in seconds. Every star is lit for all of it. */
const CELEBRATION_DURATION = 5;

/** A four-pointed star, drawn with its points along the axes. */
const STAR_PATH = 'M12 1.5 14.6 9.4 22.5 12 14.6 14.6 12 22.5 9.4 14.6 1.5 12 9.4 9.4z';

/**
 * How a star flickers over one cycle: how bright it is, how large, and at which fractions of the
 * cycle it reaches each. Every pattern opens and closes at full brightness, so a cycle runs into the
 * next one without a seam and a star is lit from the moment the field appears.
 */
const FLICKER_PATTERNS = [
  // Two slow dips.
  { opacity: [1, 0.4, 0.95, 0.35, 1], scale: [1, 0.92, 1, 0.9, 1], times: [0, 0.22, 0.48, 0.74, 1] },
  // A quick stutter.
  {
    opacity: [1, 0.55, 1, 0.3, 0.85, 0.45, 1],
    scale: [1, 0.95, 1, 0.9, 0.98, 0.93, 1],
    times: [0, 0.13, 0.26, 0.45, 0.62, 0.81, 1]
  },
  // One long fade and back.
  { opacity: [1, 0.75, 0.3, 0.8, 1], scale: [1, 0.97, 0.9, 0.98, 1], times: [0, 0.28, 0.56, 0.82, 1] }
];

/**
 * A field of stars standing still and flickering where they are, each on its own rhythm and its own
 * cycle length so no two dim together. Purely decorative.
 */
export const CompletionStars = () => {
  // Built by walking the rhythms rather than by indexing into them, so every rhythm is represented
  // and no star has to be looked up.
  const stars = useMemo(() => {
    return STAR_COLORS.flatMap((color) => {
      return FLICKER_PATTERNS.flatMap((flicker, rhythm) => {
        return Array.from({ length: STARS_PER_RHYTHM }, (_, index) => {
          // Each star takes its own time over a cycle, which is what puts the field out of phase
          // with itself: stars that begin together have drifted apart by the second flicker.
          const cycle = 0.9 + Math.random() * 1.1;
          return {
            color,
            cycle,
            flicker,
            id: `${color}-${rhythm}-${index}`,
            // Clear of the completion message, so no star stands on the check mark it celebrates.
            ...placeClearOfMessage(),
            // Enough cycles to cover the whole of `CELEBRATION_DURATION`, so no star goes out early.
            repeat: Math.ceil(CELEBRATION_DURATION / cycle),
            size: 20 + Math.random() * 32
          };
        });
      });
    });
  }, []);

  return (
    <CelebrationOverlay name="stars">
      {/* A flicker dips to a dimmer star rather than to nothing, so the field is taken off the
          screen at the end instead — otherwise it would sit there for as long as the completion
          message does. */}
      <motion.div
        animate={{ opacity: [1, 1, 0] }}
        className="absolute inset-0"
        initial={{ opacity: 1 }}
        transition={{ duration: CELEBRATION_DURATION, ease: 'linear', times: [0, 0.96, 1] }}
      >
        {stars.map((star) => (
          <motion.svg
            animate={{ opacity: star.flicker.opacity, scale: star.flicker.scale }}
            className="absolute block"
            fill={star.color}
            initial={{ opacity: 1, scale: 1 }}
            key={star.id}
            style={{ height: star.size, left: star.left, top: star.top, width: star.size }}
            // `times` is declared once for the whole transition rather than per value: a nested
            // per-value transition does not reliably take the duration declared beside it.
            transition={{
              duration: star.cycle,
              ease: 'easeInOut',
              repeat: star.repeat,
              times: star.flicker.times
            }}
            viewBox="0 0 24 24"
          >
            <path d={STAR_PATH} />
          </motion.svg>
        ))}
      </motion.div>
    </CelebrationOverlay>
  );
};
