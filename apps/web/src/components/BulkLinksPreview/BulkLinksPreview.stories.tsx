import type { Meta, StoryObj } from '@storybook/react-vite';

import { BulkLinksPreview } from './BulkLinksPreview';

type Story = StoryObj<typeof BulkLinksPreview>;

export default {
  component: BulkLinksPreview,
  parameters: {
    layout: 'centered'
  }
} satisfies Meta<typeof BulkLinksPreview>;

export const Default: Story = {};
