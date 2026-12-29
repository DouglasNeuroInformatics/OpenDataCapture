import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { UserDropup } from './UserDropup';

type Story = StoryObj<typeof UserDropup>;

const queryClient = new QueryClient();

export default { component: UserDropup } as Meta<typeof UserDropup>;

export const Default: Story = {
  args: { surface: 'sidebar' },
  decorators: [
    (Story) => {
      return (
        <QueryClientProvider client={queryClient}>
          <Story />
        </QueryClientProvider>
      );
    }
  ],
  parameters: {
    layout: 'centered'
  }
};
