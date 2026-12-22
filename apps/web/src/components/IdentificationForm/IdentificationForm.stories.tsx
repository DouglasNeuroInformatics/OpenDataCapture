import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { subjectIdentificationSettingsQueryOptions } from '@/hooks/useSubjectIdentificationSettingsQuery';

import { IdentificationForm } from './IdentificationForm';

type Story = StoryObj<typeof IdentificationForm>;

export default {
  component: IdentificationForm,
  decorators: [
    // The form reads the instance's identification settings, which Storybook has no API to serve.
    (Story: React.ComponentType) => {
      const queryClient = new QueryClient();
      queryClient.setQueryData(subjectIdentificationSettingsQueryOptions().queryKey, {
        customFields: null,
        isCustomFieldsLocked: false,
        isNameSavingEnabled: false,
        offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO']
      });
      return (
        <QueryClientProvider client={queryClient}>
          <Story />
        </QueryClientProvider>
      );
    }
  ]
} as Meta<typeof IdentificationForm>;

export const Default: Story = {
  args: {
    onSubmit(data) {
      alert(JSON.stringify(data, null, 2));
    }
  }
};
