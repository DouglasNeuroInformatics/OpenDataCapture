import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import { bilingualFormInstrument } from '@opendatacapture/instrument-stubs/forms';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook } from '@testing-library/react';
import { omit } from 'lodash-es';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { instrumentInfoQueryOptions } from '../useInstrumentInfoQuery';
import { useSuspenseInstrumentInfoQuery } from '../useSuspenseInstrumentInfoQuery';

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), isAxiosError: vi.fn(() => false) }));

vi.mock('axios', () => ({ default: mockAxios }));

vi.mock('@/store', () => ({
  useAppStore: vi.fn((selector) => selector({ currentGroup: { id: 'group-1' } }))
}));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useTranslation: vi.fn(() => ({ resolvedLanguage: 'fr' }))
}));

const BILINGUAL_INFO = {
  ...omit(bilingualFormInstrument.instance, ['content', 'measures', 'validationSchema']),
  id: 'form-1'
};

describe('useSuspenseInstrumentInfoQuery', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    mockAxios.get.mockResolvedValue({ data: [BILINGUAL_INFO] });
  });

  it('should read the list a loader prefetched with the same params on its first render, translated', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await queryClient.ensureQueryData(
      instrumentInfoQueryOptions({ groupId: 'group-1', params: { allEditions: true } })
    );
    const wrapper = ({ children }: PropsWithChildren) => {
      return createElement(QueryClientProvider, { children, client: queryClient });
    };
    const { result } = renderHook(() => useSuspenseInstrumentInfoQuery({ params: { allEditions: true } }), { wrapper });
    expect(result.current.data.map((info) => info.details.title)).toEqual(['Formulaire bilingue']);
    expect(mockAxios.get).toHaveBeenCalledOnce();
  });
});
