import type { Meta, StoryObj } from '@storybook/react-vite';

import { EmailTemplatePreview } from './EmailTemplatePreview';

type Story = StoryObj<typeof EmailTemplatePreview>;

export default {
  component: EmailTemplatePreview,
  parameters: { layout: 'centered' }
} satisfies Meta<typeof EmailTemplatePreview>;

/** The row a group's own template is listed as, with the pencil and trash can it carries. */
export const Row: Story = { args: { view: 'row' } };

/** The dialog the pencil opens, filled in as a group would have written it. */
export const Edit: Story = { args: { view: 'edit' } };
