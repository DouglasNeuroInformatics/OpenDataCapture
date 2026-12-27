import type { ReactNode, Ref } from 'react';

import { cn } from '@douglasneuroinformatics/libui/utils';
import { motion, useIsPresent, useReducedMotion } from 'motion/react';

type InstrumentShowcaseItemProps = {
  children: ReactNode;
  index: number;
  /** Set by `AnimatePresence`, which takes an item that is leaving out of the layout. */
  ref?: Ref<HTMLLIElement>;
};

export const InstrumentShowcaseItem = ({ children, index, ref }: InstrumentShowcaseItemProps) => {
  const isPresent = useIsPresent();
  const prefersReducedMotion = useReducedMotion();
  return (
    <motion.li
      layout
      animate={{ opacity: 1, y: 0 }}
      // An item that is leaving lies over the ones that take its place, unseen once it has faded, and
      // stays until every other one leaving has finished. It must not take a click meant for them.
      className={cn(!isPresent && 'pointer-events-none')}
      data-instrument-index={index}
      // Under reduced motion a move is instant. A card that moved as it left would jump aside before it had
      // faded, and one that waited its turn would hide the card that is already in its place.
      exit={prefersReducedMotion ? { opacity: 0, transition: { duration: 0.15 } } : { opacity: 0, y: 80 }}
      initial={{ opacity: 0, y: 80 }}
      ref={ref}
      transition={{ bounce: 0.2, delay: 0.15 * index, duration: 1.5, type: 'spring' }}
    >
      {children}
    </motion.li>
  );
};
