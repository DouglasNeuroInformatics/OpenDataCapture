import type { Meta, StoryObj } from '@storybook/react-vite';

import { BulkReviewPreview } from './BulkReviewPreview';

type Story = StoryObj<typeof BulkReviewPreview>;

export default {
  args: {
    emphasis: 'checks'
  },
  component: BulkReviewPreview,
  parameters: {
    layout: 'centered'
  }
} satisfies Meta<typeof BulkReviewPreview>;

export const Checks: Story = {};

export const Create: Story = {
  args: {
    emphasis: 'create'
  }
};
