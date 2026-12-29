import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { unilingualFormInstrument } from '@opendatacapture/instrument-stubs/forms';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/_app/upload/$instrumentId';
import { GroupAccessDeniedError } from '@/utils/group-access';
import { UploadError } from '@/utils/upload';

import '@/services/i18n';

type StoreUser = {
  ability: {
    can: (action: string, subject: string) => boolean;
    rulesFor: (action: string, subject: string) => { conditions?: object }[];
  };
  groups: { id: string; name: string }[];
  username: string;
};

const mocks = vi.hoisted(() => ({
  createUploadTemplateCSV: vi.fn(),
  download: vi.fn(),
  findDuplicates: vi.fn(),
  findRepeatedRowIndexes: vi.fn<() => number[]>(),
  instrument: null as null | object,
  locationState: {} as { [key: string]: unknown },
  mutateAsync: vi.fn(),
  navigate: vi.fn<(options: { state?: { [key: string]: unknown }; to: string }) => void>(),
  processInstrumentCSV: vi.fn(),
  reformatInstrumentData: vi.fn(),
  store: {
    currentGroup: null as null | { id: string; name: string },
    currentUser: null as null | StoreUser
  },
  useInstrument: vi.fn(),
  useUsersQuery: vi.fn()
}));

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  createFileRoute: () => {
    return (options: object) => ({
      options,
      useNavigate: () => mocks.navigate,
      useParams: () => ({ instrumentId: 'instrument-1' })
    });
  },
  useLocation: () => ({ state: mocks.locationState })
}));
vi.mock('@douglasneuroinformatics/libui/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@douglasneuroinformatics/libui/hooks')>()),
  useDownload: () => mocks.download
}));
vi.mock('@/hooks/useInstrument', () => ({
  useInstrument: (id: string) => {
    mocks.useInstrument(id);
    return mocks.instrument;
  }
}));
vi.mock('@/hooks/useFindUploadDuplicatesMutation', () => ({
  useFindUploadDuplicatesMutation: () => ({ mutateAsync: mocks.findDuplicates })
}));
vi.mock('@/hooks/useUploadInstrumentRecordsMutation', () => ({
  useUploadInstrumentRecordsMutation: () => ({ mutateAsync: mocks.mutateAsync })
}));
vi.mock('@/hooks/useUsersQuery', () => ({
  useUsersQuery: (options: unknown) => {
    mocks.useUsersQuery(options);
    return { data: [{ username: 'alice' }, { username: 'bob' }] };
  }
}));
vi.mock('@/store', () => ({
  useAppStore: Object.assign((selector: (store: typeof mocks.store) => unknown) => selector(mocks.store), {
    getState: () => mocks.store
  })
}));
vi.mock('@/utils/upload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/upload')>()),
  createUploadTemplateCSV: mocks.createUploadTemplateCSV,
  findRepeatedRowIndexes: mocks.findRepeatedRowIndexes,
  processInstrumentCSV: mocks.processInstrumentCSV,
  reformatInstrumentData: mocks.reformatInstrumentData
}));

const instrument = unilingualFormInstrument.instance;
const group = { id: 'group-1', name: 'Group One' };
const csvFile = new File(['subjectID,date\n'], 'records.csv', { type: 'text/csv' });
const uploadError = new UploadError({ en: 'Column favoriteNumber is missing' });

const renderPage = () => {
  const Component = Route.options.component!;
  return render(<Component />);
};

const chooseFile = async () => {
  fireEvent.change(screen.getByTestId('dropzone').querySelector('input')!, { target: { files: [csvFile] } });
  await screen.findByText('records.csv');
};

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

/** Opens a select from the keyboard, since happy-dom dispatches no pointer capture. */
const choose = (select: 'group' | 'username', option: string) => {
  const triggers = screen.getAllByRole('combobox');
  fireEvent.keyDown(select === 'group' ? triggers[0]! : triggers.at(-1)!, { key: 'Enter' });
  fireEvent.click(screen.getByRole('option', { name: option }));
};

/** The page logs what it reports, which the test output does not need. */
const muteConsole = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

const errorHeading = (title: string) => screen.findByRole('heading', { name: title });

const noop = () => undefined;

