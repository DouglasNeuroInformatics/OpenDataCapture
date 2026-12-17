import type { Meta, StoryObj } from '@storybook/react-vite';

import { BulkEmailPreview } from './BulkEmailPreview';

type Story = StoryObj<typeof BulkEmailPreview>;

export default {
  component: BulkEmailPreview,
  parameters: { layout: 'centered' }
} satisfies Meta<typeof BulkEmailPreview>;

export const Default: Story = {};
