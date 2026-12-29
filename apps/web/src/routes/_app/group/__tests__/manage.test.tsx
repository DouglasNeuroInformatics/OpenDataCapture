import type { ReactNode } from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { bilingualFormInstrument } from '@opendatacapture/instrument-stubs/forms';
import type { SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import type { Group } from '@opendatacapture/schemas/group';
import type { CreateSeriesInstrumentResult, TranslatedInstrumentInfo } from '@opendatacapture/schemas/instrument';
import type { SubjectIdentificationMethod } from '@opendatacapture/schemas/subject';
import type { CustomFieldsDefinition } from '@opendatacapture/schemas/subject-identification';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios from 'axios';
import { omit } from 'lodash-es';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { InstrumentPreviewItem } from '@/components/InstrumentPreviewDialog';
import type { RevisionPinnedUpdate, SaveGroupRevisionResult } from '@/hooks/useSaveGroupRevision';
import { Route } from '@/routes/_app/group/manage';
import { GroupAccessDeniedError } from '@/utils/group-access';

import '@/services/i18n';

type DeleteCallbacks = { onSettled: () => void; onSuccess: () => void };

type Loader = (ctx: {
  context: { queryClient: { ensureQueryData: (options: object) => Promise<unknown> } };
}) => Promise<void>;

const mocks = vi.hoisted(() => ({
  createMutateAsync: vi.fn(),
  customFields: null as CustomFieldsDefinition | null,
  deleteMutate: vi.fn(),
  // The group as the API reports it. The page reads this rather than the store's copy, which is
  // decoded from the access token and so lags every write.
  group: null as Group | null,
  instanceAnimation: 'confetti' as SeriesCompletionAnimation,
  instruments: undefined as TranslatedInstrumentInfo[] | undefined,
  isDemo: false,
  offeredMethods: ['CUSTOM_ID', 'PERSONAL_INFO'] as [SubjectIdentificationMethod, ...SubjectIdentificationMethod[]],
  refreshGroup: vi.fn(),
  save: vi.fn<(revision: { data: RevisionPinnedUpdate; groupId: string }) => Promise<SaveGroupRevisionResult>>(),
  store: {
    currentGroup: null as Group | null,
    currentUser: { ability: { rulesFor: (_action: string, _subject: string): { conditions?: object }[] => [{}] } }
  },
  useGroupQuery: vi.fn(),
  useInstrumentInfoQuery: vi.fn(),
  useSaveGroupRevision: vi.fn()
}));

vi.mock('@/hooks/useInstrumentInfoQuery', () => ({ useInstrumentInfoQuery: mocks.useInstrumentInfoQuery }));
vi.mock('@/hooks/useCreateSeriesInstrumentMutation', () => ({
  useCreateSeriesInstrumentMutation: () => ({ isPending: false, mutateAsync: mocks.createMutateAsync })
}));
vi.mock('@/hooks/useDeleteSeriesInstrumentMutation', () => ({
  useDeleteSeriesInstrumentMutation: () => ({ isPending: false, mutate: mocks.deleteMutate })
}));
vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({
    data: { isDemo: mocks.isDemo, seriesCompletionAnimation: mocks.instanceAnimation }
  })
}));
vi.mock('@/hooks/useSaveGroupRevision', () => ({
  useSaveGroupRevision: (...args: unknown[]) => {
    mocks.useSaveGroupRevision(...args);
    return { isSaving: false, save: mocks.save };
  }
}));
vi.mock('@/hooks/useGroupQuery', () => ({
  groupQueryOptions: (groupId: string | undefined) => ({ queryKey: ['group', groupId] }),
  useGroupQuery: (...args: unknown[]) => {
    mocks.useGroupQuery(...args);
    return { data: mocks.group };
  }
}));
vi.mock('@/hooks/useSubjectIdentificationSettingsQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSubjectIdentificationSettingsQuery')>()),
  useSubjectIdentificationSettingsQuery: () => ({
    data: { customFields: mocks.customFields, offeredMethods: mocks.offeredMethods }
  })
}));
vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (selector: (store: { currentGroup: Group | null; refreshGroup: typeof mocks.refreshGroup }) => unknown) => {
      return selector({ currentGroup: mocks.store.currentGroup, refreshGroup: mocks.refreshGroup });
    },
    { getState: () => mocks.store }
  )
}));
vi.mock('@/components/LoadingFallback', () => ({
  LoadingFallback: () => <div data-testid="loading-fallback" />
}));
vi.mock('@/components/InstrumentPreviewDialog', () => ({
  InstrumentPreviewDialog: ({
    item,
    items,
    onClose
  }: {
    item: InstrumentPreviewItem;
    items: { id: string; title: string }[];
    onClose: () => void;
  }) => (
    <div data-items={items.map(({ id }) => id).join(',')} data-testid="preview-dialog" data-title={item.title}>
      <button aria-label="Close preview" type="button" onClick={onClose} />
    </div>
  )
}));

const scalar = ({
  createdAt = null,
  id,
  kind = 'FORM',
  name = id,
  sourceRepo = null,
  title
}: {
  createdAt?: Date | null;
  id: string;
  kind?: 'FILE' | 'FORM' | 'INTERACTIVE';
  name?: string;
  sourceRepo?: null | { id: string; name: null | string };
  title: string;
}): TranslatedInstrumentInfo => ({
  __runtimeVersion: 1,
  createdAt,
  details: { authors: null, description: `${title} description`, license: 'MIT', title },
  id,
  internal: { edition: 1, name },
  kind,
  language: 'en',
  sourceRepo,
  supportedLanguages: ['en'],
  tags: []
});

const series = ({
  archivedAt = null,
  id,
  seriesGroupId,
  seriesItems,
  title
}: {
  archivedAt?: Date | null;
  id: string;
  seriesGroupId?: null | string;
  seriesItems: string[];
  title: string;
}): TranslatedInstrumentInfo => ({
  __runtimeVersion: 1,
  archivedAt,
  details: { authors: null, description: `${title} description`, license: 'MIT', title },
  id,
  kind: 'SERIES',
  language: 'en',
  seriesGroupId,
  seriesItems: seriesItems.map((itemId) => ({ id: itemId })),
  supportedLanguages: ['en'],
  tags: []
});

