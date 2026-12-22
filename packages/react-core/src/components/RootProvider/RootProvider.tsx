import type { ReactNode } from 'react';

import { CoreProvider } from '@douglasneuroinformatics/libui/providers';
import { MotionConfig } from 'motion/react';

export type RootProviderProps = {
  children: ReactNode;
};

// Inside `CoreProvider` rather than around it, so that it can never apply to the notifications rendered there. libui
// dismisses each one when the animation of its progress bar ends, which reduced motion would end at once. Today that
// animation runs on libui's own version of `motion`, which this setting does not reach.
export const RootProvider = ({ children }: RootProviderProps) => {
  return (
    <CoreProvider>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </CoreProvider>
  );
};
