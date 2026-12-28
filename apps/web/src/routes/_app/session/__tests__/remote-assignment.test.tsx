import type { FC } from 'react';

import type { Assignment } from '@opendatacapture/schemas/assignment';
import type { Session } from '@opendatacapture/schemas/session';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/_app/session/remote-assignment';
import { GroupAccessDeniedError } from '@/utils/group-access';

import '@/services/i18n';

type InstrumentInfoStub = {
  details: { title: string };
  id: string;
  internal: { edition: number; name: string };
  kind: 'FILE' | 'FORM';
  supportedLanguages: string[];
};

type MockState = {
  activeLanguages: string[];
  config: { setup: { isGatewayEnabled: boolean } };
  /** The group as the API has it, which is what the page must filter by. */
  group: undefined | { accessibleInstrumentIds: string[] };
  instrumentInfo: InstrumentInfoStub[] | undefined;
  /** The token's copy of the group, which a test may give a stale instrument list the page must ignore. */
  store: {
    currentGroup: null | { accessibleInstrumentIds?: string[]; id: string };
    currentSession: null | Session;
    currentUser: null | { ability: { rulesFor: (action: string, subject: string) => { conditions?: object }[] } };
  };
};

const mocks = vi.hoisted(() => {
  const state: MockState = {
    activeLanguages: ['en', 'fr'],
    config: { setup: { isGatewayEnabled: true } },
    group: undefined,
    instrumentInfo: undefined,
    store: { currentGroup: null, currentSession: null, currentUser: null }
  };
  return {
    ...state,
    AssignmentEmailForm: vi.fn(
      (_props: { assignment: Assignment | null; initialLanguage?: string; instrumentLanguages?: string[] }) => null
    ),
    mutateAsync: vi.fn(),
    navigate: vi.fn(),
    QRCode: vi.fn((_props: { url: string }) => null)
  };
});

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  createFileRoute: () => (options: { beforeLoad: () => void; component: FC }) => ({ options }),
  useNavigate: () => mocks.navigate
}));
vi.mock('@/config', () => ({ config: mocks.config }));
vi.mock('@/components/AssignmentEmailForm', () => ({ AssignmentEmailForm: mocks.AssignmentEmailForm }));
vi.mock('@/components/QRCode', () => ({ QRCode: mocks.QRCode }));
vi.mock('@/components/InstrumentShowcase', () => ({
  InstrumentShowcase: ({
    data,
    onSelect
  }: {
    data: InstrumentInfoStub[];
    onSelect: (info: InstrumentInfoStub) => void;
  }) => (
    <div data-testid="instrument-search-bar">
      <input />
      {data.map((instrument) => (
        <button key={instrument.id} type="button" onClick={() => onSelect(instrument)}>
          {instrument.details.title}
        </button>
      ))}
    </div>
  )
}));
vi.mock('@/hooks/useCreateAssignment', () => ({ useCreateAssignment: () => ({ mutateAsync: mocks.mutateAsync }) }));
vi.mock('@/hooks/useGroupQuery', () => ({ useGroupQuery: () => ({ data: mocks.group }) }));
vi.mock('@/hooks/useInstrumentInfoQuery', () => ({
  useInstrumentInfoQuery: () => ({ data: mocks.instrumentInfo })
}));
vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({
    data: { activeLanguages: mocks.activeLanguages, defaultAssignmentDurationDays: 7 }
  })
}));
vi.mock('@/hooks/useShownWalkthrough', () => ({ useShownWalkthrough: () => null }));
vi.mock('@/store', () => ({
  useAppStore: Object.assign((selector: (store: typeof mocks.store) => unknown) => selector(mocks.store), {
    getState: () => mocks.store
  })
}));

const NOW = new Date('2026-01-01T12:00:00Z');

const session: Session = {
  createdAt: NOW,
  date: NOW,
  groupId: 'group-1',
  id: 'session-1',
  subject: null,
  subjectId: 'subject-1',
  type: 'IN_PERSON',
  updatedAt: NOW
};

