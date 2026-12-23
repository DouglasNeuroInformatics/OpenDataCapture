import type { Meta, StoryObj } from '@storybook/react-vite';

import { CreateSeriesPreview } from './CreateSeriesPreview';

type Story = StoryObj<typeof CreateSeriesPreview>;

export default {
  component: CreateSeriesPreview,
  parameters: { layout: 'centered' }
} satisfies Meta<typeof CreateSeriesPreview>;

export const Default: Story = {};
