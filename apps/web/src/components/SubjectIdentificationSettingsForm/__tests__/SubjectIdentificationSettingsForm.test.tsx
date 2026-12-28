import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import type {
  $UpdateSubjectIdentificationSettingsData,
  SubjectIdentificationSettings
} from '@opendatacapture/schemas/subject-identification';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SubjectIdentificationTab } from '@/components/ApplicationSettings/SubjectIdentificationTab';
import { subjectIdentificationSettingsQueryOptions } from '@/hooks/useSubjectIdentificationSettingsQuery';

import { SubjectIdentificationSettingsForm } from '../SubjectIdentificationSettingsForm';

import '@/services/i18n';

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));

vi.mock('axios', async (importOriginal) => ({
  ...(await importOriginal<typeof import('axios')>()),
  default: mockAxios
}));

vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({ data: { activeLanguages: ['en', 'fr'] } })
}));

const SALT = 'ab'.repeat(32);

const storedSettings = (overrides: Partial<SubjectIdentificationSettings> = {}): SubjectIdentificationSettings => ({
  customFields: {
    fields: [{ label: { en: 'Animal ID' }, pattern: '[0-9]+' }],
    iterations: 600_000,
    label: { en: 'Animal information' },
    revision: 'r1',
    salt: SALT
  },
  isCustomFieldsLocked: false,
  isNameSavingEnabled: false,
  offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO'],
  ...overrides
});

const unsetSettings: SubjectIdentificationSettings = {
  customFields: null,
  isCustomFieldsLocked: false,
  isNameSavingEnabled: false,
  offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO']
};

const BUILT_IN_METHODS = ['CUSTOM_ID', 'PERSONAL_INFO'];

const responseError = (status: number) => {
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    config: { headers: new AxiosHeaders() },
    data: {},
    headers: {},
    status,
    statusText: ''
  });
};

const renderForm = (settings: SubjectIdentificationSettings) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (current: SubjectIdentificationSettings) => (
    <QueryClientProvider client={queryClient}>
      <SubjectIdentificationSettingsForm activeLanguages={['en', 'fr']} settings={current} />
    </QueryClientProvider>
  );
  const { rerender } = render(tree(settings));
  return { rerenderWith: (next: SubjectIdentificationSettings) => rerender(tree(next)) };
};

const click = (testId: string) => fireEvent.click(screen.getByTestId(testId));
const type = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), { target: { value } });
const lastPutBody = (): unknown => mockAxios.put.mock.lastCall?.[1];
const lastNotification = () => useNotificationsStore.getState().notifications.at(-1);

const defineOneField = () => {
  click('custom-fields-define');
  type('custom-fields-label-en', 'Animal information');
  type('custom-field-0-label-en', 'Animal ID');
  type('custom-field-0-pattern', '[0-9]+');
};

describe('SubjectIdentificationSettingsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.put.mockImplementation(
      (_url, { customFields, isNameSavingEnabled, offeredMethods }: $UpdateSubjectIdentificationSettingsData) => {
        const saved = customFields && { ...customFields, iterations: 600_000, revision: 'r1', salt: SALT };
        return Promise.resolve({
          data: {
            customFields: saved,
            isCustomFieldsLocked: false,
            isNameSavingEnabled: isNameSavingEnabled ?? false,
            offeredMethods
          }
        });
      }
    );
    mockAxios.get.mockResolvedValue({ data: { CUSTOM_FIELDS: 0, CUSTOM_ID: 4, PERSONAL_INFO: 7 } });
    useNotificationsStore.setState({ notifications: [] });
  });

  afterEach(cleanup);

  describe('the first definition', () => {
    it('should ask for confirmation before saving, since the field list is fixed once a subject is identified', () => {
      renderForm(unsetSettings);
      defineOneField();
      click('subject-identification-save');
      expect(screen.getByTestId('subject-identification-confirm-dialog')).toBeTruthy();
      expect(mockAxios.put).not.toHaveBeenCalled();
    });

    it('should save the definition once confirmed', async () => {
      renderForm(unsetSettings);
      defineOneField();
      click('subject-identification-save');
      click('subject-identification-confirm-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      expect(lastPutBody()).toStrictEqual({
        customFields: {
          fields: [{ description: null, label: { en: 'Animal ID' }, pattern: '[0-9]+', patternErrorMessage: null }],
          label: { en: 'Animal information' }
        },
        expectedIsCustomFieldsLocked: false,
        offeredMethods: BUILT_IN_METHODS
      });
    });

    it('should not save when the confirmation is dismissed', () => {
      renderForm(unsetSettings);
      defineOneField();
      click('subject-identification-save');
      fireEvent.keyDown(screen.getByTestId('subject-identification-confirm-dialog'), { key: 'Escape' });
      expect(screen.queryByTestId('subject-identification-confirm-dialog')).toBeNull();
      expect(mockAxios.put).not.toHaveBeenCalled();
    });

    it('should not save when the confirmation is cancelled', () => {
      renderForm(unsetSettings);
      defineOneField();
      click('subject-identification-save');
      click('subject-identification-cancel-save');
      expect(screen.queryByTestId('subject-identification-confirm-dialog')).toBeNull();
      expect(mockAxios.put).not.toHaveBeenCalled();
    });

    it('should save without confirmation while still no definition is drafted', async () => {
      renderForm(unsetSettings);
      click('subject-identification-save');
      await waitFor(() => {
        expect(lastPutBody()).toStrictEqual({
          customFields: null,
          expectedIsCustomFieldsLocked: false,
          offeredMethods: BUILT_IN_METHODS
        });
      });
    });
  });

  describe('an incomplete definition', () => {
    it('should not save it, and flag what is missing', () => {
      renderForm(unsetSettings);
      click('custom-fields-define');
      click('subject-identification-save');
      expect(screen.getByTestId('subject-identification-invalid')).toBeTruthy();
      expect(screen.getByTestId('custom-fields-label-error')).toBeTruthy();
      expect(screen.getByTestId('custom-field-0-label-error')).toBeTruthy();
      expect(screen.queryByTestId('subject-identification-confirm-dialog')).toBeNull();
      expect(mockAxios.put).not.toHaveBeenCalled();
    });

    it('should stop flagging missing entries once a save succeeds, so a field added later starts clean', async () => {
      renderForm(storedSettings());
      type('custom-fields-label-en', '');
      click('subject-identification-save');
      type('custom-fields-label-en', 'Mouse');
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      click('custom-fields-add-field');
      expect(screen.queryByTestId('custom-field-1-label-error')).toBeNull();
    });
  });

  describe('a stored definition', () => {
    it('should save an edit without asking for confirmation', async () => {
      renderForm(storedSettings());
      type('custom-field-0-label-fr', "ID de l'animal");
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      expect(screen.queryByTestId('subject-identification-confirm-dialog')).toBeNull();
      expect(lastPutBody()).toMatchObject({
        customFields: { fields: [{ label: { en: 'Animal ID', fr: "ID de l'animal" } }] }
      });
    });

    it('should save a removed definition as null', async () => {
      renderForm(storedSettings());
      click('custom-fields-remove');
      click('subject-identification-save');
      await waitFor(() => {
        expect(lastPutBody()).toStrictEqual({
          customFields: null,
          expectedIsCustomFieldsLocked: false,
          offeredMethods: BUILT_IN_METHODS
        });
      });
    });

    // A refetch can show the lock after the fields were reordered; the server must still be told the
    // draft was read unlocked, or it would accept the reorder.
    it('should send the lock the fields were read under, even once a refetch shows them locked', async () => {
      const { rerenderWith } = renderForm(storedSettings());
      rerenderWith(storedSettings({ isCustomFieldsLocked: true }));
      click('subject-identification-save');
      await waitFor(() => expect(lastPutBody()).toMatchObject({ expectedIsCustomFieldsLocked: false }));
    });

    // A first definition saved beside a `cf_` subject that no stored definition derived comes back
    // locked, and the next save would be refused as a conflict if it still claimed the old lock.
    it('should send the lock its last save came back with, so the next save is not refused', async () => {
      mockAxios.put.mockResolvedValueOnce({ data: storedSettings({ isCustomFieldsLocked: true }) });
      renderForm(storedSettings());
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      click('subject-identification-save');
      await waitFor(() => expect(mockAxios.put).toHaveBeenCalledTimes(2));
      expect(lastPutBody()).toMatchObject({ expectedIsCustomFieldsLocked: true });
    });

    // The list was still editable while the save was in flight, and the lock that came back holds for
    // the list sent, not for one changed since.
    it('should keep the lock a field list was read under when the list changed while its save was in flight', async () => {
      const inFlight = Promise.withResolvers<{ data: SubjectIdentificationSettings }>();
      mockAxios.put.mockReturnValueOnce(inFlight.promise);
      renderForm(storedSettings());
      click('subject-identification-save');
      click('custom-fields-add-field');
      inFlight.resolve({ data: storedSettings({ isCustomFieldsLocked: true }) });
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      type('custom-field-1-label-en', 'Cage');
      type('custom-field-1-pattern', '[0-9]+');
      click('subject-identification-save');
      await waitFor(() => expect(mockAxios.put).toHaveBeenCalledTimes(2));
      expect(lastPutBody()).toMatchObject({ expectedIsCustomFieldsLocked: false });
    });

    it('should not offer a second save while one is in flight', async () => {
      // A save that never settles holds the form in flight for the whole test.
      mockAxios.put.mockReturnValue(Promise.race([]));
      renderForm(storedSettings());
      click('subject-identification-save');
      await waitFor(() => {
        expect(screen.getByTestId<HTMLButtonElement>('subject-identification-save').disabled).toBe(true);
      });
    });
  });

  it('should list its sections by their translated label, as every settings tab orders its items', () => {
    renderForm(storedSettings());
    const titles = screen.getAllByRole('heading', {
      name: /^(Custom Identifying Fields|Offered Methods|Subject Names)$/
    });
    expect(titles.map((title) => title.textContent)).toStrictEqual([
      'Custom Identifying Fields',
      'Offered Methods',
      'Subject Names'
    ]);
  });

  describe('offered methods', () => {
    it('should offer custom fields only once a definition is drafted, since only defined fields can be offered', () => {
      renderForm(unsetSettings);
      expect(screen.getByTestId<HTMLButtonElement>('offered-method-CUSTOM_FIELDS').disabled).toBe(true);
      defineOneField();
      expect(screen.getByTestId<HTMLButtonElement>('offered-method-CUSTOM_FIELDS').disabled).toBe(false);
    });

    it("should label custom fields with the drafted method's label", () => {
      renderForm(storedSettings());
      expect(screen.getByTestId('offered-methods').textContent).toContain('Animal information');
    });

    it('should list the methods by their translated label, as every settings tab orders its items', () => {
      renderForm(storedSettings());
      const labels = within(screen.getByTestId('offered-methods')).getAllByText(
        /^(Animal information|Custom Identifier|Personal Information)$/
      );
      expect(labels.map((label) => label.textContent)).toStrictEqual([
        'Animal information',
        'Custom Identifier',
        'Personal Information'
      ]);
    });

    it('should send the ticked methods, with no confirmation when none is turned off', async () => {
      renderForm(storedSettings());
      click('offered-method-CUSTOM_FIELDS');
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      expect(lastPutBody()).toMatchObject({ offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO', 'CUSTOM_FIELDS'] });
    });

    it('should require at least one method, or no subject could be identified', () => {
      renderForm(storedSettings());
      click('offered-method-CUSTOM_ID');
      click('offered-method-PERSONAL_INFO');
      click('subject-identification-save');
      expect(screen.getByTestId('offered-methods-error')).toBeTruthy();
      expect(mockAxios.put).not.toHaveBeenCalled();
    });

    it('should show how many subjects a method identifies before turning it off, and save it once confirmed', async () => {
      renderForm(storedSettings());
      click('offered-method-PERSONAL_INFO');
      click('subject-identification-save');
      await waitFor(() => {
        expect(screen.getByTestId('turn-off-count-PERSONAL_INFO').textContent).toBe('Personal Information: 7 subjects');
      });
      expect(mockAxios.get).toHaveBeenCalledWith('/v1/subjects/identification/counts');
      expect(mockAxios.put).not.toHaveBeenCalled();
      click('subject-identification-confirm-save');
      await waitFor(() => expect(lastPutBody()).toMatchObject({ offeredMethods: ['CUSTOM_ID'] }));
    });

    it('should stop offering custom fields when their definition is removed', async () => {
      renderForm(storedSettings({ offeredMethods: ['CUSTOM_ID', 'CUSTOM_FIELDS'] }));
      click('custom-fields-remove');
      click('subject-identification-save');
      expect(screen.getByTestId('turn-off-count-CUSTOM_FIELDS')).toBeTruthy();
      click('subject-identification-confirm-save');
      await waitFor(() => {
        expect(lastPutBody()).toStrictEqual({
          customFields: null,
          expectedIsCustomFieldsLocked: false,
          offeredMethods: ['CUSTOM_ID']
        });
      });
    });
  });

  describe('the saving of names', () => {
    const confirmButton = () => screen.getByTestId<HTMLButtonElement>('subject-identification-confirm-save');

    const turnOff = (savedNames: Promise<{ data: { subjectCount: number } }>) => {
      mockAxios.get.mockReturnValue(savedNames);
      renderForm(storedSettings({ isNameSavingEnabled: true }));
      click('save-subject-names');
      click('subject-identification-save');
    };

    const withSavedNames = (subjectCount: number) => Promise.resolve({ data: { subjectCount } });

    it('should turn on without confirmation, since that deletes nothing', async () => {
      renderForm(storedSettings());
      click('save-subject-names');
      click('subject-identification-save');
      await waitFor(() => expect(lastPutBody()).toMatchObject({ isNameSavingEnabled: true }));
      expect(screen.queryByTestId('subject-identification-confirm-dialog')).toBeNull();
    });

    it('should say how many subjects lose their name before turning off, and delete them only once confirmed', async () => {
      turnOff(withSavedNames(12));
      await waitFor(() => expect(screen.getByTestId('delete-names-count').textContent).toMatch(/: 12$/));
      expect(confirmButton().textContent).toBe('Delete Names and Save');
      expect(mockAxios.put).not.toHaveBeenCalled();
      click('subject-identification-confirm-save');
      await waitFor(() => expect(lastPutBody()).toMatchObject({ isNameSavingEnabled: false }));
    });

    it('should warn that the names cannot be recovered and that backups still contain them', async () => {
      turnOff(withSavedNames(12));
      await waitFor(() => expect(confirmButton().disabled).toBe(false));
      const warning = screen.getByTestId('delete-names-warning').textContent;
      expect(warning).toContain('Turning this setting back on does not bring them back.');
      expect(warning).toContain('Existing backups of the database still contain them.');
    });

    it('should not raise an alarm when no subject has a name saved', async () => {
      turnOff(withSavedNames(0));
      await waitFor(() => expect(screen.getByTestId('no-names-to-delete')).toBeTruthy());
      expect(screen.queryByTestId('delete-names-warning')).toBeNull();
      expect(confirmButton().textContent).toBe('Save');
    });

    it('should not be confirmed before the number of names is known, so nobody deletes them unaware', () => {
      turnOff(Promise.race([]));
      expect(screen.getByText('Counting the subjects with a saved name…')).toBeTruthy();
      expect(confirmButton().disabled).toBe(true);
    });

    it('should not be confirmed when the number of names cannot be read, and say so', async () => {
      turnOff(Promise.reject(new Error('Network Error')));
      await waitFor(() => expect(screen.getByTestId('delete-names-count-failed')).toBeTruthy());
      expect(confirmButton().disabled).toBe(true);
    });

    it.each([0, 12])(
      'should send the number of names confirmed (%i), which the server checks',
      async (subjectCount) => {
        turnOff(withSavedNames(subjectCount));
        await waitFor(() => expect(confirmButton().disabled).toBe(false));
        click('subject-identification-confirm-save');
        await waitFor(() => expect(lastPutBody()).toMatchObject({ expectedSavedNameCount: subjectCount }));
      }
    );

    it('should ask again with the new number when a name was saved after the administrator was told there was none', async () => {
      turnOff(withSavedNames(0));
      await waitFor(() => expect(confirmButton().disabled).toBe(false));
      mockAxios.put.mockRejectedValueOnce(responseError(412));
      mockAxios.get.mockReturnValue(withSavedNames(1));
      click('subject-identification-confirm-save');
      await waitFor(() => expect(screen.getByTestId('delete-names-count').textContent).toMatch(/: 1$/));
      expect(lastNotification()?.type).toBe('warning');
      click('subject-identification-confirm-save');
      await waitFor(() => expect(mockAxios.put).toHaveBeenCalledTimes(2));
      expect(lastPutBody()).toMatchObject({ expectedSavedNameCount: 1, isNameSavingEnabled: false });
    });

    // The other warnings in the dialog are read from the form, which must still be what was confirmed.
    it('should hold the dialog open until the save is settled, so nothing behind it changes meanwhile', async () => {
      const inFlight = Promise.withResolvers<{ data: SubjectIdentificationSettings }>();
      mockAxios.put.mockReturnValueOnce(inFlight.promise);
      turnOff(withSavedNames(12));
      await waitFor(() => expect(confirmButton().disabled).toBe(false));
      click('subject-identification-confirm-save');
      await waitFor(() => expect(confirmButton().disabled).toBe(true));
      fireEvent.keyDown(screen.getByTestId('subject-identification-confirm-dialog'), { key: 'Escape' });
      expect(screen.getByTestId<HTMLButtonElement>('subject-identification-cancel-save').disabled).toBe(true);
      inFlight.resolve({ data: storedSettings() });
      await waitFor(() => expect(screen.queryByTestId('subject-identification-confirm-dialog')).toBeNull());
      expect(lastNotification()?.type).toBe('success');
    });

    it('should close the dialog when the save fails for another reason, keeping the choice in the form', async () => {
      turnOff(withSavedNames(12));
      await waitFor(() => expect(confirmButton().disabled).toBe(false));
      mockAxios.put.mockRejectedValueOnce(new Error('Network Error'));
      click('subject-identification-confirm-save');
      await waitFor(() => expect(screen.queryByTestId('subject-identification-confirm-dialog')).toBeNull());
      expect(screen.getByTestId('save-subject-names').getAttribute('aria-checked')).toBe('false');
    });

    it('should count again when the dialog is opened again, since names may have been saved meanwhile', async () => {
      turnOff(withSavedNames(0));
      await waitFor(() => expect(confirmButton().disabled).toBe(false));
      click('subject-identification-cancel-save');
      mockAxios.get.mockReturnValue(Promise.race([]));
      click('subject-identification-save');
      expect(screen.queryByTestId('no-names-to-delete')).toBeNull();
      expect(confirmButton().disabled).toBe(true);
    });

    it('should keep a change made while its save is in flight, rather than drop it and report success', async () => {
      const inFlight = Promise.withResolvers<{ data: SubjectIdentificationSettings }>();
      mockAxios.put.mockReturnValueOnce(inFlight.promise);
      const { rerenderWith } = renderForm(storedSettings());
      click('save-subject-names');
      click('subject-identification-save');
      await waitFor(() => {
        expect(screen.getByTestId<HTMLButtonElement>('subject-identification-save').disabled).toBe(true);
      });
      click('save-subject-names');
      rerenderWith(storedSettings({ isNameSavingEnabled: true }));
      inFlight.resolve({ data: storedSettings({ isNameSavingEnabled: true }) });
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      expect(screen.getByTestId('save-subject-names').getAttribute('aria-checked')).toBe('false');
    });

    it('should delete nothing when the confirmation is cancelled', async () => {
      turnOff(withSavedNames(12));
      await waitFor(() => expect(confirmButton().disabled).toBe(false));
      click('subject-identification-cancel-save');
      expect(mockAxios.put).not.toHaveBeenCalled();
    });

    it.each([
      { change: 'turned on', isNameSavingEnabled: true },
      { change: 'turned off', isNameSavingEnabled: false }
    ])(
      'should follow a setting another administrator $change, not send it back reversed with another change',
      async ({ isNameSavingEnabled }) => {
        const { rerenderWith } = renderForm(storedSettings({ isNameSavingEnabled: !isNameSavingEnabled }));
        rerenderWith(storedSettings({ isNameSavingEnabled }));
        expect(screen.getByTestId('save-subject-names').getAttribute('aria-checked')).toBe(String(isNameSavingEnabled));
        type('custom-field-0-label-fr', "ID de l'animal");
        click('subject-identification-save');
        await waitFor(() => expect(lastNotification()?.type).toBe('success'));
        expect(lastPutBody()).not.toHaveProperty('isNameSavingEnabled');
      }
    );

    it('should follow the settings again once its own change is saved, so a later save does not repeat it', async () => {
      const { rerenderWith } = renderForm(storedSettings());
      click('save-subject-names');
      click('subject-identification-save');
      await waitFor(() => expect(lastPutBody()).toMatchObject({ isNameSavingEnabled: true }));
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      rerenderWith(storedSettings({ isNameSavingEnabled: true }));
      rerenderWith(storedSettings({ isNameSavingEnabled: false }));
      click('subject-identification-save');
      await waitFor(() => expect(mockAxios.put).toHaveBeenCalledTimes(2));
      expect(lastPutBody()).not.toHaveProperty('isNameSavingEnabled');
    });

    // Kept as a choice, it would turn saving back on after someone else turned it off.
    it('should forget a change that is undone, so it cannot undo what another administrator stores next', async () => {
      const { rerenderWith } = renderForm(storedSettings({ isNameSavingEnabled: true }));
      click('save-subject-names');
      click('save-subject-names');
      rerenderWith(storedSettings({ isNameSavingEnabled: false }));
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      expect(lastPutBody()).not.toHaveProperty('isNameSavingEnabled');
    });
  });

  describe('a save whose answer is lost', () => {
    let isSettingsReadable: boolean;
    let queryClient: QueryClient;
    let stored: SubjectIdentificationSettings;

    const checkbox = () => screen.getByTestId('save-subject-names').getAttribute('aria-checked');

    const saveWithoutAnswer = async (error: Error = new AxiosError('Network Error')) => {
      mockAxios.put.mockRejectedValueOnce(error);
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('error'));
      await waitFor(() => {
        expect(screen.getByTestId<HTMLButtonElement>('subject-identification-save').disabled).toBe(false);
      });
    };

    const expectNamesToBeConfirmedAndTurnedOff = async () => {
      await waitFor(() => {
        expect(screen.getByTestId<HTMLButtonElement>('subject-identification-confirm-save').disabled).toBe(false);
      });
      click('subject-identification-confirm-save');
      await waitFor(() => expect(lastPutBody()).toMatchObject({ isNameSavingEnabled: false }));
    };

    beforeEach(async () => {
      isSettingsReadable = true;
      stored = storedSettings();
      mockAxios.get.mockImplementation((url: string) => {
        if (url === '/v1/subjects/identification/saved-names') {
          return Promise.resolve({ data: { subjectCount: 1 } });
        } else if (url === '/v1/subjects/identification/counts') {
          return Promise.resolve({ data: { CUSTOM_FIELDS: 0, CUSTOM_ID: 4, PERSONAL_INFO: 7 } });
        }
        return isSettingsReadable ? Promise.resolve({ data: stored }) : Promise.reject(new AxiosError('Network Error'));
      });
      // The app's client throws query errors to the error boundary by default.
      queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: true } } });
      await queryClient.prefetchQuery(subjectIdentificationSettingsQueryOptions());
      render(
        <QueryClientProvider client={queryClient}>
          <SubjectIdentificationTab />
        </QueryClientProvider>
      );
    });

    afterEach(() => {
      onlineManager.setOnline(true);
    });

    it.each([
      ['no answer', new AxiosError('Network Error')],
      ['a gateway error', responseError(504)],
      ['an answer that cannot be read', new Error('Invalid settings')]
    ])('should send turning saving off after turning it on got %s, not take it for no change', async (_, error) => {
      click('save-subject-names');
      await saveWithoutAnswer(error);
      expect(lastNotification()?.message).toMatch(/^It is not known whether your changes were saved/);
      stored = { ...stored, isNameSavingEnabled: true };
      click('save-subject-names');
      expect(checkbox()).toBe('false');
      click('subject-identification-save');
      await expectNamesToBeConfirmedAndTurnedOff();
    });

    it('should drop a choice that is undone after the server refused it, since nothing was stored', async () => {
      click('save-subject-names');
      await saveWithoutAnswer(responseError(400));
      expect(lastNotification()?.message).toMatch(/^Your changes were not saved/);
      click('save-subject-names');
      mockAxios.get.mockClear();
      click('subject-identification-save');
      await waitFor(() => expect(mockAxios.put).toHaveBeenCalledTimes(2));
      expect(lastPutBody()).not.toHaveProperty('isNameSavingEnabled');
      expect(mockAxios.get).not.toHaveBeenCalled();
    });

    it('should drop an undone choice when the lost save made none, so it cannot undo what someone else stores', async () => {
      type('custom-field-0-label-fr', "ID de l'animal");
      await saveWithoutAnswer();
      click('save-subject-names');
      click('save-subject-names');
      stored = { ...stored, isNameSavingEnabled: true };
      click('subject-identification-save');
      await waitFor(() => expect(mockAxios.put).toHaveBeenCalledTimes(2));
      expect(lastPutBody()).not.toHaveProperty('isNameSavingEnabled');
    });

    it('should say so when the settings read again are not valid, which no request reports', async () => {
      await saveWithoutAnswer();
      mockAxios.get.mockResolvedValueOnce({ data: {} });
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.message).toMatch(/^The saved settings could not be read/));
      expect(mockAxios.put).toHaveBeenCalledOnce();
    });

    it('should send it even when the settings read again do not show the save yet, since it may still be running', async () => {
      click('save-subject-names');
      await saveWithoutAnswer();
      click('save-subject-names');
      click('subject-identification-save');
      await expectNamesToBeConfirmedAndTurnedOff();
    });

    it('should warn of what a save changes in the settings as they are now, not as they were read before', async () => {
      click('offered-method-CUSTOM_FIELDS');
      await saveWithoutAnswer();
      stored = { ...stored, offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO', 'CUSTOM_FIELDS'] };
      click('offered-method-CUSTOM_FIELDS');
      click('subject-identification-save');
      await waitFor(() => expect(screen.getByTestId('turn-off-count-CUSTOM_FIELDS')).toBeTruthy());
      expect(mockAxios.put).toHaveBeenCalledOnce();
    });

    it('should not accept a read that began before the save as the settings there are now', async () => {
      const staleRead = Promise.withResolvers<{ data: SubjectIdentificationSettings }>();
      mockAxios.get.mockReturnValueOnce(staleRead.promise);
      void queryClient.refetchQueries(subjectIdentificationSettingsQueryOptions());
      click('offered-method-CUSTOM_FIELDS');
      await saveWithoutAnswer();
      stored = { ...stored, offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO', 'CUSTOM_FIELDS'] };
      click('offered-method-CUSTOM_FIELDS');
      click('subject-identification-save');
      staleRead.resolve({ data: storedSettings() });
      await waitFor(() => expect(screen.getByTestId('turn-off-count-CUSTOM_FIELDS')).toBeTruthy());
    });

    it.each([true, false])(
      'should save nothing and keep the choice when the settings cannot be read (online: %s), until they can',
      async (isOnline) => {
        click('save-subject-names');
        await saveWithoutAnswer();
        click('save-subject-names');
        isSettingsReadable = false;
        onlineManager.setOnline(isOnline);
        click('subject-identification-save');
        expect(screen.getByTestId<HTMLButtonElement>('subject-identification-save').disabled).toBe(true);
        await waitFor(() => {
          expect(screen.getByTestId<HTMLButtonElement>('subject-identification-save').disabled).toBe(false);
        });
        expect(checkbox()).toBe('false');
        expect(mockAxios.put).toHaveBeenCalledOnce();

        isSettingsReadable = true;
        onlineManager.setOnline(true);
        click('subject-identification-save');
        await expectNamesToBeConfirmedAndTurnedOff();
      }
    );

    it('should hold the form as it is while the settings are read, so nothing unseen is saved', async () => {
      click('save-subject-names');
      await saveWithoutAnswer();
      mockAxios.get.mockReturnValueOnce(Promise.race([]));
      click('subject-identification-save');
      expect(screen.getByTestId('save-subject-names').closest('fieldset')?.disabled).toBe(true);
    });

    it('should compare with what is stored again once a save succeeds', async () => {
      click('save-subject-names');
      await saveWithoutAnswer();
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('success'));
      await waitFor(() => {
        expect(screen.getByTestId<HTMLButtonElement>('subject-identification-save').disabled).toBe(false);
      });
      click('subject-identification-save');
      await waitFor(() => expect(mockAxios.put).toHaveBeenCalledTimes(3));
      expect(lastPutBody()).not.toHaveProperty('isNameSavingEnabled');
    });
  });

  describe('a failed save', () => {
    it('should say the changes were not saved and keep them', async () => {
      mockAxios.put.mockRejectedValue(new Error('Network Error'));
      renderForm(storedSettings());
      type('custom-field-0-label-en', 'Mouse ID');
      click('subject-identification-save');
      await waitFor(() => expect(lastNotification()?.type).toBe('error'));
      expect(screen.getByTestId<HTMLInputElement>('custom-field-0-label-en').value).toBe('Mouse ID');
    });

    // A conflict means a subject was identified with the fields after the page loaded, so the field
    // list in the draft can never be saved and the lock must now show.
    it('should reload the saved definition when the fields locked while they were being edited', async () => {
      mockAxios.put.mockRejectedValue(responseError(409));
      mockAxios.get.mockResolvedValue({ data: storedSettings({ isCustomFieldsLocked: true }) });
      renderForm(storedSettings());
      click('custom-fields-add-field');
      type('custom-field-1-label-en', 'Cage');
      type('custom-field-1-pattern', '[0-9]+');
      click('subject-identification-save');
      await waitFor(() => expect(screen.queryByTestId('custom-field-1')).toBeNull());
      expect(mockAxios.get).toHaveBeenCalledWith('/v1/subjects/identification/settings');
      expect(lastNotification()?.type).toBe('error');
    });
  });
});