describe('Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useNotificationsStore.setState({ notifications: [] });
    mocks.instrument = instrument;
    mocks.locationState = {};
    mocks.navigate.mockImplementation(({ state }) => {
      mocks.locationState = state ?? {};
    });
    mocks.store.currentGroup = group;
    mocks.store.currentUser = {
      ability: { can: () => false, rulesFor: () => [{}] },
      groups: [group, { id: 'group-2', name: 'Group Two' }],
      username: 'jane'
    };
    mocks.processInstrumentCSV.mockResolvedValue([{ subjectID: 'S1' }]);
    mocks.reformatInstrumentData.mockReturnValue({ instrumentId: instrument.id, records: [{}] });
    mocks.mutateAsync.mockResolvedValue(undefined);
    mocks.findRepeatedRowIndexes.mockReturnValue([]);
    mocks.findDuplicates.mockResolvedValue({ existingRowIndexes: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('when a file is refused', () => {
    const failUpload = async () => {
      mocks.processInstrumentCSV.mockRejectedValue(uploadError);
      muteConsole();
      const view = renderPage();
      await chooseFile();
      submit();
      await errorHeading('Request Failed');
      return view;
    };

    it('should show why instead of the upload form, and upload nothing', async () => {
      await failUpload();
      expect(screen.getByText('Column favoriteNumber is missing')).toBeTruthy();
      expect(screen.queryByTestId('dropzone')).toBeNull();
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should keep the error out of the address and the browser history, since it can quote an answer', async () => {
      await failUpload();
      expect(mocks.navigate.mock.calls).toStrictEqual([
        [{ state: { uploadErrorId: expect.stringMatching(/^[\d-]+$/) }, to: '.' }]
      ]);
    });

    it('should download the serialized error as a report', async () => {
      await failUpload();
      fireEvent.click(screen.getByRole('button', { name: 'Error Report' }));
      expect(mocks.download).toHaveBeenCalledWith('error.json', expect.stringContaining('"Request Failed"'));
    });

    it('should leave the error when trying again', async () => {
      await failUpload();
      fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
      expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '.' });
    });

    it('should return to the form with the file still chosen when the user goes back', async () => {
      const { rerender } = await failUpload();
      mocks.locationState = {};
      const Component = Route.options.component!;
      rerender(<Component />);
      expect(screen.getByText('records.csv')).toBeTruthy();
    });

    it('should show and download the error of the attempt the user goes back to, not of the latest one', async () => {
      const { rerender } = await failUpload();
      const firstAttempt = mocks.locationState;
      const Component = Route.options.component!;
      mocks.locationState = {};
      rerender(<Component />);
      mocks.processInstrumentCSV.mockRejectedValue(new UploadError({ en: 'A second problem' }));
      submit();
      await screen.findByText('A second problem');

      mocks.locationState = firstAttempt;
      rerender(<Component />);
      expect(screen.getByText('Column favoriteNumber is missing')).toBeTruthy();
      expect(screen.queryByText('A second problem')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Error Report' }));
      expect(mocks.download).toHaveBeenCalledWith('error.json', expect.stringContaining('favoriteNumber'));
    });

    it('should not show a later error in the entry of an attempt from before a reload', async () => {
      const { unmount } = await failUpload();
      const attemptBeforeReload = mocks.locationState;
      unmount();
      mocks.locationState = {};
      const { rerender } = await failUpload();
      mocks.locationState = attemptBeforeReload;
      const Component = Route.options.component!;
      rerender(<Component />);
      expect(screen.getByTestId('dropzone')).toBeTruthy();
    });
  });

  it('should show the form after a reload of the page that showed an error, which is not kept', () => {
    mocks.locationState = { uploadErrorId: '1-2-3-4' };
    renderPage();
    expect(screen.getByTestId('dropzone')).toBeTruthy();
  });

  it('should load the instrument named by the route parameter', () => {
    renderPage();
    expect(mocks.useInstrument).toHaveBeenCalledWith('instrument-1');
  });

  it('should render nothing until the instrument has loaded', () => {
    mocks.instrument = null;
    const { container } = renderPage();
    expect(container.innerHTML).toBe('');
  });

  it('should name the instrument in the page heading', () => {
    renderPage();
    expect(screen.getByText('Upload Data for Unilingual Form')).toBeTruthy();
  });

  it('should keep submit disabled until a file has been chosen', async () => {
    renderPage();
    expect(screen.getByRole('button', { name: 'Submit' }).hasAttribute('disabled')).toBe(true);
    await chooseFile();
    expect(screen.getByRole('button', { name: 'Submit' }).hasAttribute('disabled')).toBe(false);
  });

  it('should upload the processed records under the current group and user', async () => {
    renderPage();
    await chooseFile();
    submit();
    await waitFor(() => {
      expect(mocks.mutateAsync).toHaveBeenCalledWith(mocks.reformatInstrumentData.mock.results[0]!.value);
    });
    expect(mocks.processInstrumentCSV).toHaveBeenCalledWith(csvFile, instrument);
    expect(mocks.reformatInstrumentData).toHaveBeenCalledWith({
      currentGroup: group,
      currentUsername: 'jane',
      data: [{ subjectID: 'S1' }],
      instrument
    });
  });

  it('should clear the chosen file once the upload succeeds, so it cannot be submitted twice', async () => {
    renderPage();
    await chooseFile();
    submit();
    await waitFor(() => expect(screen.queryByText('records.csv')).toBeNull());
    expect(screen.getByRole('button', { name: 'Submit' }).hasAttribute('disabled')).toBe(true);
  });

  it('should show a spinner in place of the form while the upload is in flight', async () => {
    mocks.mutateAsync.mockReturnValue(new Promise(noop));
    renderPage();
    await chooseFile();
    submit();
    expect(await screen.findByText('Uploading Data…')).toBeTruthy();
    expect(screen.queryByTestId('dropzone')).toBeNull();
  });

  it('should warn that a very large upload will take a while', async () => {
    mocks.reformatInstrumentData.mockReturnValue({ records: Array.from({ length: 1001 }, () => ({})) });
    renderPage();
    await chooseFile();
    submit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(useNotificationsStore.getState().notifications).toMatchObject([
      { message: 'Uploading a large number of entries…', type: 'info' }
    ]);
  });

  it('should not warn about an upload of ordinary size', async () => {
    renderPage();
    await chooseFile();
    submit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(useNotificationsStore.getState().notifications).toEqual([]);
  });

  it('should attribute the records to the username chosen in the select', async () => {
    renderPage();
    choose('username', 'bob');
    await chooseFile();
    submit();
    await waitFor(() => {
      expect(mocks.reformatInstrumentData).toHaveBeenCalledWith(expect.objectContaining({ currentUsername: 'bob' }));
    });
  });

  it('should attribute the records to no user when N/A is chosen', async () => {
    renderPage();
    choose('username', 'N/A');
    await chooseFile();
    submit();
    await waitFor(() => expect(mocks.reformatInstrumentData).toHaveBeenCalled());
    expect(mocks.reformatInstrumentData.mock.lastCall?.[0]).toMatchObject({ currentUsername: undefined });
  });

  it('should attribute the records to no user when nobody is signed in', async () => {
    mocks.store.currentUser = null;
    renderPage();
    await chooseFile();
    submit();
    await waitFor(() => expect(mocks.reformatInstrumentData).toHaveBeenCalled());
    expect(mocks.reformatInstrumentData.mock.lastCall?.[0]).toMatchObject({ currentUsername: undefined });
  });

  it('should list the users of the current group, plus N/A, as candidates', () => {
    renderPage();
    fireEvent.keyDown(screen.getAllByRole('combobox').at(-1)!, { key: 'Enter' });
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['alice', 'bob', 'N/A']);
    expect(mocks.useUsersQuery).toHaveBeenCalledWith({ params: { groupId: 'group-1' } });
  });

  it('should query users without a group filter when no group is selected', () => {
    mocks.store.currentGroup = null;
    renderPage();
    expect(mocks.useUsersQuery).toHaveBeenCalledWith({ params: { groupId: undefined } });
  });

  it('should hide the group filter from a user who belongs to no group', () => {
    mocks.store.currentUser!.groups = [];
    renderPage();
    expect(screen.queryByText('Filter users by group.')).toBeNull();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
  });

  it('should hide the group filter when nobody is signed in', () => {
    mocks.store.currentUser = null;
    renderPage();
    expect(screen.queryByText('Filter users by group.')).toBeNull();
  });

  it('should requery users for the chosen group and drop a username picked from the previous one', async () => {
    renderPage();
    choose('username', 'bob');
    choose('group', 'Group Two');
    expect(mocks.useUsersQuery).toHaveBeenLastCalledWith({ params: { groupId: 'group-2' } });
    await chooseFile();
    submit();
    await waitFor(() => {
      expect(mocks.reformatInstrumentData).toHaveBeenCalledWith(expect.objectContaining({ currentUsername: 'jane' }));
    });
  });

  it('should report an unexpected upload failure without a description', async () => {
    mocks.mutateAsync.mockRejectedValue(new Error('Network Error'));
    muteConsole();
    const { container } = renderPage();
    await chooseFile();
    submit();
    await errorHeading('Request Failed');
    expect(container.querySelector('p')).toBeNull();
  });

  it('should download a template CSV for the instrument', () => {
    mocks.createUploadTemplateCSV.mockReturnValue({ content: 'subjectID,date', filename: 'template.csv' });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Template' }));
    expect(mocks.createUploadTemplateCSV).toHaveBeenCalledWith(instrument);
    expect(mocks.download).toHaveBeenCalledWith('template.csv', 'subjectID,date');
  });

  it('should report why a template cannot be generated', () => {
    mocks.createUploadTemplateCSV.mockImplementation(() => {
      throw uploadError;
    });
    muteConsole();
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Template' }));
    expect(screen.getByRole('heading', { name: 'Sample Template Download Failed' })).toBeTruthy();
    expect(screen.getByText('Column favoriteNumber is missing')).toBeTruthy();
  });

  it('should report an unexpected template failure without a description', () => {
    mocks.createUploadTemplateCSV.mockImplementation(() => {
      throw new TypeError('Unsupported schema');
    });
    muteConsole();
    const { container } = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Template' }));
    expect(screen.getByRole('heading', { name: 'Sample Template Download Failed' })).toBeTruthy();
    expect(container.querySelector('p')).toBeNull();
  });

  it('should open the upload guide in a new window', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(open).toHaveBeenCalledWith('https://opendatacapture.org/en/docs/guides/how-to-upload-data/');
  });

  describe('duplicate rows', () => {
    const rows = ['M001', 'M002', 'M003'].map((subjectId) => ({ data: {}, date: new Date(), subjectId }));
    const upload = { groupId: group.id, instrumentId: instrument.id, records: rows, username: 'jane' };

    const allowReadingRecords = () => {
      mocks.store.currentUser!.ability.can = (action, subject) => {
        return action === 'read' && subject === 'InstrumentRecord';
      };
    };

    const submitFile = async () => {
      renderPage();
      await chooseFile();
      submit();
    };

    const openDialog = async ({ existing = [] as number[], repeated = [] as number[] } = {}) => {
      allowReadingRecords();
      mocks.findDuplicates.mockResolvedValue({ existingRowIndexes: existing });
      mocks.findRepeatedRowIndexes.mockReturnValue(repeated);
      await submitFile();
      return screen.findByTestId('duplicate-rows-dialog');
    };

    beforeEach(() => {
      mocks.reformatInstrumentData.mockReturnValue(upload);
    });

    it('should compare the rows with the stored records of their group when the user can read records', async () => {
      allowReadingRecords();
      await submitFile();
      await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith(upload));
      expect(mocks.findDuplicates).toHaveBeenCalledWith({
        groupId: group.id,
        instrumentId: instrument.id,
        records: rows
      });
    });

    it('should skip the comparison for a user who cannot read records, since the API holds nothing they may compare with', async () => {
      await submitFile();
      await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith(upload));
      expect(mocks.findDuplicates).not.toHaveBeenCalled();
    });

    it('should tell a user who cannot read records that only repeats within the file are found', () => {
      renderPage();
      expect(screen.getByTestId('duplicate-check-notice')).toBeTruthy();
    });

    it('should not show that notice to a user whose rows are compared with stored records', () => {
      allowReadingRecords();
      renderPage();
      expect(screen.queryByTestId('duplicate-check-notice')).toBeNull();
    });

    it('should hold the upload and list, by CSV row number, the rows already stored and those repeated in the file', async () => {
      await openDialog({ existing: [0], repeated: [2] });
      expect(screen.getByTestId('existing-rows').textContent).toBe(
        'Rows that match a record already in this group (1): 1'
      );
      expect(screen.getByTestId('repeated-rows').textContent).toBe(
        'Rows that repeat an earlier row of this file (1): 3'
      );
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should warn about repeats within the file even when the rows cannot be compared with stored records', async () => {
      mocks.findRepeatedRowIndexes.mockReturnValue([1]);
      await submitFile();
      expect(await screen.findByTestId('repeated-rows')).toBeTruthy();
      expect(screen.queryByTestId('existing-rows')).toBeNull();
    });

    it('should list only the first rows of a long list, so the dialog stays readable', async () => {
      await openDialog({ existing: Array.from({ length: 12 }, (_, index) => index) });
      expect(screen.getByTestId('existing-rows').textContent).toBe(
        'Rows that match a record already in this group (12): 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, …'
      );
    });

    it('should upload only the rows that are neither stored nor repeated when asked to', async () => {
      await openDialog({ existing: [0], repeated: [2] });
      fireEvent.click(screen.getByRole('button', { name: 'Upload Only New Rows' }));
      await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ ...upload, records: [rows[1]] }));
      expect(screen.queryByTestId('duplicate-rows-dialog')).toBeNull();
    });

    it('should upload every row when asked to, since a repeat can be a genuine second measurement', async () => {
      await openDialog({ existing: [0] });
      fireEvent.click(screen.getByRole('button', { name: 'Upload All Rows' }));
      await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith(upload));
    });

    it('should offer no partial upload when every row is a duplicate', async () => {
      await openDialog({ existing: [0, 1], repeated: [2] });
      expect(screen.getByRole('button', { name: 'Upload Only New Rows' }).hasAttribute('disabled')).toBe(true);
    });

    it('should upload nothing on cancel and keep the file, so it can be corrected and submitted again', async () => {
      await openDialog({ existing: [0] });
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByTestId('duplicate-rows-dialog')).toBeNull());
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
      expect(screen.getByText('records.csv')).toBeTruthy();
    });

    it('should stop to say the rows were not compared when the API could not read the group, rather than upload as though none matched', async () => {
      allowReadingRecords();
      mocks.findDuplicates.mockResolvedValue({ existingRowIndexes: null });
      await submitFile();
      expect(await screen.findByTestId('not-compared-notice')).toBeTruthy();
      expect(screen.queryByTestId('existing-rows')).toBeNull();
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should offer only uploading every row or cancelling when no row is known to be a duplicate', async () => {
      allowReadingRecords();
      mocks.findDuplicates.mockResolvedValue({ existingRowIndexes: null });
      await submitFile();
      await screen.findByTestId('duplicate-rows-dialog');
      expect(screen.queryByRole('button', { name: 'Upload Only New Rows' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Upload All Rows' }));
      await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith(upload));
    });

    it('should drop repeats within the file even when the rows could not be compared with stored records', async () => {
      allowReadingRecords();
      mocks.findDuplicates.mockResolvedValue({ existingRowIndexes: null });
      mocks.findRepeatedRowIndexes.mockReturnValue([2]);
      await submitFile();
      fireEvent.click(await screen.findByRole('button', { name: 'Upload Only New Rows' }));
      await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ ...upload, records: rows.slice(0, 2) }));
    });

    it('should treat dismissing the dialog with Escape as a cancel', async () => {
      const dialog = await openDialog({ existing: [0] });
      fireEvent.keyDown(dialog, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByTestId('duplicate-rows-dialog')).toBeNull());
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should report a failed comparison instead of uploading without it', async () => {
      allowReadingRecords();
      mocks.findDuplicates.mockRejectedValue(new Error('Network Error'));
      muteConsole();
      await submitFile();
      await errorHeading('Request Failed');
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should report a failed upload started from the dialog', async () => {
      mocks.mutateAsync.mockRejectedValue(new Error('Network Error'));
      muteConsole();
      await openDialog({ existing: [0] });
      fireEvent.click(screen.getByRole('button', { name: 'Upload All Rows' }));
      expect(await errorHeading('Request Failed')).toBeTruthy();
    });
  });

  describe('beforeLoad', () => {
    const beforeLoad = Route.options.beforeLoad as () => void;

    it('should let a user who may create records in the current group open the page', () => {
      expect(() => beforeLoad()).not.toThrow();
    });

    it('should deny a user who may create records only in another group the page, before they prepare a file', () => {
      mocks.store.currentUser!.ability.rulesFor = (_action, subject) => {
        return subject === 'InstrumentRecord' ? [{ conditions: { groupId: { in: ['group-2'] } } }] : [{}];
      };
      expect(() => beforeLoad()).toThrow(GroupAccessDeniedError);
    });
  });
});