const assignment: Assignment = {
  completedAt: null,
  createdAt: NOW,
  expiresAt: new Date('2026-01-08T12:00:00Z'),
  groupId: 'group-1',
  id: 'assignment-1',
  instrumentId: 'instrument-1',
  status: 'OUTSTANDING',
  subjectId: 'subject-1',
  updatedAt: NOW,
  url: 'https://gateway.example/assignments/assignment-1'
};

const allowed: InstrumentInfoStub = {
  details: { title: 'Allowed' },
  id: 'instrument-1',
  internal: { edition: 1, name: 'Allowed' },
  kind: 'FORM',
  supportedLanguages: ['en', 'fr']
};

const RemoteAssignmentPage = Route.options.component!;

const beforeLoad = Route.options.beforeLoad as () => void;

const selectInstrument = () => {
  render(<RemoteAssignmentPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Allowed' }));
};

const enterExpiry = (day: string) => {
  const input = screen.getByTestId('date-input');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: day } });
  fireEvent.blur(input);
};

const submitForm = () => fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

/**
 * Waits out the whole submit cycle, so no state update lands after the test has finished.
 *
 * The link renders as soon as `mutateAsync` resolves, but the form is `suspendWhileSubmitting`, so
 * libui holds `isSubmitting` for 500ms more and clears it once this dialog is already gone. Ending
 * on the link alone leaves that update to fire after the environment is torn down, which surfaces
 * as an unhandled `window is not defined` charged to whichever file runs next.
 */
const waitForLink = async () => {
  await waitFor(() => expect(screen.getByRole('link', { name: 'Assignment Link' })).toBeTruthy());
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 600);
    });
  });
};

const createAssignment = async () => {
  selectInstrument();
  submitForm();
  await waitForLink();
};

