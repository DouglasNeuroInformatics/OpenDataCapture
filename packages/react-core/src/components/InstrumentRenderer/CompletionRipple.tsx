import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import { motion } from 'motion/react';

import { CelebrationOverlay } from './CelebrationOverlay';

/**
 * One ring per shade, in the greens of the completion check mark, each starting a beat after the one
 * before it so the centre keeps pulsing rather than flashing once.
 */
const RINGS = [
  { color: '#15803d', delay: 0 },
  { color: '#16a34a', delay: 0.6 },
  { color: '#22c55e', delay: 1.2 },
  { color: '#4ade80', delay: 1.8 },
  { color: '#16a34a', delay: 2.4 },
  { color: '#22c55e', delay: 3 },
  { color: '#4ade80', delay: 3.6 }
];

/** How long one ring takes to reach its full width; with the last delay, the seven span five seconds. */
const RING_DURATION = 1.4;

/** How wide a ring grows, in pixels, measured across. */
const RING_SIZE = 520;

/** How wide a ring starts out, in pixels. */
const RING_START_SIZE = 48;

/** How thick a ring is drawn, in pixels. */
const RING_THICKNESS = 2;

export type CompletionRippleProps = {
  /**
   * What the rings spread from — the completion check mark, where the host has one. Without it they
   * spread from the middle of the overlay, which is what a preview with nothing to point at wants.
   */
  anchor?: RefObject<Element | null>;
};

/**
 * Rings spreading outward in every direction from the check mark the host points them at, or from
 * the middle of whatever they are laid across — the quietest of the celebrations, and the one that
 * throws no objects. Purely decorative.
 */
export const CompletionRipple = ({ anchor }: CompletionRippleProps) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  // Where the rings spread from, measured against the overlay's own box. It stays null where there
  // is nothing to spread from, which is the centred layout below.
  const [origin, setOrigin] = useState<null | { x: number; y: number }>(null);

  // A passive effect, not a layout one: refs are attached as the commit walks the tree, so a layout
  // effect here runs before the check mark further down the page has one, and the rings would fall
  // back to the middle of the panel — which is the right place across and the wrong one down.
  useEffect(() => {
    const anchorElement = anchor?.current;
    const overlayElement = overlayRef.current;
    if (!anchorElement || !overlayElement) {
      return;
    }
    const measure = () => {
      const anchorBox = anchorElement.getBoundingClientRect();
      const overlayBox = overlayElement.getBoundingClientRect();
      setOrigin({
        x: anchorBox.left + anchorBox.width / 2 - overlayBox.left,
        y: anchorBox.top + anchorBox.height / 2 - overlayBox.top
      });
    };
    measure();
    // One reading at mount is not enough: the panel is still settling into the height it grows to,
    // and the message under the check mark changes height as its lines land, both of which move the
    // check mark down the panel without moving it across. Watching both boxes is what keeps the
    // rings on it rather than on where it was for one frame.
    const observer = new ResizeObserver(measure);
    observer.observe(anchorElement);
    observer.observe(overlayElement);
    // A box that moves without changing size tells a ResizeObserver nothing, and the step indicator
    // above this panel lays itself out from a measurement of its own — so the check mark slides down
    // the frame after this effect has run. Reading it again on the next frame catches that.
    const frame = requestAnimationFrame(measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [anchor]);

  return (
    <CelebrationOverlay centered={!origin} name="ripple" ref={overlayRef}>
      {RINGS.map((ring, index) => (
        // A ring grows by its width rather than by a transform, so its edge stays the thickness it
        // is drawn at: a scaled ring thins as it opens. Where the rings have an origin, each is
        // pulled back by half of its own current width — a percentage translate, which follows the
        // width as it grows, where a fixed offset would leave the ring opening down and to the
        // right of the point it is supposed to be spreading from.
        <motion.span
          animate={{ height: RING_SIZE, opacity: 0, width: RING_SIZE }}
          className="absolute rounded-full border-solid"
          initial={{ height: RING_START_SIZE, opacity: 0.75, width: RING_START_SIZE }}
          key={`${ring.color}-${index}`}
          style={{
            borderColor: ring.color,
            borderWidth: RING_THICKNESS,
            ...(origin && { left: origin.x, top: origin.y, translate: '-50% -50%' })
          }}
          transition={{ delay: ring.delay, duration: RING_DURATION, ease: 'easeOut' }}
        />
      ))}
    </CelebrationOverlay>
  );
};
