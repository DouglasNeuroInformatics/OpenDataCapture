import type { Assignment, AssignmentStatus } from '@opendatacapture/schemas/assignment';
import { isRedirect } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AssignmentEmailFormProps } from '@/components/AssignmentEmailForm';
import { Route } from '@/routes/_app/datahub/subjects/$subjectId/assignments';
import { DEMO_SUBJECT_ID } from '@/utils/walkthrough';

import '@/services/i18n';

type InstrumentInfoStub = { details: { title: string }; id: string; supportedLanguages: string[] };

type CancelMutate = (
  variables: { data: { status: 'CANCELED' }; params: { id: string } },
  options: { onSuccess: () => void }
) => void;

const mocks = vi.hoisted(() => ({
  activeWalkthrough: null as null | string,
  assignments: undefined as Assignment[] | undefined,
  config: { setup: { isGatewayEnabled: true } },
  /** The token's copy of the group, which carries no instrument list. */
  currentGroup: null as null | { id: string },
  displayTimeZone: 'UTC',
  /** The group as the API has it, which is where the instruments it can assign come from. */
  group: undefined as undefined | { accessibleInstrumentIds: string[] },
  instrumentInfo: undefined as InstrumentInfoStub[] | undefined,
  isInstrumentLoaded: true,
  isPending: false,
  mutate: vi.fn<CancelMutate>(),
  useAssignmentsQuery: vi.fn(),
  useInstrument: vi.fn()
}));

vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({ data: { displayTimeZone: mocks.displayTimeZone } })
}));
vi.mock('@/config', () => ({ config: mocks.config }));
vi.mock('@/hooks/useAssignmentsQuery', () => ({ useAssignmentsQuery: mocks.useAssignmentsQuery }));
vi.mock('@/hooks/useInstrument', () => ({ useInstrument: mocks.useInstrument }));
vi.mock('@/hooks/useInstrumentInfoQuery', () => ({
  useInstrumentInfoQuery: () => ({ data: mocks.instrumentInfo })
}));
vi.mock('@/hooks/useUpdateAssignment', () => ({
  useUpdateAssignment: () => ({ isPending: mocks.isPending, mutate: mocks.mutate })
}));
vi.mock('@/hooks/useGroupQuery', () => ({ useGroupQuery: () => ({ data: mocks.group }) }));
vi.mock('@/store', () => ({
  useAppStore: (
    selector: (store: { activeWalkthrough: null | string; currentGroup: null | { id: string } }) => unknown
  ) => {
    return selector({ activeWalkthrough: mocks.activeWalkthrough, currentGroup: mocks.currentGroup });
  }
}));
vi.mock('@/components/QRCode', () => ({
  QRCode: ({ url }: { url: string }) => <span data-testid="qr-code">{url}</span>
}));
vi.mock('@/components/AssignmentEmailForm', () => ({
  AssignmentEmailForm: ({ assignment, instrumentLanguages }: AssignmentEmailFormProps) => (
    <span
      data-assignment-id={assignment?.id}
      data-languages={instrumentLanguages?.join(',')}
      data-testid="assignment-email-form"
    />
  )
}));

const createAssignment = (overrides: Partial<Assignment> = {}): Assignment => ({
  completedAt: null,
  createdAt: new Date('2026-01-15T00:00:00Z'),
  expiresAt: new Date('2026-07-01T00:00:00Z'),
  id: 'assignment-1',
  instrumentId: 'instrument-1',
  status: 'OUTSTANDING',
  subjectId: 'subject-1',
  updatedAt: new Date('2026-01-15T00:00:00Z'),
  url: 'https://gateway.example.org/assignments/assignment-1',
  ...overrides
});

const assignmentA = createAssignment({ id: 'a', instrumentId: 'instrument-a' });
const assignmentB = createAssignment({ id: 'b', instrumentId: 'instrument-b' });
const assignmentC = createAssignment({ id: 'c', instrumentId: 'instrument-c' });

const renderAssignments = (assignments: Assignment[] | undefined) => {
  mocks.assignments = assignments;
  const Component = Route.options.component!;
  return render(<Component />);
};

const cellTexts = () => {
  return Array.from(screen.getByTestId('data-table-row').children).map((cell) => cell.textContent);
};

const openAssignment = (index = 0) => {
  fireEvent.click(screen.getAllByTestId('data-table-row')[index]!);
};

