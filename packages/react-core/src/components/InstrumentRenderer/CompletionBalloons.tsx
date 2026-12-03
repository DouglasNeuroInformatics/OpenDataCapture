import { useMemo } from 'react';

import { motion } from 'motion/react';

import { CelebrationOverlay } from './CelebrationOverlay';

/** One balloon per colour, each released from its own point along the floor at its own moment. */
const BALLOON_COLORS = ['#0284c7', '#eab308', '#db2777', '#16a34a', '#7c3aed'];

/**
 * How far a balloon rises, in pixels — far enough that one released below the floor still leaves by
 * the top of a tall screen. The overlay clips at its own box, so a balloon stops being drawn at the
 * top of the panel this is laid over, whether or not it has risen this far.
 */
const RISE_DISTANCE = 1300;

/** How long the celebration lasts, in seconds, from the first release to the last balloon leaving. */
const CELEBRATION_DURATION = 5;

/** Balloons released over whatever they are laid across. Purely decorative. */
export const CompletionBalloons = () => {
  const balloons = useMemo(() => {
    return BALLOON_COLORS.map((color, index) => ({
      // Every balloon sets off just under the floor, each from its own depth below it, so they come
      // into view one at a time instead of rising as one line across the screen — and all of them
      // within the first moment, rather than after a climb nobody can see.
      bottom: `${-4 - Math.random() * 8}%`,
      color,
      // Released one after another, so they drift up the page in ones and twos rather than as a
      // wall, while the last of them still clears the screen inside the five seconds. The order is
      // stepped across the colours rather than taken in sequence, so the one released next is not
      // the one beside the last, which would set them rising as a diagonal.
      delay: ((index * 3) % BALLOON_COLORS.length) * 0.17 + Math.random() * 0.12,
      duration: CELEBRATION_DURATION - 0.9 - Math.random() * 0.4,
      left: `${6 + index * 18 + Math.random() * 12}%`,
      // A balloon nearer the reader is drawn larger, which is what gives the group depth.
      scale: 0.42 + Math.random() * 0.3,
      sway: 16 + Math.random() * 18,
      tilt: (Math.random() - 0.5) * 14
    }));
  }, []);

  return (
    <CelebrationOverlay name="balloons">
      {balloons.map((balloon) => (
        <motion.div
          // Nothing fades: a balloon is below the floor when it sets off and clipped by the top of
          // the panel when it leaves, so it is never seen arriving or going.
          animate={{
            // The sway is what reads as buoyancy: a balloon rising dead straight reads as a bubble.
            x: [0, balloon.sway, -balloon.sway, 0],
            y: -RISE_DISTANCE
          }}
          className="absolute flex flex-col items-center"
          initial={{ x: 0, y: 0 }}
          key={balloon.color}
          style={{ bottom: balloon.bottom, left: balloon.left, scale: balloon.scale }}
          transition={{ delay: balloon.delay, duration: balloon.duration, ease: 'easeInOut' }}
        >
          {/* The balloon, its knot and its string are one drawing, so the string stays under the knot
              however the balloon is tilted. */}
          <svg className="h-24 w-16" style={{ rotate: `${balloon.tilt}deg` }} viewBox="0 0 64 96">
            <defs>
              <radialGradient cx="34%" cy="28%" id={`balloon-${balloon.color.slice(1)}`} r="68%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity={0.72} />
                <stop offset="58%" stopColor={balloon.color} />
                <stop offset="100%" stopColor={balloon.color} stopOpacity={0.88} />
              </radialGradient>
            </defs>
            {/* A balloon is not an ellipse: it narrows to the knot, which is the shape this path draws. */}
            <path
              d="M32 2c14.4 0 24 11.4 24 25.6 0 13.4-8.6 24.6-18.6 30.4-2.4 1.4-3.6 2.6-3.6 4H30c0-1.4-1.2-2.6-3.6-4C16.4 52.2 8 41 8 27.6C8 13.4 17.6 2 32 2z"
              fill={`url(#balloon-${balloon.color.slice(1)})`}
            />
            <path d="M28.4 64h7.2l-3.6 4z" fill={balloon.color} />
            <path
              d="M32 68c4 6-4 10 0 16s-3 8-1 12"
              fill="none"
              stroke={balloon.color}
              strokeOpacity={0.45}
              strokeWidth={1.2}
            />
          </svg>
        </motion.div>
      ))}
    </CelebrationOverlay>
  );
};
