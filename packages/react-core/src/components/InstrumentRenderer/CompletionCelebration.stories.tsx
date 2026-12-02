import { useRef } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';
import { CircleCheckIcon } from 'lucide-react';

import { CompletionCelebration } from './CompletionCelebration';
import { InstrumentRendererContainer } from './InstrumentRendererContainer';

type Story = StoryObj<typeof CompletionCelebration>;

export default {
  component: CompletionCelebration,
  decorators: [
    (Story) => (
      <div className="relative flex h-screen w-full items-center justify-center">
        <p className="text-muted-foreground text-sm">Thank You!</p>
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof CompletionCelebration>;

export const Balloons: Story = { args: { animation: 'balloons' } };

export const Confetti: Story = { args: { animation: 'confetti' } };

export const Fireworks: Story = { args: { animation: 'fireworks' } };

export const Ripple: Story = { args: { animation: 'ripple' } };

export const Stars: Story = { args: { animation: 'stars' } };

/** The ripple as the completion screen draws it: spreading from the check mark, not from the middle. */
export const RippleFromCheckMark: Story = {
  decorators: [],
  render: () => {
    const checkMark = useRef<SVGSVGElement>(null);
    return (
      // The same wrapper the completion screen has, step indicator and all: it lays itself out from
      // a measurement of its own, which moves everything below it after the first frame.
      <InstrumentRendererContainer className="h-screen" index={2}>
        <div className="relative flex grow flex-col items-center justify-center py-32" data-testid="completion-panel">
          <CompletionCelebration animation="ripple" checkMark={checkMark} />
          <div className="flex flex-col items-center space-y-1 text-center">
            <CircleCheckIcon
              className="fill-green-600 stroke-white [&>circle]:stroke-transparent"
              ref={checkMark}
              style={{ height: '36px', width: '36px' }}
            />
            <p className="text-lg font-semibold">Thank You!</p>
            <p className="text-muted-foreground text-sm">Your results have been saved.</p>
          </div>
        </div>
      </InstrumentRendererContainer>
    );
  }
};
