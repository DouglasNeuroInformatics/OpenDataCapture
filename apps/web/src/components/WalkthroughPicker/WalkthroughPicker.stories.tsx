import type { Meta, StoryObj } from '@storybook/react-vite';

import { withAppFrame } from '@/testing/withAppFrame';

import { WalkthroughPicker } from './WalkthroughPicker';

type Story = StoryObj<typeof WalkthroughPicker>;

const noop = () => undefined;

export default {
  args: {
    isOpen: true,
    onDismiss: noop,
    onSelect: noop,
    walkthroughs: ['WELCOME', 'REMOTE_ASSIGNMENT', 'BULK_REMOTE_ASSIGNMENTS', 'MANAGE_GROUP', 'EMAIL_TEMPLATES']
  },
  component: WalkthroughPicker,
  decorators: [withAppFrame('Dashboard')],
  parameters: {
    layout: 'centered'
  }
} as Meta<typeof WalkthroughPicker>;

/** Every tutorial, as a group manager of an instance with remote assignments and email on sees them. */
export const Default: Story = {};

/** An instance that serves no assignments, where only the tour of the platform can be run. */
export const WelcomeOnly: Story = {
  args: {
    walkthroughs: ['WELCOME']
  }
};