const makeGroup = ({
  accessibleInstrumentIds = ['form-1', 'series-own', 'missing-1'],
  settings = { defaultIdentificationMethod: 'CUSTOM_ID' }
}: Partial<Pick<Group, 'accessibleInstrumentIds' | 'settings'>> = {}): Group => ({
  accessibleInstrumentIds,
  createdAt: new Date('2026-01-01'),
  id: 'group-1',
  instrumentRepoIds: ['repo-core'],
  name: 'Group One',
  settings,
  subjectIds: [],
  type: 'RESEARCH',
  updatedAt: new Date('2026-01-01'),
  userIds: []
});

const defaultInstruments = () => [
  scalar({ createdAt: new Date('2026-01-15T12:00:00Z'), id: 'form-1', title: 'Happiness Questionnaire' }),
  scalar({ id: 'form-2', sourceRepo: { id: 'repo-core', name: 'Core Repo' }, title: 'Breakfast Survey' }),
  scalar({ id: 'interactive-1', kind: 'INTERACTIVE', title: 'Reaction Task' }),
  series({ id: 'series-own', seriesGroupId: 'group-1', seriesItems: ['form-1', 'form-2'], title: 'Baseline Battery' }),
  series({ id: 'series-shared', seriesItems: ['form-1', 'interactive-1'], title: 'Shared Battery' })
];

const RouteComponent = Route.options.component!;

const loader = Route.options.loader as Loader;

// The page writes the saved group back into the query cache, so the real client is what shows that
// the next save is composed against the revision the server returned.
let queryClient: QueryClient;

const withClient = (ui: ReactNode) => <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>;

const renderPage = () => render(withClient(<RouteComponent />));

const rerenderPage = (rerender: (ui: ReactNode) => void) => rerender(withClient(<RouteComponent />));

const checkbox = (title: string) => screen.getByRole('checkbox', { name: title });
const isChecked = (title: string) => checkbox(title).getAttribute('aria-checked') === 'true';
const submitSettings = () => fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
const savedUpdate = () => mocks.save.mock.lastCall?.[0].data;
const savedIds = () => savedUpdate()?.accessibleInstrumentIds;

const openCreateDialog = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Create Series' }));
  return screen.getByRole('dialog', { name: 'Create Series Instrument' });
};

const fillSeries = (dialog: HTMLElement, { picks, title }: { picks: string[]; title: string }) => {
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: title } });
  for (const pick of picks) {
    fireEvent.click(within(dialog).getByText(pick));
  }
};

const seriesOrder = (dialog: HTMLElement, title: string) => {
  const row = within(dialog).getByTitle(title).closest('label');
  if (!row) {
    throw new Error(`No series item row holds "${title}"`);
  }
  return within(row).queryByText(/^\d+$/)?.textContent ?? null;
};

const createButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Create' });

const resolveCreate = (result: CreateSeriesInstrumentResult) => mocks.createMutateAsync.mockResolvedValueOnce(result);