const cancelButton = () => screen.getByTestId<HTMLButtonElement>('cancel-assignment');
const confirmButton = () => screen.getByTestId<HTMLButtonElement>('confirm-cancel-assignment');

// By text, since libui hides a table it has not measured, as every table is under happy-dom, from queries by role.
const titleButton = () => screen.getByText('Happiness Questionnaire', { selector: 'button' });

const runGuard = () => {
  const beforeLoad = Route.options.beforeLoad as (opts: { params: { subjectId: string } }) => void;
  try {
    beforeLoad({ params: { subjectId: 'subject-1' } });
  } catch (err) {
    return err;
  }
  return null;
};

describe('Route', () => {
  beforeEach(() => {
    mocks.activeWalkthrough = null;
    mocks.config.setup.isGatewayEnabled = true;
    mocks.currentGroup = null;
    mocks.displayTimeZone = 'UTC';
    mocks.group = undefined;
    mocks.isInstrumentLoaded = true;
    mocks.isPending = false;
    mocks.instrumentInfo = [
      { details: { title: 'Happiness Questionnaire' }, id: 'instrument-1', supportedLanguages: ['en', 'fr'] }
    ];
    mocks.useAssignmentsQuery.mockImplementation(() => ({ data: mocks.assignments }));
    mocks.useInstrument.mockImplementation((id: null | string) => {
      return id && mocks.isInstrumentLoaded ? { details: { title: 'Loaded Instrument' } } : null;
    });
    vi.spyOn(Route, 'useParams').mockReturnValue({ subjectId: 'subject-1' });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe('subject assignments route guard', () => {
    it('should redirect to the subject table when the gateway is not deployed, since assignments cannot be served', () => {
      mocks.config.setup.isGatewayEnabled = false;
      const thrown = runGuard();
      expect(isRedirect(thrown)).toBe(true);
      expect(thrown).toMatchObject({
        options: { params: { subjectId: 'subject-1' }, to: '/datahub/subjects/$subjectId/table' }
      });
    });

    it('should allow the route when the gateway is deployed', () => {
      expect(runGuard()).toBeNull();
    });
  });

  describe('subject assignments table', () => {
    it('should query the assignments of the subject in the url', () => {
      renderAssignments([]);
      expect(mocks.useAssignmentsQuery).toHaveBeenCalledWith({ params: { subjectId: 'subject-1' } });
    });

    it('should render no rows while the assignments have not loaded', () => {
      renderAssignments(undefined);
      expect(screen.queryAllByTestId('data-table-row')).toHaveLength(0);
    });

    it('should show the instrument title and the assigned and expiry dates of each assignment', () => {
      renderAssignments([createAssignment()]);
      expect(cellTexts()).toEqual(['Happiness Questionnaire', '2026-01-15', '2026-07-01', 'Outstanding']);
    });

    it('should localize the creation time and keep the chosen expiry day west of UTC', () => {
      mocks.displayTimeZone = 'local';
      const assignment = createAssignment();
      vi.spyOn(assignment.createdAt, 'getTimezoneOffset').mockReturnValue(300);
      vi.spyOn(assignment.expiresAt, 'getTimezoneOffset').mockReturnValue(240);
      renderAssignments([assignment]);
      expect(cellTexts().slice(1, 3)).toEqual(['2026-01-14', '2026-07-01']);
    });

    it.each(['UTC', 'local'])(
      'should show the expiry day picked in Tokyo to a reader in Toronto when dates are displayed in %s time',
      (displayTimeZone) => {
        vi.stubEnv('TZ', 'America/Toronto');
        mocks.displayTimeZone = displayTimeZone;
        // Tokyo is ahead of both clocks, on which this instant is still the day before.
        const expiry = { expiresAt: new Date('2030-01-14T15:30:00.000Z'), expiryTimeZone: 'Asia/Tokyo' };
        renderAssignments([createAssignment(expiry)]);
        expect(cellTexts()[2]).toBe('2030-01-15');
      }
    );

    it('should fall back to the instrument id when the instrument is not among the known instruments', () => {
      mocks.instrumentInfo = undefined;
      renderAssignments([createAssignment()]);
      expect(cellTexts()[0]).toBe('instrument-1');
    });

    it.each<[AssignmentStatus, string]>([
      ['CANCELED', 'Canceled'],
      ['COMPLETE', 'Complete'],
      ['EXPIRED', 'Expired'],
      ['OUTSTANDING', 'Outstanding']
    ])('should display the %s status as %s', (status, label) => {
      renderAssignments([createAssignment({ status })]);
      expect(cellTexts()[3]).toBe(label);
    });

    it('should mark only the clicked row as selected', () => {
      renderAssignments([createAssignment(), createAssignment({ id: 'assignment-2' })]);
      openAssignment(1);
      const selection = screen.getAllByTestId('assignment-row-selection');
      expect(selection.map((row) => row.getAttribute('data-row-selected'))).toEqual(['false', 'true']);
    });

    it('should keep the focus on a title when the assignments are fetched again', () => {
      const { rerender } = renderAssignments([createAssignment()]);
      const Component = Route.options.component!;
      titleButton().focus();
      mocks.assignments = [createAssignment({ status: 'CANCELED' })];
      rerender(<Component />);
      expect(cellTexts()[3]).toBe('Canceled');
      expect(document.activeElement).toBe(titleButton());
    });

    it('should drop the focus when a refresh gives the row to another assignment, so Enter cannot open that one', () => {
      const { rerender } = renderAssignments([assignmentA, assignmentB, assignmentC]);
      const Component = Route.options.component!;
      screen.getByText('instrument-b', { selector: 'button' }).focus();
      mocks.assignments = [assignmentA, assignmentC];
      rerender(<Component />);
      expect(screen.getByText('instrument-c', { selector: 'button' })).toBeTruthy();
      expect(document.activeElement).toBe(document.body);
    });

    it.each(['Title', 'Assigned', 'Expires', 'Status'])('should sort by %s when its header is clicked', (name) => {
      const header = () => within(screen.getByTestId('data-table-head')).getByText(name).closest('button')!;
      renderAssignments([createAssignment(), createAssignment({ id: 'assignment-2' })]);
      expect(header().querySelector('.lucide-chevrons-up-down')).toBeTruthy();
      fireEvent.click(header());
      expect(header().querySelector('.lucide-chevrons-up-down')).toBeNull();
    });

    it('should sort by the expiry day shown, though a later day can end earlier in a time zone further ahead', () => {
      const samoa = { expiresAt: new Date('2030-01-15T10:59:59.999Z'), expiryTimeZone: 'Pacific/Pago_Pago' };
      const kiribati = { expiresAt: new Date('2030-01-15T09:59:59.999Z'), expiryTimeZone: 'Pacific/Kiritimati' };
      const earlier = { expiresAt: new Date('2030-01-13T23:59:59.999Z'), expiryTimeZone: 'UTC' };
      renderAssignments(
        [kiribati, earlier, samoa].map((expiry, index) => createAssignment({ ...expiry, id: `assignment-${index}` }))
      );
      fireEvent.click(within(screen.getByTestId('data-table-head')).getByText('Expires').closest('button')!);
      const days = screen.getAllByTestId('data-table-row').map((row) => row.children[2]!.textContent);
      expect(days).toEqual(['2030-01-15', '2030-01-14', '2030-01-13']);
    });
  });

  describe('subject assignments shown to a tutorial', () => {
    beforeEach(() => {
      // The invented subject the tutorial borrows, which is the only page its example rows appear on.
      vi.spyOn(Route, 'useParams').mockReturnValue({ subjectId: DEMO_SUBJECT_ID });
    });

    it('should show example rows to the tutorial that describes them, whose subject has none of its own', () => {
      mocks.activeWalkthrough = 'REMOTE_ASSIGNMENT';
      renderAssignments([]);
      expect(cellTexts()[0]).toBe('Happiness Questionnaire');
    });

    it('should show no example rows on a real subject whose assignments are simply none', () => {
      mocks.activeWalkthrough = 'REMOTE_ASSIGNMENT';
      vi.spyOn(Route, 'useParams').mockReturnValue({ subjectId: 'subject-1' });
      renderAssignments([]);
      expect(screen.queryAllByTestId('data-table-row')).toHaveLength(0);
    });

    it('should name in its example rows only an instrument this group could really assign remotely', () => {
      mocks.activeWalkthrough = 'REMOTE_ASSIGNMENT';
      mocks.currentGroup = { id: 'group-1' };
      mocks.group = { accessibleInstrumentIds: ['instrument-2'] };
      mocks.instrumentInfo = [
        { details: { title: 'Happiness Questionnaire' }, id: 'instrument-1', supportedLanguages: ['en'] },
        { details: { title: 'Assignable Questionnaire' }, id: 'instrument-2', supportedLanguages: ['en'] }
      ];
      renderAssignments([]);
      expect(cellTexts()[0]).toBe('Assignable Questionnaire');
    });

    it('should show no example rows to the welcome tutorial, which says nothing about them', () => {
      mocks.activeWalkthrough = 'WELCOME';
      renderAssignments([]);
      expect(screen.queryAllByTestId('data-table-row')).toHaveLength(0);
    });

    it('should keep the real assignments of a subject that has them while a tutorial runs', () => {
      mocks.activeWalkthrough = 'REMOTE_ASSIGNMENT';
      renderAssignments([createAssignment({ instrumentId: 'instrument-9' })]);
      expect(cellTexts()[0]).toBe('instrument-9');
    });

    it('should show no example rows while the group is still loading, whose instruments are not yet known', () => {
      mocks.activeWalkthrough = 'REMOTE_ASSIGNMENT';
      mocks.currentGroup = { id: 'group-1' };
      mocks.group = undefined;
      renderAssignments([]);
      expect(screen.queryAllByTestId('data-table-row')).toHaveLength(0);
    });

    it('should show no example rows before the instruments have loaded, since a row would have no title', () => {
      mocks.activeWalkthrough = 'REMOTE_ASSIGNMENT';
      mocks.instrumentInfo = undefined;
      renderAssignments([]);
      expect(screen.queryAllByTestId('data-table-row')).toHaveLength(0);
    });

    it('should show no example rows outside a tutorial, so an empty table is never read as data', () => {
      renderAssignments([]);
      expect(screen.queryAllByTestId('data-table-row')).toHaveLength(0);
    });

    it('should show no example rows while the tutorial menu is open, which is not a tutorial running', () => {
      mocks.activeWalkthrough = 'PICKER';
      renderAssignments([]);
      expect(screen.queryAllByTestId('data-table-row')).toHaveLength(0);
    });
  });

  describe('subject assignment sheet', () => {
    it('should stay closed until an assignment is selected', () => {
      renderAssignments([createAssignment()]);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('should open with the title of the selected instrument when a row is clicked', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toBe('Loaded Instrument');
    });

    it('should open from the button around the instrument title, which the keyboard can reach', () => {
      renderAssignments([createAssignment()]);
      fireEvent.click(titleButton());
      expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('should return focus to the title it was opened from when it closes', async () => {
      renderAssignments([createAssignment()]);
      titleButton().focus();
      fireEvent.click(titleButton());
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      await waitFor(() => expect(document.activeElement).toBe(titleButton()));
    });

    describe('when the list is refreshed while it is open', () => {
      const refreshAndClose = async (remaining: Assignment[]) => {
        const { rerender } = renderAssignments([assignmentA, assignmentB, assignmentC]);
        const Component = Route.options.component!;
        const title = screen.getByText('instrument-b', { selector: 'button' });
        title.focus();
        fireEvent.click(title);
        mocks.assignments = remaining;
        rerender(<Component />);
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        await waitFor(() => expect(document.activeElement).not.toBe(document.body));
      };

      it('should return focus to the assignment it was opened from, although the row has moved, so Enter reopens that one', async () => {
        await refreshAndClose([assignmentB, assignmentC]);
        expect(document.activeElement?.textContent).toBe('instrument-b');
        expect(screen.queryByRole('dialog')).toBeNull();
        fireEvent.click(document.activeElement!);
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(mocks.useInstrument).toHaveBeenLastCalledWith('instrument-b');
      });

      it('should focus the heading of the list when the assignment is no longer in it, so Enter opens no other', async () => {
        await refreshAndClose([assignmentA, assignmentC]);
        expect(document.activeElement).toBe(
          screen.getByRole('heading', { name: 'Assigned Instruments' }).parentElement
        );
      });
    });

    it('should load the instrument of the selected assignment', () => {
      renderAssignments([createAssignment({ instrumentId: 'instrument-9' })]);
      openAssignment();
      expect(mocks.useInstrument).toHaveBeenLastCalledWith('instrument-9');
    });

    it('should stay closed while the selected instrument has not loaded, so the sheet never shows an empty title', () => {
      mocks.isInstrumentLoaded = false;
      renderAssignments([createAssignment()]);
      openAssignment();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('should keep the focus on the title while the instrument loads, since nothing else can take it yet', () => {
      mocks.isInstrumentLoaded = false;
      renderAssignments([createAssignment()]);
      titleButton().focus();
      fireEvent.click(titleButton());
      expect(screen.getByTestId('assignment-row-selection').getAttribute('data-row-selected')).toBe('true');
      expect(document.activeElement).toBe(titleButton());
    });

    it('should link to the assignment url and encode it as a qr code', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      const url = 'https://gateway.example.org/assignments/assignment-1';
      expect(screen.getByRole('link').getAttribute('href')).toBe(url);
      expect(screen.getByTestId('qr-code').textContent).toBe(url);
    });

    it('should name the button that copies the link, which shows only an icon', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      expect(screen.getByRole('button', { name: 'Copy Link' })).toBeTruthy();
    });

    it("should offer to email an outstanding assignment in the instrument's supported languages", () => {
      renderAssignments([createAssignment({ expiresAt: new Date('2126-07-01T00:00:00Z') })]);
      openAssignment();
      const emailForm = screen.getByTestId('assignment-email-form');
      expect(emailForm.dataset.assignmentId).toBe('assignment-1');
      expect(emailForm.dataset.languages).toBe('en,fr');
    });

    it.each([
      ['was completed', { expiresAt: new Date('2126-07-01T00:00:00Z'), status: 'COMPLETE' as const }],
      ['expired since the gateway last reported it', { expiresAt: new Date(0) }]
    ])('should not offer to email an assignment that %s, as its link cannot be used', (_, overrides) => {
      renderAssignments([createAssignment(overrides)]);
      openAssignment();
      expect(screen.queryByTestId('assignment-email-form')).toBeNull();
    });

    it('should disable cancelling an assignment that is no longer outstanding', () => {
      renderAssignments([createAssignment({ status: 'EXPIRED' })]);
      openAssignment();
      expect(cancelButton().disabled).toBe(true);
    });

    it('should ask for confirmation before cancelling an assignment, so closing the sheet cannot cancel it by accident', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      fireEvent.click(cancelButton());
      expect(screen.getByRole('dialog').textContent).toContain('The link will stop working');
      expect(mocks.mutate).not.toHaveBeenCalled();
    });

    it('should name what it cancels on both buttons, so neither reads as a way to close the sheet', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      expect(screen.getByRole('button', { name: 'Cancel Assignment' })).toBe(cancelButton());
      fireEvent.click(cancelButton());
      expect(screen.getByRole('button', { name: 'Cancel Assignment' })).toBe(confirmButton());
    });

    it('should return to the sheet without cancelling when the assignment is kept', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      fireEvent.click(cancelButton());
      fireEvent.click(screen.getByRole('button', { name: 'Keep Assignment' }));
      expect(screen.queryByTestId('confirm-cancel-assignment')).toBeNull();
      expect(screen.getByRole('dialog').textContent).toContain('Loaded Instrument');
      expect(mocks.mutate).not.toHaveBeenCalled();
    });

    it('should cancel the selected assignment and close the sheet once it is confirmed', () => {
      mocks.mutate.mockImplementationOnce((_, options) => options.onSuccess());
      renderAssignments([createAssignment({ id: 'assignment-7' })]);
      openAssignment();
      fireEvent.click(cancelButton());
      fireEvent.click(confirmButton());
      expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
        { data: { status: 'CANCELED' }, params: { id: 'assignment-7' } },
        expect.anything()
      );
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('should keep the confirmation open until the server answers, so an unfinished cancellation is not shown as done', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      fireEvent.click(cancelButton());
      fireEvent.click(confirmButton());
      expect(mocks.mutate).toHaveBeenCalledOnce();
      expect(confirmButton()).toBeTruthy();
    });

    it('should lock the confirmation while the cancellation is in flight, when the assignment can no longer be kept', () => {
      const { rerender } = renderAssignments([createAssignment()]);
      const Component = Route.options.component!;
      openAssignment();
      fireEvent.click(cancelButton());
      mocks.isPending = true;
      rerender(<Component />);
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(confirmButton().disabled).toBe(true);
      expect(screen.getByRole('button', { name: 'Keep Assignment' }).hasAttribute('disabled')).toBe(true);
    });

    it('should close the sheet without cancelling from its close button', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      fireEvent.click(screen.getByText('Close', { selector: 'button' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(mocks.mutate).not.toHaveBeenCalled();
    });

    it('should close the sheet when it is dismissed', () => {
      renderAssignments([createAssignment()]);
      openAssignment();
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
