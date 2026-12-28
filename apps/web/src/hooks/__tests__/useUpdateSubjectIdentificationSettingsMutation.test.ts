import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { subjectIdentificationSettingsQueryOptions } from '../useSubjectIdentificationSettingsQuery';
import { subjectQueryOptions } from '../useSubjectQuery';
import { useUpdateSubjectIdentificationSettingsMutation } from '../useUpdateSubjectIdentificationSettingsMutation';

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), isAxiosError: vi.fn(() => false), put: vi.fn() }));

vi.mock('axios', () => ({ default: mockAxios }));

const definition = {
  fields: [{ label: { en: 'Animal ID' }, pattern: '[0-9]+' }],
  label: { en: 'Animal information' }
};

const savedSettings = {
  customFields: { ...definition, iterations: 600_000, revision: 'r1', salt: 'ab'.repeat(32) },
  isCustomFieldsLocked: false,
  isNameSavingEnabled: false,
  offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO']
};

function renderUpdateMutation() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return { ...renderHook(() => useUpdateSubjectIdentificationSettingsMutation(), { wrapper }), queryClient };
}

describe('useUpdateSubjectIdentificationSettingsMutation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.put.mockResolvedValue({ data: savedSettings });
  });

  it('should put the settings without raising the default error toast, since the tab says why a save failed', async () => {
    const { result } = renderUpdateMutation();
    await result.current.mutateAsync({
      customFields: definition,
      expectedIsCustomFieldsLocked: false,
      offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO']
    });
    expect(mockAxios.put).toHaveBeenCalledWith(
      '/v1/subjects/identification/settings',
      {
        customFields: definition,
        expectedIsCustomFieldsLocked: false,
        offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO']
      },
      { meta: { disableDefaultErrorNotification: true, disableDefaultTimeout: false } }
    );
  });

  it('should wait as long as it takes for the deletion of every saved name', async () => {
    const { result } = renderUpdateMutation();
    await result.current.mutateAsync({
      customFields: definition,
      expectedIsCustomFieldsLocked: false,
      isNameSavingEnabled: false,
      offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO']
    });
    expect(mockAxios.put.mock.lastCall?.[2]).toMatchObject({ meta: { disableDefaultTimeout: true } });
  });

  describe('with subjects already cached', () => {
    const subjectKey = subjectQueryOptions({ params: { id: 'subject-1' } }).queryKey;

    const saveWithCachedSubject = async (isNameSavingEnabled?: boolean) => {
      const { queryClient, result } = renderUpdateMutation();
      queryClient.setQueryData(subjectKey, {
        createdAt: new Date(),
        firstName: 'Ada',
        groupIds: [],
        id: 'subject-1',
        updatedAt: new Date()
      });
      await result.current
        .mutateAsync({
          customFields: null,
          expectedIsCustomFieldsLocked: false,
          isNameSavingEnabled,
          offeredMethods: ['CUSTOM_ID']
        })
        .catch(() => undefined);
      return queryClient;
    };

    it('should have no deleted name to show while a subject is fetched again', async () => {
      const queryClient = await saveWithCachedSubject(false);
      mockAxios.get.mockReturnValue(Promise.race([]));
      const observer = new QueryObserver(queryClient, subjectQueryOptions({ params: { id: 'subject-1' } }));
      const unsubscribe = observer.subscribe(() => undefined);
      expect(mockAxios.get).toHaveBeenCalledOnce();
      expect(observer.getCurrentResult().data).toBeUndefined();
      unsubscribe();
    });

    it('should drop them when the answer is lost too, since the names may be gone', async () => {
      mockAxios.put.mockRejectedValue(new Error('Network Error'));
      expect((await saveWithCachedSubject(false)).getQueryData(subjectKey)).toBeUndefined();
    });

    it('should keep them after a save that deletes no name', async () => {
      expect((await saveWithCachedSubject()).getQueryData(subjectKey)).toBeDefined();
    });
  });

  it('should not let a read that began before the save put the old settings back', async () => {
    const oldRead = Promise.withResolvers<{ data: unknown }>();
    mockAxios.get.mockReturnValueOnce(oldRead.promise);
    const { queryClient, result } = renderUpdateMutation();
    const read = queryClient.fetchQuery(subjectIdentificationSettingsQueryOptions()).catch(() => undefined);
    await result.current.mutateAsync({
      customFields: definition,
      expectedIsCustomFieldsLocked: false,
      offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO']
    });
    oldRead.resolve({ data: { ...savedSettings, isNameSavingEnabled: true } });
    await read;
    expect(queryClient.getQueryData(['subject-identification-settings'])).toStrictEqual(savedSettings);
  });

  // The tab asks for confirmation only while no definition is stored, so the cache must hold the
  // saved definition as soon as the first save returns.
  it('should seed the settings cache from the response', async () => {
    const { queryClient, result } = renderUpdateMutation();
    await result.current.mutateAsync({
      customFields: definition,
      expectedIsCustomFieldsLocked: false,
      offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO']
    });
    expect(queryClient.getQueryData(['subject-identification-settings'])).toStrictEqual(savedSettings);
  });
});