describe('Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.customFields = null;
    mocks.instanceAnimation = 'confetti';
    mocks.offeredMethods = ['CUSTOM_ID', 'PERSONAL_INFO'];
    mocks.instruments = defaultInstruments();
    mocks.isDemo = false;
    mocks.group = makeGroup();
    mocks.store.currentGroup = makeGroup();
    mocks.store.currentUser = { ability: { rulesFor: () => [{}] } };
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mocks.useInstrumentInfoQuery.mockImplementation(() => ({ data: mocks.instruments }));
    mocks.save.mockResolvedValue({ outcome: 'saved' });
    mocks.deleteMutate.mockImplementation((_: unknown, callbacks: DeleteCallbacks) => {
      callbacks.onSuccess();
      callbacks.onSettled();
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  describe('instrument list', () => {
    it('should show a loading fallback until the instrument info has loaded', () => {
      mocks.instruments = undefined;
      renderPage();
      expect(screen.getByTestId('loading-fallback')).toBeTruthy();
      expect(screen.queryByText('Accessible Instruments')).toBeNull();
    });

    it('should ask for a group when none is selected, rather than loading forever', () => {
      mocks.group = null;
      mocks.store.currentGroup = null;
      renderPage();
      expect(screen.getByText('Select a group to manage it.')).toBeTruthy();
      expect(screen.queryByTestId('loading-fallback')).toBeNull();
    });

    it('should list manual and assigned-repo instruments, and selected ones from unassigned repos', () => {
      mocks.instruments = [
        ...defaultInstruments(),
        scalar({ id: 'form-3', sourceRepo: { id: 'repo-other', name: 'Other' }, title: 'Hidden Form' }),
        scalar({ id: 'form-4', sourceRepo: { id: 'repo-other', name: 'Other' }, title: 'Kept Form' })
      ];
      mocks.group = makeGroup({ accessibleInstrumentIds: ['form-4'] });
      renderPage();
      expect(screen.getByTestId('instrument-checkbox-Kept Form')).toBeTruthy();
      expect(screen.getByTestId('instrument-checkbox-Breakfast Survey')).toBeTruthy();
      expect(screen.queryByTestId('instrument-checkbox-Hidden Form')).toBeNull();
    });

    it('should leave archived series out of the list', () => {
      mocks.instruments = [
        ...defaultInstruments(),
        series({ archivedAt: new Date('2026-02-01'), id: 'series-old', seriesItems: [], title: 'Old Battery' })
      ];
      renderPage();
      expect(screen.queryByTestId('instrument-checkbox-Old Battery')).toBeNull();
    });

    it('should list file instruments in a section of their own, so a manager can grant or withdraw them', () => {
      mocks.instruments = [scalar({ id: 'file-1', kind: 'FILE', title: 'Upload Task' })];
      mocks.group = makeGroup({ accessibleInstrumentIds: ['file-1'] });
      renderPage();
      expect(screen.getByRole('heading', { name: 'File Uploads' })).toBeTruthy();
      expect(isChecked('Upload Task')).toBe(true);
    });

    it('should tag repo instruments with their repo name and manual ones as having no repo', () => {
      renderPage();
      expect(screen.getByText('Core Repo')).toBeTruthy();
      expect(screen.getAllByText('No Repository')).toHaveLength(4);
    });

    it('should tag a repo instrument whose repo name was never stored as from an unknown repository', () => {
      mocks.instruments = [scalar({ id: 'form-9', sourceRepo: { id: 'repo-core', name: null }, title: 'Legacy' })];
      renderPage();
      expect(screen.getByText('Unknown Repository')).toBeTruthy();
    });

    it('should show a creation date only for instruments that have one', () => {
      renderPage();
      expect(screen.getByTestId('instrument-created-at-Happiness Questionnaire').textContent).toBe('2026-01-15');
      expect(screen.queryByTestId('instrument-created-at-Breakfast Survey')).toBeNull();
    });

    it('should check the instruments the group can already access', () => {
      renderPage();
      expect(isChecked('Happiness Questionnaire')).toBe(true);
      expect(isChecked('Baseline Battery')).toBe(true);
      expect(isChecked('Breakfast Survey')).toBe(false);
    });

    it('should check what the API reports as accessible rather than the older set on the access token, so a series just created here is not shown as one the group cannot administer', () => {
      mocks.store.currentGroup = makeGroup({ accessibleInstrumentIds: ['form-1'] });
      mocks.group = makeGroup({ accessibleInstrumentIds: ['form-1', 'series-own'] });
      renderPage();
      expect(isChecked('Baseline Battery')).toBe(true);
    });

    it('should put the group it read into the store, so the dashboard and the start-session list do not wait for the next token renewal', () => {
      renderPage();
      expect(mocks.refreshGroup).toHaveBeenCalledWith(mocks.group);
    });

    it('should tell the user when a section has no instruments', () => {
      mocks.instruments = defaultInstruments().filter((instrument) => instrument.kind !== 'INTERACTIVE');
      renderPage();
      expect(screen.getAllByText('No instruments available.')).toHaveLength(2);
    });

    it('should filter every section by a case-insensitive title search', () => {
      renderPage();
      fireEvent.change(screen.getByPlaceholderText('Search instruments...'), { target: { value: 'BATTERY' } });
      expect(screen.queryByTestId('instrument-checkbox-Happiness Questionnaire')).toBeNull();
      expect(screen.getByTestId('instrument-checkbox-Shared Battery')).toBeTruthy();
    });

    it('should toggle an instrument when its title is clicked', () => {
      renderPage();
      fireEvent.click(screen.getByTitle('Breakfast Survey'));
      expect(isChecked('Breakfast Survey')).toBe(true);
      fireEvent.click(screen.getByTitle('Breakfast Survey'));
      expect(isChecked('Breakfast Survey')).toBe(false);
    });

    it('should toggle an instrument when its checkbox is clicked', () => {
      renderPage();
      fireEvent.click(checkbox('Happiness Questionnaire'));
      expect(isChecked('Happiness Questionnaire')).toBe(false);
    });

    it('should preview an instrument against the full list, so series items resolve to titles', () => {
      renderPage();
      fireEvent.click(screen.getByTestId('instrument-preview-Baseline Battery'));
      const preview = screen.getByTestId('preview-dialog');
      expect(preview.dataset.title).toBe('Baseline Battery');
      expect(preview.dataset.items).toBe('form-1,form-2,interactive-1,series-own,series-shared');
    });

    it('should close the preview when the dialog asks to', () => {
      renderPage();
      fireEvent.click(screen.getByTestId('instrument-preview-Reaction Task'));
      fireEvent.click(screen.getByLabelText('Close preview'));
      expect(screen.queryByTestId('preview-dialog')).toBeNull();
    });
  });

  describe('read-only demo', () => {
    beforeEach(() => {
      mocks.isDemo = true;
      vi.stubEnv('PROD', true);
    });

    it('should explain that editing is disabled in a production demo', () => {
      renderPage();
      expect(screen.getByText(/disabled in demo mode/)).toBeTruthy();
    });

    it('should disable selection in a production demo', () => {
      renderPage();
      expect(checkbox('Happiness Questionnaire').hasAttribute('disabled')).toBe(true);
    });

    it('should hide the create and delete controls in a production demo', () => {
      renderPage();
      expect(screen.queryByRole('button', { name: 'Create Series' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Delete Instrument' })).toBeNull();
    });

    it('should keep selection enabled in a demo that is not a production build', () => {
      vi.stubEnv('PROD', false);
      renderPage();
      expect(checkbox('Happiness Questionnaire').hasAttribute('disabled')).toBe(false);
    });

    it('should keep the create control in a demo that is not a production build', () => {
      vi.stubEnv('PROD', false);
      renderPage();
      expect(screen.getByRole('button', { name: 'Create Series' })).toBeTruthy();
    });

    it('should leave out the demo-mode note in a demo that is not a production build', () => {
      vi.stubEnv('PROD', false);
      renderPage();
      expect(screen.queryByText(/disabled in demo mode/)).toBeNull();
    });
  });

  describe('deleting a series', () => {
    it('should offer deletion only for the series this group owns', () => {
      renderPage();
      expect(screen.getAllByRole('button', { name: 'Delete Instrument' })).toHaveLength(1);
    });

    it('should delete the series once the user confirms', () => {
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Delete Instrument' }));
      expect(screen.getByText(/delete "Baseline Battery"/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
      expect(mocks.deleteMutate).toHaveBeenCalledWith({ id: 'series-own' }, expect.anything());
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('should not re-send a deleted series on save, since the server has already detached it', async () => {
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Delete Instrument' }));
      fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()).not.toContain('series-own');
    });

    it("should save against the revision its own delete produced, so the page does not conflict with the user's own action", async () => {
      const { rerender } = renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Delete Instrument' }));
      fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
      // The delete detaches the series from the group, which moves the group's revision; the refetch
      // the mutation triggers brings both.
      mocks.group = {
        ...makeGroup({ accessibleInstrumentIds: ['form-1', 'missing-1'] }),
        updatedAt: new Date('2026-03-01')
      };
      rerenderPage(rerender);
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ expectedUpdatedAt: new Date('2026-03-01') }));
      expect(savedIds()).not.toContain('series-own');
    });

    it('should select a series re-created here after being deleted, which the server has granted the group again', async () => {
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Delete Instrument' }));
      fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
      expect(isChecked('Baseline Battery')).toBe(false);
      // A series id is a hash of its title, items and owning group, so recreating it yields the same id.
      resolveCreate({ instrumentId: 'series-own', outcome: 'created' });
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Happiness Questionnaire', 'Breakfast Survey'], title: 'Baseline Battery Again' });
      fireEvent.click(createButton(dialog));
      await waitFor(() => expect(isChecked('Baseline Battery')).toBe(true));
    });

    it('should keep a series the server refused to delete in the saved selection', async () => {
      mocks.deleteMutate.mockImplementation((_: unknown, callbacks: DeleteCallbacks) => callbacks.onSettled());
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Delete Instrument' }));
      fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()).toContain('series-own');
    });

    it('should close the confirmation without deleting when the user declines', () => {
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Delete Instrument' }));
      fireEvent.click(screen.getByRole('button', { name: 'No' }));
      expect(mocks.deleteMutate).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('should close the confirmation without deleting when it is dismissed', () => {
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Delete Instrument' }));
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(mocks.deleteMutate).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  describe('creating a series', () => {
    it('should offer only scalar instruments as series items', () => {
      renderPage();
      const dialog = openCreateDialog();
      expect(within(dialog).getByText('Reaction Task')).toBeTruthy();
      expect(within(dialog).queryByText('Baseline Battery')).toBeNull();
    });

    it('should filter the available instruments by a case-insensitive search', () => {
      renderPage();
      const dialog = openCreateDialog();
      fireEvent.change(within(dialog).getByPlaceholderText('Search instruments...'), { target: { value: 'REACT' } });
      expect(within(dialog).queryByText('Breakfast Survey')).toBeNull();
      expect(within(dialog).getByText('Reaction Task')).toBeTruthy();
    });

    it('should tell the user when no instrument matches the search', () => {
      renderPage();
      const dialog = openCreateDialog();
      fireEvent.change(within(dialog).getByPlaceholderText('Search instruments...'), { target: { value: 'zzz' } });
      expect(within(dialog).getByText('No instruments available.')).toBeTruthy();
    });

    it('should number the picked instruments by pick order rather than list order', () => {
      renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey'], title: '' });
      expect(seriesOrder(dialog, 'Reaction Task')).toBe('1');
      expect(seriesOrder(dialog, 'Breakfast Survey')).toBe('2');
    });

    it('should renumber the remaining picks when one is unpicked', () => {
      renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey', 'Reaction Task'], title: '' });
      expect(seriesOrder(dialog, 'Breakfast Survey')).toBe('1');
      expect(seriesOrder(dialog, 'Reaction Task')).toBeNull();
    });

    it('should count the picked instruments in the list heading', () => {
      renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey', 'Reaction Task'], title: '' });
      expect(within(dialog).getByText(/Available Instruments/).textContent).toBe('Available Instruments (1)');
    });

    it('should refuse a name another instrument already uses, ignoring case and whitespace', () => {
      renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey'], title: '  shared battery ' });
      expect(within(dialog).getByText('An instrument with this name already exists.')).toBeTruthy();
      expect(createButton(dialog).hasAttribute('disabled')).toBe(true);
    });

    it('should refuse the name of a file instrument, which the server would', () => {
      mocks.instruments = [...defaultInstruments(), scalar({ id: 'file-1', kind: 'FILE', title: 'Upload Task' })];
      renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey'], title: 'Upload Task' });
      expect(within(dialog).getByText('An instrument with this name already exists.')).toBeTruthy();
    });

    it('should not offer a file instrument as a series item, since a series cannot show one', () => {
      mocks.instruments = [...defaultInstruments(), scalar({ id: 'file-1', kind: 'FILE', title: 'Upload Task' })];
      renderPage();
      expect(within(openCreateDialog()).queryByText('Upload Task')).toBeNull();
    });

    it('should require at least two instruments before creating', () => {
      renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task'], title: 'New Battery' });
      expect(createButton(dialog).hasAttribute('disabled')).toBe(true);
    });

    it('should create the series in the current language from the trimmed inputs and picked order', async () => {
      resolveCreate({ instrumentId: 'series-new', outcome: 'created' });
      renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey'], title: ' New Battery ' });
      fireEvent.change(within(dialog).getByLabelText('Description'), { target: { value: ' A summary ' } });
      fireEvent.change(within(dialog).getByLabelText('Instructions'), { target: { value: ' Begin now ' } });
      fireEvent.click(createButton(dialog));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(mocks.createMutateAsync).toHaveBeenCalledWith({
        clientDetails: { instructions: ['Begin now'] },
        details: { description: 'A summary', title: 'New Battery' },
        groupId: 'group-1',
        items: [
          { edition: 1, name: 'interactive-1' },
          { edition: 1, name: 'form-2' }
        ],
        language: 'en'
      });
    });

    it('should omit the description and instructions when they are left blank', async () => {
      resolveCreate({ instrumentId: 'series-new', outcome: 'created' });
      renderPage();
      fillSeries(openCreateDialog(), { picks: ['Reaction Task', 'Breakfast Survey'], title: 'New Battery' });
      fireEvent.click(createButton(screen.getByRole('dialog')));
      await waitFor(() => expect(mocks.createMutateAsync).toHaveBeenCalled());
      expect(mocks.createMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ clientDetails: undefined, details: { title: 'New Battery' } })
      );
    });

    it('should select the new series, so saving grants the group access to it', async () => {
      resolveCreate({ instrumentId: 'series-new', outcome: 'created' });
      renderPage();
      fillSeries(openCreateDialog(), { picks: ['Reaction Task', 'Breakfast Survey'], title: 'New Battery' });
      fireEvent.click(createButton(screen.getByRole('dialog')));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()).toContain('series-new');
    });

    it('should keep the dialog open for a retry when creation fails', async () => {
      mocks.createMutateAsync.mockRejectedValueOnce(new Error('Network Error'));
      renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey'], title: 'New Battery' });
      fireEvent.click(createButton(dialog));
      await waitFor(() => expect(mocks.createMutateAsync).toHaveBeenCalled());
      expect(screen.getByRole('dialog', { name: 'Create Series Instrument' })).toBeTruthy();
    });

    it('should do nothing when a refetch has removed a picked instrument, leaving fewer than two', () => {
      const { rerender } = renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey'], title: 'New Battery' });
      mocks.instruments = defaultInstruments().filter((instrument) => instrument.id !== 'form-2');
      rerenderPage(rerender);
      fireEvent.click(createButton(dialog));
      expect(mocks.createMutateAsync).not.toHaveBeenCalled();
    });

    it('should close when cancelled', () => {
      renderPage();
      fireEvent.click(within(openCreateDialog()).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('should close when dismissed', () => {
      renderPage();
      fireEvent.keyDown(openCreateDialog(), { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  describe('creating a duplicate series', () => {
    const submitDuplicate = async (
      existingTitle: Extract<CreateSeriesInstrumentResult, { outcome: 'duplicate' }>['existingTitle']
    ) => {
      resolveCreate({ existingTitle, outcome: 'duplicate' });
      const { rerender } = renderPage();
      const dialog = openCreateDialog();
      fillSeries(dialog, { picks: ['Reaction Task', 'Breakfast Survey'], title: 'New Battery' });
      fireEvent.click(createButton(dialog));
      return { prompt: await screen.findByRole('dialog', { name: 'Series Already Exists' }), rerender };
    };

    it('should name the existing series that already contains the same forms', async () => {
      const { prompt } = await submitDuplicate('Shared Battery');
      expect(within(prompt).getByText(/A series named "Shared Battery".*create "New Battery"/)).toBeTruthy();
    });

    it('should name a multilingual existing series in the current language', async () => {
      const { prompt } = await submitDuplicate({ en: 'Shared Battery', fr: 'Batterie partagée' });
      expect(within(prompt).getByText(/A series named "Shared Battery"/)).toBeTruthy();
    });

    it('should create the series anyway, selected, once the user confirms the duplicate', async () => {
      const { prompt } = await submitDuplicate('Shared Battery');
      resolveCreate({ instrumentId: 'series-new', outcome: 'created' });
      fireEvent.click(within(prompt).getByRole('button', { name: 'Yes, Create Anyway' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(mocks.createMutateAsync).toHaveBeenLastCalledWith(expect.objectContaining({ confirmDuplicate: true }));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()).toContain('series-new');
    });

    it('should close without selecting anything when the confirmed request still reports a duplicate', async () => {
      const { prompt } = await submitDuplicate('Shared Battery');
      resolveCreate({ existingTitle: 'Shared Battery', outcome: 'duplicate' });
      fireEvent.click(within(prompt).getByRole('button', { name: 'Yes, Create Anyway' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()).not.toContain('series-new');
    });

    it('should keep both dialogs open for a retry when the confirmed request fails', async () => {
      const { prompt } = await submitDuplicate('Shared Battery');
      mocks.createMutateAsync.mockRejectedValueOnce(new Error('Network Error'));
      fireEvent.click(within(prompt).getByRole('button', { name: 'Yes, Create Anyway' }));
      await waitFor(() => expect(mocks.createMutateAsync).toHaveBeenCalledTimes(2));
      expect(screen.getByRole('dialog', { name: 'Series Already Exists' })).toBeTruthy();
      expect(screen.getByRole('heading', { hidden: true, name: 'Create Series Instrument' })).toBeTruthy();
    });

    it('should do nothing on confirmation when a refetch has removed a picked instrument', async () => {
      const { prompt, rerender } = await submitDuplicate('Shared Battery');
      mocks.instruments = defaultInstruments().filter((instrument) => instrument.id !== 'form-2');
      rerenderPage(rerender);
      fireEvent.click(within(prompt).getByRole('button', { name: 'Yes, Create Anyway' }));
      expect(mocks.createMutateAsync).toHaveBeenCalledTimes(1);
    });

    it('should return to the create dialog when the user declines the duplicate', async () => {
      const { prompt } = await submitDuplicate('Shared Battery');
      fireEvent.click(within(prompt).getByRole('button', { name: 'No' }));
      expect(screen.queryByRole('dialog', { name: 'Series Already Exists' })).toBeNull();
      expect(screen.getByRole('dialog', { name: 'Create Series Instrument' })).toBeTruthy();
    });

    it('should return to the create dialog when the duplicate prompt is dismissed', async () => {
      const { prompt } = await submitDuplicate('Shared Battery');
      fireEvent.keyDown(prompt, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Series Already Exists' })).toBeNull();
      expect(screen.getByRole('dialog', { name: 'Create Series Instrument' })).toBeTruthy();
    });
  });

  describe('saving', () => {
    it('should save the selection with series items expanded and undisplayed accessible ids preserved', async () => {
      renderPage();
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()?.toSorted()).toEqual(['form-1', 'form-2', 'missing-1', 'series-own']);
    });

    it('should pin the save to the revision it read, so a concurrent edit is rejected rather than overwritten', async () => {
      renderPage();
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ expectedUpdatedAt: new Date('2026-01-01') }));
    });

    it('should save to the group the page is showing', async () => {
      renderPage();
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'group-1' }));
    });

    it('should compose the saved list from the revision it names, so a grant another manager made is not discarded', async () => {
      const { rerender } = renderPage();
      fireEvent.click(screen.getByTitle('Breakfast Survey'));
      // The group moves on under the page: another manager grants an interactive instrument.
      mocks.group = {
        ...makeGroup({ accessibleInstrumentIds: ['form-1', 'series-own', 'missing-1', 'interactive-1'] }),
        updatedAt: new Date('2026-03-01')
      };
      rerenderPage(rerender);
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ expectedUpdatedAt: new Date('2026-03-01') }));
      expect(savedIds()).toContain('interactive-1');
      expect(savedIds()).toContain('form-2');
    });

    it('should keep what the user took away when the group moves on under the page', async () => {
      const { rerender } = renderPage();
      fireEvent.click(checkbox('Baseline Battery'));
      mocks.group = { ...makeGroup(), updatedAt: new Date('2026-03-01') };
      rerenderPage(rerender);
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()).not.toContain('series-own');
    });

    it('should withdraw a file instrument the user took away', async () => {
      mocks.instruments = [...defaultInstruments(), scalar({ id: 'file-1', kind: 'FILE', title: 'Upload Task' })];
      mocks.group = makeGroup({ accessibleInstrumentIds: ['form-1', 'file-1'] });
      renderPage();
      fireEvent.click(checkbox('Upload Task'));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()).toEqual(['form-1']);
    });

    it("should save an item of a selected series with it, whichever way the item's own row was left", async () => {
      renderPage();
      fireEvent.click(checkbox('Happiness Questionnaire'));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedIds()).toContain('form-1');
    });

    it("should stop re-applying an edit the save has made the group's own state", async () => {
      const { rerender } = renderPage();
      fireEvent.click(checkbox('Baseline Battery'));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
      // The save went through and another manager has since granted the series back.
      mocks.group = {
        ...makeGroup({ accessibleInstrumentIds: ['form-1', 'series-own'] }),
        updatedAt: new Date('2026-03-01')
      };
      rerenderPage(rerender);
      expect(isChecked('Baseline Battery')).toBe(true);
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
      expect(savedIds()).toContain('series-own');
    });

    it('should keep an edit the save was refused, so it is not lost to a conflict', async () => {
      mocks.save.mockResolvedValueOnce({ outcome: 'conflict' });
      renderPage();
      fireEvent.click(checkbox('Baseline Battery'));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
      expect(isChecked('Baseline Battery')).toBe(false);
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
      expect(savedIds()).not.toContain('series-own');
    });

    it('should send only a failed first read of the group to the error boundary, so a failed refetch keeps unsaved edits', () => {
      renderPage();
      const [, options] = mocks.useGroupQuery.mock.lastCall as [
        string,
        { throwOnError: (...args: unknown[]) => boolean }
      ];
      const queryHolding = (data: unknown) => ({ state: { data } });
      expect(options.throwOnError(new Error('Offline'), queryHolding(undefined))).toBe(true);
      expect(options.throwOnError(new Error('Offline'), queryHolding(mocks.group))).toBe(false);
    });

    it('should tell the user a conflicting save kept their changes for another attempt', () => {
      renderPage();
      expect(mocks.useSaveGroupRevision).toHaveBeenCalledWith(
        expect.objectContaining({ conflictMessage: expect.stringContaining('press Save again') })
      );
    });

    it('should name the group in the message a conflicting save reports', () => {
      renderPage();
      expect(mocks.useSaveGroupRevision).toHaveBeenCalledWith(
        expect.objectContaining({ conflictMessage: expect.stringContaining('Someone else changed this group') })
      );
    });

    it('should leave the settings alone when the user changed none of them, so a setting another manager changed is not overwritten', async () => {
      mocks.group = makeGroup({
        settings: {
          defaultIdentificationMethod: 'PERSONAL_INFO',
          idValidationRegex: '^[0-9]+$',
          idValidationRegexErrorMessage: { en: 'Digits only', fr: 'Chiffres seulement' },
          minimumAge: 18,
          subjectIdDisplayLength: 6
        }
      });
      renderPage();
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ settings: undefined }));
    });

    it('should save a setting the user changed, and only that one', async () => {
      mocks.group = makeGroup({
        settings: { defaultIdentificationMethod: 'PERSONAL_INFO', minimumAge: 18, subjectIdDisplayLength: 6 }
      });
      renderPage();
      fireEvent.change(screen.getByLabelText('Preferred Subject ID Display Length'), { target: { value: '4' } });
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ settings: { subjectIdDisplayLength: 4 } }));
    });

    it('should ask for a cleared setting to be stored as cleared, which an omitted key would not', async () => {
      mocks.group = makeGroup({
        settings: { defaultIdentificationMethod: 'CUSTOM_ID', subjectIdDisplayLength: 6 }
      });
      renderPage();
      fireEvent.change(screen.getByLabelText('Preferred Subject ID Display Length'), { target: { value: '' } });
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ settings: { subjectIdDisplayLength: null } }));
    });

    it('should stop re-sending a setting its own save stored, so a later save leaves another manager’s change to it alone', async () => {
      mocks.group = makeGroup({
        settings: { defaultIdentificationMethod: 'CUSTOM_ID', subjectIdDisplayLength: 6 }
      });
      renderPage();
      fireEvent.change(screen.getByLabelText('Preferred Subject ID Display Length'), { target: { value: '4' } });
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
      expect(savedUpdate()).toEqual(expect.objectContaining({ settings: undefined }));
    });

    it('should clear a minimum age the user stopped applying', async () => {
      mocks.group = makeGroup({ settings: { defaultIdentificationMethod: 'CUSTOM_ID', minimumAge: 18 } });
      renderPage();
      fireEvent.click(within(screen.getByRole('radiogroup')).getByRole('radio', { name: 'False' }));
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ settings: { minimumAge: null } }));
    });

    it('should require an age once the minimum age is applied', async () => {
      renderPage();
      fireEvent.click(within(screen.getByRole('radiogroup')).getByRole('radio', { name: 'True' }));
      submitSettings();
      expect(await screen.findByText('Enter an age')).toBeTruthy();
      expect(mocks.save).not.toHaveBeenCalled();
    });

    it('should ask for custom validation messages only once a validation pattern is set', () => {
      mocks.group = makeGroup({
        settings: { defaultIdentificationMethod: 'CUSTOM_ID', idValidationRegex: '^[0-9]+$' }
      });
      renderPage();
      expect(screen.getByText('Custom ID Validation Message (English)')).toBeTruthy();
      expect(screen.getByText('Custom ID Validation Message (French)')).toBeTruthy();
    });

    it('should not ask for custom validation messages without a validation pattern', () => {
      renderPage();
      expect(screen.queryByText('Custom ID Validation Message (English)')).toBeNull();
    });
  });

  describe('series completion animation', () => {
    const animationSelect = () => screen.getByTestId('group-series-completion-animation-select');

    const chooseAnimation = (value: string) => {
      fireEvent.keyDown(animationSelect(), { key: 'Enter' });
      fireEvent.click(screen.getByTestId(`group-series-completion-animation-select-option-${value}`));
    };

    it('should defer to the instance while this group has chosen nothing', () => {
      renderPage();
      expect(animationSelect().textContent).toContain('Use admin setting');
    });

    it('should show the animation this group has chosen for itself', () => {
      mocks.group = makeGroup({
        settings: { defaultIdentificationMethod: 'CUSTOM_ID', seriesCompletionAnimation: 'ripple' }
      });
      renderPage();
      expect(animationSelect().textContent).toContain('Ripple');
    });

    it('should hold the choice until the manager saves it, rather than writing it on selection', () => {
      renderPage();
      chooseAnimation('none');
      expect(mocks.save).not.toHaveBeenCalled();
      expect(animationSelect().textContent).toContain('None');
    });

    it('should save the held choice with the rest of the settings, which one Save writes together', async () => {
      renderPage();
      chooseAnimation('none');
      submitSettings();
      await waitFor(() => {
        // One payload carries both halves of the page, which is what the single Save means.
        expect(savedUpdate()).toMatchObject({
          accessibleInstrumentIds: expect.any(Array),
          settings: expect.objectContaining({ seriesCompletionAnimation: 'none' })
        });
      });
    });

    it('should save the group back onto the administrator’s choice', async () => {
      mocks.group = makeGroup({
        settings: { defaultIdentificationMethod: 'CUSTOM_ID', seriesCompletionAnimation: 'stars' }
      });
      renderPage();
      fireEvent.keyDown(animationSelect(), { key: 'Enter' });
      fireEvent.click(screen.getByTestId('group-series-completion-animation-select-option-inherit'));
      submitSettings();
      await waitFor(() => {
        expect(savedUpdate()?.settings).toMatchObject({
          seriesCompletionAnimation: null
        });
      });
    });

    it('should refuse the choice in a production demo, where the rest of the page is read-only too', () => {
      mocks.isDemo = true;
      vi.stubEnv('PROD', true);
      renderPage();
      expect(animationSelect().hasAttribute('disabled')).toBe(true);
    });

    it('should explain the setting where a manager can read it before choosing', () => {
      renderPage();
      expect(screen.getByTestId('series-completion-animation-help')).toBeTruthy();
    });

    it('should preview what the administrator chose while this group follows it', () => {
      mocks.instanceAnimation = 'stars';
      renderPage();
      fireEvent.click(screen.getByTestId('series-completion-animation-preview-button'));
      expect(screen.getByTestId('completion-stars')).toBeTruthy();
    });

    it('should preview the group’s own choice rather than the administrator’s', () => {
      mocks.instanceAnimation = 'stars';
      mocks.group = makeGroup({
        settings: { defaultIdentificationMethod: 'CUSTOM_ID', seriesCompletionAnimation: 'balloons' }
      });
      renderPage();
      fireEvent.click(screen.getByTestId('series-completion-animation-preview-button'));
      expect(screen.getByTestId('completion-balloons')).toBeTruthy();
    });
  });

  describe('default identification method', () => {
    /** Opens the select from the keyboard, since happy-dom dispatches no pointer capture. */
    const chooseDefaultMethod = (method: string) => {
      fireEvent.keyDown(screen.getByTestId('defaultIdentificationMethod-select-trigger'), { key: 'Enter' });
      fireEvent.click(screen.getByTestId(`defaultIdentificationMethod-select-item-${method}`));
    };

    const methodSelect = () => {
      return document.querySelector<HTMLSelectElement>('select[name="defaultIdentificationMethod"]')!;
    };

    const methodOptions = () => {
      return Array.from(methodSelect().options, (option) => option.textContent).filter(Boolean);
    };

    it('should not offer custom fields as the default before any are defined', () => {
      renderPage();
      expect(methodOptions()).toEqual(['Custom Identifier', 'Personal Information']);
    });

    it("should offer custom fields under the administrator's label once they are defined, and save them as the default", async () => {
      mocks.customFields = {
        fields: [{ label: { en: 'Animal ID' }, pattern: '[0-9]+' }],
        iterations: 1000,
        label: { en: 'Animal information' },
        revision: 'r1',
        salt: '0f'.repeat(32)
      };
      mocks.offeredMethods = ['CUSTOM_ID', 'PERSONAL_INFO', 'CUSTOM_FIELDS'];
      renderPage();
      expect(methodOptions()).toEqual(['Custom Identifier', 'Personal Information', 'Animal information']);
      chooseDefaultMethod('CUSTOM_FIELDS');
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()?.settings).toEqual({ defaultIdentificationMethod: 'CUSTOM_FIELDS' });
    });
  });

  describe('offered methods', () => {
    it('should offer only the methods the instance offers as the default', () => {
      mocks.offeredMethods = ['PERSONAL_INFO'];
      mocks.group = makeGroup({ settings: { defaultIdentificationMethod: 'PERSONAL_INFO' } });
      renderPage();
      const select = document.querySelector<HTMLSelectElement>('select[name="defaultIdentificationMethod"]')!;
      expect(Array.from(select.options, (option) => option.value).filter(Boolean)).toEqual(['PERSONAL_INFO']);
    });

    it('should keep a default the instance no longer offers when the manager leaves the select as it was', async () => {
      mocks.offeredMethods = ['PERSONAL_INFO'];
      renderPage();
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()?.settings?.defaultIdentificationMethod).toBeUndefined();
    });
  });

  describe('session instrument', () => {
    const requiring = (sessionInstrumentId: string) => {
      return makeGroup({ settings: { defaultIdentificationMethod: 'CUSTOM_ID', sessionInstrumentId } });
    };

    const sessionInstrumentSelect = () => {
      return document.querySelector<HTMLSelectElement>('select[name="sessionInstrumentId"]')!;
    };

    const sessionInstrumentOptions = () => {
      return Array.from(sessionInstrumentSelect().options, (option) => option.textContent).filter(Boolean);
    };

    const chooseSessionInstrument = (value: string) => {
      fireEvent.change(sessionInstrumentSelect(), { target: { value } });
    };

    it('should save the session instrument the manager chose', async () => {
      renderPage();
      chooseSessionInstrument('form-1');
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ settings: { sessionInstrumentId: 'form-1' } }));
    });

    it('should save a withdrawn session instrument as cleared, so the group stops requiring it', async () => {
      mocks.group = requiring('form-1');
      renderPage();
      chooseSessionInstrument('NONE');
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ settings: { sessionInstrumentId: null } }));
    });

    it('should leave the session instrument the group requires alone when the manager did not change it', async () => {
      mocks.group = requiring('form-1');
      renderPage();
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
      expect(savedUpdate()).toEqual(expect.objectContaining({ settings: undefined }));
    });

    it('should offer only the forms the group has selected, since only those can be required', () => {
      renderPage();
      expect(sessionInstrumentOptions()).toEqual(['None', 'Happiness Questionnaire']);
      fireEvent.click(checkbox('Breakfast Survey'));
      expect(sessionInstrumentOptions()).toEqual(['None', 'Happiness Questionnaire', 'Breakfast Survey']);
    });

    it('should tell two forms with the same title apart by their names', () => {
      mocks.instruments = [
        ...defaultInstruments(),
        scalar({ id: 'form-3', name: 'HAPPINESS_SHORT', title: 'Happiness Questionnaire' })
      ];
      mocks.group = makeGroup({ accessibleInstrumentIds: ['form-1', 'form-3'] });
      renderPage();
      expect(sessionInstrumentOptions()).toEqual([
        'None',
        'Happiness Questionnaire (form-1)',
        'Happiness Questionnaire (HAPPINESS_SHORT)'
      ]);
    });

    it('should refuse to save once the session instrument is no longer selected, rather than lose the group access to it', async () => {
      mocks.group = requiring('form-1');
      renderPage();
      fireEvent.click(checkbox('Happiness Questionnaire'));
      submitSettings();
      expect(await screen.findByText(/The session instrument must be one of the group's instruments/)).toBeTruthy();
      expect(mocks.save).not.toHaveBeenCalled();
    });

    it('should accept a session instrument the list does not display but the group can still access', async () => {
      mocks.group = requiring('missing-1');
      renderPage();
      submitSettings();
      await waitFor(() => expect(mocks.save).toHaveBeenCalled());
    });
  });

  // A language chosen inside a previewed instrument changes the interface's, so these run the real query:
  // what it returns while the language changes is what decides whether the form stays mounted.
  describe('changing the interface language', () => {
    beforeEach(async () => {
      const actual = await vi.importActual<typeof import('@/hooks/useInstrumentInfoQuery')>(
        '@/hooks/useInstrumentInfoQuery'
      );
      mocks.useInstrumentInfoQuery.mockImplementation(actual.useInstrumentInfoQuery);
      vi.spyOn(axios, 'get').mockResolvedValue({
        data: [{ ...omit(bilingualFormInstrument.instance, ['content', 'measures', 'validationSchema']), id: 'form-1' }]
      });
      renderPage();
      await screen.findByTestId('instrument-checkbox-Bilingual Form');
    });

    afterEach(() => {
      vi.restoreAllMocks();
      i18n.changeLanguage('en');
    });

    it('should keep the preview open and translate its title', () => {
      fireEvent.click(screen.getByTestId('instrument-preview-Bilingual Form'));
      act(() => i18n.changeLanguage('fr'));
      expect(screen.getByTestId('preview-dialog').dataset.title).toBe('Formulaire bilingue');
    });

    it('should keep the edits that are not saved yet', () => {
      fireEvent.click(checkbox('Bilingual Form'));
      fireEvent.change(screen.getByLabelText('Preferred Subject ID Display Length'), { target: { value: '7' } });
      act(() => i18n.changeLanguage('fr'));
      expect(isChecked('Formulaire bilingue')).toBe(false);
      expect(
        screen.getByLabelText<HTMLInputElement>("Longueur d'affichage préférée de l'identifiant du sujet").value
      ).toBe('7');
    });
  });

  describe('loader', () => {
    it('should prefetch the subject identification settings, which name the custom-fields method', async () => {
      const ensureQueryData = vi.fn(() => Promise.resolve());
      await loader({ context: { queryClient: { ensureQueryData } } });
      expect(ensureQueryData).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: ['subject-identification-settings'] })
      );
    });
  });

  describe('beforeLoad', () => {
    it('should let a user who can read the current group open the page', () => {
      expect(() => (Route.options.beforeLoad as () => void)()).not.toThrow();
    });

    it('should deny a user who cannot read the current group the page, since the page reads the group', () => {
      mocks.store.currentUser = { ability: { rulesFor: () => [] } };
      expect(() => (Route.options.beforeLoad as () => void)()).toThrow(GroupAccessDeniedError);
    });
  });
});