describe('Route', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'America/Toronto');
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    mocks.config.setup.isGatewayEnabled = true;
    mocks.activeLanguages = ['en', 'fr'];
    mocks.instrumentInfo = [
      allowed,
      { ...allowed, details: { title: 'Excluded' }, id: 'instrument-2', internal: { edition: 1, name: 'Excluded' } }
    ];
    mocks.group = { accessibleInstrumentIds: ['instrument-1'] };
    mocks.store.currentGroup = { id: 'group-1' };
    mocks.store.currentSession = session;
    mocks.store.currentUser = { ability: { rulesFor: () => [{}] } };
    mocks.mutateAsync.mockResolvedValue(assignment);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  describe('RemoteAssignmentPage', () => {
    it('should render nothing and send the user to start a session when none is active', () => {
      mocks.store.currentSession = null;
      const { container } = render(<RemoteAssignmentPage />);
      expect(container.innerHTML).toBe('');
      expect(mocks.navigate).toHaveBeenCalledWith({ to: '/session/start-session' });
    });

    it('should stay on the page while a session is active', () => {
      render(<RemoteAssignmentPage />);
      expect(screen.getByRole('heading', { name: 'Remote Assignment' })).toBeTruthy();
      expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it('should list only the instruments the current group may administer', () => {
      render(<RemoteAssignmentPage />);
      expect(screen.getByRole('button', { name: 'Allowed' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Excluded' })).toBeNull();
    });

    it("should list the group's instruments as the API has them, not as a copy in the store has them", () => {
      mocks.store.currentGroup = { accessibleInstrumentIds: ['instrument-2'], id: 'group-1' };
      render(<RemoteAssignmentPage />);
      expect(screen.getByRole('button', { name: 'Allowed' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Excluded' })).toBeNull();
    });

    it('should show a loading fallback while the current group loads, rather than every instrument', () => {
      mocks.group = undefined;
      render(<RemoteAssignmentPage />);
      expect(screen.queryByTestId('instrument-search-bar')).toBeNull();
    });

    it('should not offer a file instrument the group may administer, since the gateway cannot deliver its uploads', () => {
      mocks.instrumentInfo = [
        allowed,
        { ...allowed, details: { title: 'File Upload' }, id: 'instrument-3', kind: 'FILE' }
      ];
      mocks.group = { accessibleInstrumentIds: ['instrument-1', 'instrument-3'] };
      render(<RemoteAssignmentPage />);
      expect(screen.getByRole('button', { name: 'Allowed' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'File Upload' })).toBeNull();
    });

    it('should show a loading fallback instead of the showcase while the instruments load', () => {
      mocks.instrumentInfo = undefined;
      render(<RemoteAssignmentPage />);
      expect(screen.queryByTestId('instrument-search-bar')).toBeNull();
    });

    it('should focus the search bar on arrival, so the clinician can type a name straight away', () => {
      render(<RemoteAssignmentPage />);
      expect(document.activeElement).toBe(screen.getByRole('textbox'));
    });

    it('should ask to confirm the assignment of the selected instrument', () => {
      selectInstrument();
      expect(screen.getByRole('dialog', { name: 'Create Remote Assignment' })).toBeTruthy();
      expect(screen.getByText('Assign "Allowed" to the current subject for remote completion.')).toBeTruthy();
    });

    it('should focus the submit button when the dialog opens, so Enter confirms the default expiry', () => {
      selectInstrument();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Submit' }));
    });

    it('should prefill the expiry from the instance default assignment duration', () => {
      selectInstrument();
      expect(screen.getByTestId<HTMLInputElement>('date-input').value).toBe('2026-01-08');
    });

    it('should prefill the expiry from the day it is east of UTC, which may be a day ahead', () => {
      vi.stubEnv('TZ', 'Pacific/Auckland');
      selectInstrument();
      expect(screen.getByTestId<HTMLInputElement>('date-input').value).toBe('2026-01-09');
    });

    it.each([
      ['in the past', '2020-01-01'],
      ['today', '2026-01-01']
    ])('should reject an expiry %s', async (_, day) => {
      selectInstrument();
      enterExpiry(day);
      submitForm();
      expect(await screen.findByText('Expiry date must be in the future')).toBeTruthy();
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should accept tomorrow on an evening west of UTC, where tomorrow has already begun', async () => {
      vi.setSystemTime(new Date('2026-01-02T03:00:00Z'));
      selectInstrument();
      enterExpiry('2026-01-02');
      submitForm();
      await waitForLink();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({
        data: expect.objectContaining({ expiresAt: new Date('2026-01-03T04:59:59.999Z') })
      });
    });

    it('should use the expiry just typed over the default when enter submits the form before it loses focus', async () => {
      selectInstrument();
      const input = screen.getByTestId<HTMLInputElement>('date-input');
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: '2026-02-01' } });
      fireEvent.submit(input.form!);
      await waitForLink();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({
        data: expect.objectContaining({ expiresAt: new Date('2026-02-02T04:59:59.999Z') })
      });
    });

    it('should create the assignment for the session subject in the current group', async () => {
      await createAssignment();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({
        data: expect.objectContaining({
          groupId: 'group-1',
          instrumentId: 'instrument-1',
          subjectId: 'subject-1'
        })
      });
    });

    it.each([
      ['America/Toronto', '2026-07-02T03:59:59.999Z'],
      ['Asia/Tokyo', '2026-07-01T14:59:59.999Z']
    ])('should expire at the end of the chosen day in %s, not at its start in UTC', async (timeZone, expiresAt) => {
      vi.stubEnv('TZ', timeZone);
      selectInstrument();
      enterExpiry('2026-07-01');
      submitForm();
      await waitForLink();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({
        data: expect.objectContaining({ expiresAt: new Date(expiresAt), expiryTimeZone: timeZone })
      });
    });

    it('should leave the language unset by default, so the browser that opens the link decides', async () => {
      await createAssignment();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({ data: expect.objectContaining({ language: undefined }) });
    });

    it('should assign the language chosen in the dialog, so the link opens the gateway in it', async () => {
      selectInstrument();
      fireEvent.click(screen.getByTestId('administration-language'));
      fireEvent.click(screen.getByRole('option', { name: 'French' }));
      submitForm();
      await waitForLink();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({ data: expect.objectContaining({ language: 'fr' }) });
    });

    it('should offer no language dropdown when the gateway serves only one, since there is nothing to pin', async () => {
      mocks.activeLanguages = ['fr'];
      selectInstrument();
      expect(screen.queryByTestId('administration-language')).toBeNull();
      submitForm();
      await waitForLink();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({ data: expect.objectContaining({ language: undefined }) });
    });

    it('should refuse a redirect URL that is not https, without creating the assignment', async () => {
      selectInstrument();
      fireEvent.change(screen.getByLabelText('Redirect URL (Optional)'), { target: { value: 'http://example.com' } });
      submitForm();
      await waitFor(() => expect(screen.getByTestId('error-message-text')).toBeTruthy());
      expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it('should create the assignment with the redirect URL given', async () => {
      selectInstrument();
      fireEvent.change(screen.getByLabelText('Redirect URL (Optional)'), {
        target: { value: 'https://example.com/done' }
      });
      submitForm();
      await waitForLink();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({
        data: expect.objectContaining({ redirectUrl: 'https://example.com/done' })
      });
    });

    it('should create the assignment with no redirect URL when the field is cleared', async () => {
      selectInstrument();
      const input = screen.getByLabelText('Redirect URL (Optional)');
      fireEvent.change(input, { target: { value: 'https://example.com/done' } });
      fireEvent.change(input, { target: { value: '' } });
      submitForm();
      await waitForLink();
      expect(mocks.mutateAsync.mock.lastCall?.[0].data.redirectUrl).toBeUndefined();
    });

    it('should create the assignment without a group when none is selected', async () => {
      mocks.store.currentGroup = null;
      await createAssignment();
      expect(mocks.mutateAsync).toHaveBeenCalledWith({ data: expect.objectContaining({ groupId: undefined }) });
    });

    it('should replace the dialog with the shareable link once the assignment is created', async () => {
      await createAssignment();
      expect(screen.queryByRole('dialog', { name: 'Create Remote Assignment' })).toBeNull();
      expect(screen.getByRole('link', { name: 'Assignment Link' }).getAttribute('href')).toBe(assignment.url);
      expect(screen.getByDisplayValue(assignment.url)).toBeTruthy();
    });

    it('should name the button that copies the link, which shows only an icon', async () => {
      await createAssignment();
      expect(screen.getByRole('button', { name: 'Copy Link' })).toBeTruthy();
    });

    it('should hand the assignment url to the QR code and the email form', async () => {
      await createAssignment();
      expect(mocks.QRCode.mock.lastCall?.[0]).toEqual({ url: assignment.url });
      expect(mocks.AssignmentEmailForm.mock.lastCall?.[0]).toEqual({
        assignment,
        initialLanguage: undefined,
        instrumentLanguages: ['en', 'fr']
      });
    });

    it('should close the link panel when the close button is clicked', async () => {
      await createAssignment();
      fireEvent.click(screen.getByText('Close', { ignore: '.sr-only', selector: 'button' }));
      await waitFor(() => expect(screen.queryByRole('link', { name: 'Assignment Link' })).toBeNull());
    });
  });

  describe('beforeLoad', () => {
    it('should redirect to the dashboard when the gateway is not deployed', () => {
      mocks.config.setup.isGatewayEnabled = false;
      expect(() => beforeLoad()).toThrow(
        expect.objectContaining({ options: expect.objectContaining({ to: '/dashboard' }) })
      );
    });

    it('should allow the page when the gateway is deployed', () => {
      expect(() => beforeLoad()).not.toThrow();
    });

    it('should deny a user who cannot read the current group the page, since the page reads the group', () => {
      mocks.store.currentUser = { ability: { rulesFor: () => [] } };
      expect(() => beforeLoad()).toThrow(GroupAccessDeniedError);
    });
  });
});
