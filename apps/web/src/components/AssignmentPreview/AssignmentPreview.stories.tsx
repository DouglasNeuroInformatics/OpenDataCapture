import type { Meta, StoryObj } from '@storybook/react-vite';

import { AssignmentPreview } from './AssignmentPreview';

type Story = StoryObj<typeof AssignmentPreview>;

export default { component: AssignmentPreview } satisfies Meta<typeof AssignmentPreview>;

export const Create: Story = { args: { view: 'create' } };
export const Link: Story = { args: { view: 'link' } };
export const Email: Story = { args: { view: 'email' } };
export const Language: Story = { args: { view: 'language' } };
export const Manage: Story = { args: { view: 'manage' } };
