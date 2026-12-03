import { useMemo } from 'react';

import { motion } from 'motion/react';

import { CelebrationOverlay } from './CelebrationOverlay';
import { placeClearOfMessage } from './celebrationPlacement';

/** The shades a burst is drawn in; the bursts take them in turn, so no two neighbours share one. */
const BURST_COLORS = ['#eab308', '#0284c7', '#db2777', '#16a34a', '#7c3aed'];

/** How many bursts of one colour go off; the frame gets this many times the colours. */
const BURSTS_PER_COLOR = 2;

const BURST_COUNT = BURSTS_PER_COLOR * BURST_COLORS.length;

/** How long one burst takes to open and fade, in seconds. */
const BURST_DURATION = 1.4;

/** How long the celebration lasts, in seconds, from the first burst to the last one fading. */
const CELEBRATION_DURATION = 5;

/** The span the bursts are spread over, so the last of them still finishes inside the five seconds. */
const BURST_WINDOW = CELEBRATION_DURATION - BURST_DURATION;

/** How thick a ring is drawn, in pixels. */
const RING_THICKNESS = 4;

/** How wide the inner ring is, as a share of the burst's own width. */
const INNER_RING_SHARE = 0.5;

/** How wide the solid core is, as a share of the inner ring it sits inside. */
const CORE_SHARE = 1 / 5;

/**
 * Rings of light opening across the frame, each at its own place and its own width, a few at a time
 * — a solid core at the point it goes off, then the inner ring chasing the outer one out, which is
 * what reads as a shell rather than as a ripple. Purely decorative.
 */
export const CompletionFireworks = () => {
  // Built by walking the colours rather than by indexing into them, so every colour goes off the
  // same number of times and no burst has to be looked up.
  const bursts = useMemo(() => {
    return BURST_COLORS.flatMap((color, colorIndex) => {
      return Array.from({ length: BURSTS_PER_COLOR }, (_, index) => {
        // The colours take turns rather than going off in blocks, and each burst is jittered so
        // they do not fall into a rhythm.
        const order = index * BURST_COLORS.length + colorIndex;
        const delay = (order / BURST_COUNT) * BURST_WINDOW + Math.random() * 0.2;
        const size = 130 + Math.random() * 210;
        return {
          color,
          coreSize: size * INNER_RING_SHARE * CORE_SHARE,
          delay,
          id: `${color}-${index}`,
          // Scattered over the frame, clear of the completion message: the bursts share neither a
          // height nor a width, and none of them goes off over the check mark.
          ...placeClearOfMessage(),
          size
        };
      });
    });
  }, []);

  return (
    <CelebrationOverlay name="fireworks">
      {bursts.map((burst) => (
        <div className="absolute" key={burst.id} style={{ left: burst.left, top: burst.top }}>
          {/* The outer ring, then the inner one a beat behind it and half as wide. Each is pulled
              back by half its own width so that it opens around the burst's point rather than below
              and to the right of it. */}
          {[1, INNER_RING_SHARE].map((share) => (
            <motion.span
              animate={{ opacity: [0, 0.85, 0], scale: [0.04, 1, 1.08] }}
              className="absolute block rounded-full border-solid"
              initial={{ opacity: 0, scale: 0.04 }}
              key={share}
              style={{
                borderColor: burst.color,
                borderWidth: RING_THICKNESS,
                boxShadow: `0 0 12px ${burst.color}`,
                height: burst.size * share,
                marginLeft: (-burst.size * share) / 2,
                marginTop: (-burst.size * share) / 2,
                width: burst.size * share
              }}
              transition={{
                delay: burst.delay + (1 - share) * 0.24,
                duration: BURST_DURATION,
                ease: 'easeOut',
                times: [0, 0.3, 1]
              }}
            />
          ))}
          {/* The core the burst goes off at: solid, a fifth as wide as the inner ring, and gone by
              the time the rings have opened. */}
          <motion.span
            animate={{ opacity: [1, 0.9, 0], scale: [0.4, 1, 0.6] }}
            className="absolute block rounded-full"
            initial={{ opacity: 0, scale: 0.4 }}
            style={{
              backgroundColor: burst.color,
              boxShadow: `0 0 14px ${burst.color}`,
              height: burst.coreSize,
              marginLeft: -burst.coreSize / 2,
              marginTop: -burst.coreSize / 2,
              width: burst.coreSize
            }}
            transition={{ delay: burst.delay, duration: BURST_DURATION, ease: 'easeOut', times: [0, 0.2, 1] }}
          />
        </div>
      ))}
    </CelebrationOverlay>
  );
};
