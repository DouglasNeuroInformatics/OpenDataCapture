import type { PropsWithChildren } from 'react';

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import type { EmailDeliveryResult } from '@opendatacapture/schemas/mail';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { Route } from '@/routes/_app/admin/users/create';

import '@/services/i18n';

const STRONG_PASSWORD = 'violet-harbor-quantum-lantern-58';

const mocks = vi.hoisted(() => ({
  activeLanguages: ['en', 'es', 'fr'] as readonly ('en' | 'es' | 'fr')[],
  get: vi.fn(),
  groups: [] as { id: string; name: string }[],
  groupsQueryOptions: vi.fn(() => ({ queryKey: ['groups'] })),
  isMailEnabled: false,
  mutateAsync: vi.fn(),
  navigate: vi.fn(),
  permissionSets: [] as { id: string; name: string }[],
  permissionSetsQueryOptions: vi.fn(() => ({ queryKey: ['permission-sets'] }))
}));

vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return { ...actual, default: { get: mocks.get } };
});
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to, ...props }: PropsWithChildren<{ 'data-testid'?: string; to: string }>) => (
    <a data-testid={props['data-testid']} href={to}>
      {children}
    </a>
  ),
  useNavigate: () => mocks.navigate
}));
vi.mock('@/hooks/useCreateUserMutation', () => ({
  useCreateUserMutation: () => ({ mutateAsync: mocks.mutateAsync })
}));
vi.mock('@/hooks/useGroupsQuery', () => ({
  groupsQueryOptions: mocks.groupsQueryOptions,
  useGroupsQuery: () => ({ data: mocks.groups })
}));
vi.mock('@/hooks/usePermissionSetsQuery', () => ({
  permissionSetsQueryOptions: mocks.permissionSetsQueryOptions,
  usePermissionSetsQuery: () => ({ data: mocks.permissionSets })
}));
vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({
    data: { activeLanguages: mocks.activeLanguages, isMailEnabled: mocks.isMailEnabled }
  })
}));

const welcomeEmail = (overrides: Partial<EmailDeliveryResult> = {}): EmailDeliveryResult => ({
  error: null,
  message: 'Welcome to Open Data Capture, jdoe.',
  recipient: 'jdoe@example.org',
  status: 'SENT',
  ...overrides
});

const runLoader = (queryClient: QueryClient) => {
  const { loader } = Route.options;
  if (typeof loader !== 'function') {
    throw new Error('Expected the route to define its loader as a function');
  }
  return loader({ context: { queryClient } } as Parameters<typeof loader>[0]);
};

const renderPage = () => {
  const Component = Route.options.component!;
  render(<Component />);
  return screen.getByTestId('create-user-form');
};

const field = (form: HTMLElement, name: string) => form.querySelector<HTMLInputElement>(`[name="${name}"]`)!;

const type = (form: HTMLElement, name: string, value: string) => {
  fireEvent.change(field(form, name), { target: { value } });
};

const fillCredentials = (
  form: HTMLElement,
  { confirmPassword = STRONG_PASSWORD, password = STRONG_PASSWORD, username = 'jdoe' } = {}
) => {
  type(form, 'username', username);
  type(form, 'password', password);
  type(form, 'confirmPassword', confirmPassword);
  type(form, 'firstName', 'Jane');
  type(form, 'lastName', 'Doe');
};

const choosePermissionLevel = (form: HTMLElement, level: 'ADMIN' | 'GROUP_MANAGER' | 'STANDARD') => {
  fireEvent.change(field(form, 'basePermissionLevel'), { target: { value: level } });
};

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Add User' }));

const fillAndSubmit = (credentials: Parameters<typeof fillCredentials>[1] = {}) => {
  const form = renderPage();
  fillCredentials(form, credentials);
  choosePermissionLevel(form, 'ADMIN');
  submit();
  return form;
};

const notifications = () => useNotificationsStore.getState().notifications;

const lastNotification = () => notifications().at(-1);

const errorMessages = () => screen.queryAllByTestId('error-message-text').map((element) => element.textContent);

/** Gives the closing dialog an exit animation, so Radix keeps it mounted after its state clears. */
const animateDialogExit = () => {
  const style = document.createElement('style');
  style.textContent = '[role="dialog"][data-state="closed"] { animation-name: exit; }';
  document.head.append(style);
  onTestFinished(() => style.remove());
};

const stubClipboardWrite = () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  onTestFinished(() => writeText.mockRestore());
  return writeText;
};

describe('Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useNotificationsStore.setState({ notifications: [] });
    mocks.activeLanguages = ['en', 'es', 'fr'];
    mocks.groups = [];
    mocks.permissionSets = [];
    mocks.isMailEnabled = false;
    mocks.get.mockResolvedValue({ data: { success: false } });
    mocks.mutateAsync.mockResolvedValue({ welcomeEmail: welcomeEmail({ status: 'DISABLED' }) });
  });

  afterEach(cleanup);

  it('should prefetch the groups and permission sets in the loader, so their options render without a waterfall', async () => {
    const queryClient = new QueryClient();
    const ensureQueryData = vi.spyOn(queryClient, 'ensureQueryData').mockResolvedValue([]);
    await runLoader(queryClient);
    expect(ensureQueryData).toHaveBeenCalledWith({ queryKey: ['groups'] });
    expect(ensureQueryData).toHaveBeenCalledWith({ queryKey: ['permission-sets'] });
  });

  it('should link back to the list, as the page that manages an entry does', () => {
    renderPage();
    expect(screen.getByTestId('admin-user-create-back').getAttribute('href')).toBe('/admin/users');
  });

  it('should warn that instrument permissions can let their holder execute code, since a permission set can be granted here', () => {
    renderPage();
    expect(screen.getByTestId('code-execution-warning')).toBeTruthy();
  });

  it('should escape the username in the existence check, so a slash cannot change the path', async () => {
    fillAndSubmit({ username: 'j/doe' });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/v1/users/check-username/j%2Fdoe'));
  });

  it('should lowercase the username, so new usernames never differ from one another only by case', async () => {
    fillAndSubmit({ username: 'JDoe' });
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.get).toHaveBeenCalledWith('/v1/users/check-username/jdoe');
    expect(mocks.mutateAsync.mock.lastCall?.[0].data.username).toBe('jdoe');
  });

  it('should show a taken username under the username field without creating the user', async () => {
    mocks.get.mockResolvedValue({ data: { success: true } });
    fillAndSubmit();
    await waitFor(() => expect(errorMessages()).toContain('Username already exists'));
    expect(lastNotification()).toBeUndefined();
    expect(mocks.mutateAsync).not.toHaveBeenCalled();
  });

  it('should focus the username field when it is the one found invalid, so the admin lands on what to fix', async () => {
    mocks.get.mockResolvedValue({ data: { success: true } });
    const form = fillAndSubmit();
    await waitFor(() => expect(document.activeElement).toBe(field(form, 'username')));
  });

  it('should create the user with blank contact details omitted and no forced password reset', async () => {
    fillAndSubmit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.mutateAsync).toHaveBeenCalledWith({
      data: expect.objectContaining({
        basePermissionLevel: 'ADMIN',
        email: undefined,
        groupIds: [],
        mustResetPassword: false,
        password: STRONG_PASSWORD,
        phoneNumber: undefined,
        username: 'jdoe'
      }),
      language: 'en'
    });
  });

  it('should submit contact details that were filled in', async () => {
    const form = renderPage();
    fillCredentials(form);
    choosePermissionLevel(form, 'ADMIN');
    type(form, 'email', 'jdoe@example.org');
    submit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.mutateAsync.mock.lastCall?.[0].data.email).toBe('jdoe@example.org');
  });

  it('should create the user without an email once one typed in is cleared again', async () => {
    const form = renderPage();
    fillCredentials(form);
    choosePermissionLevel(form, 'ADMIN');
    type(form, 'email', 'jdoe@example.org');
    type(form, 'email', '');
    submit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.mutateAsync.mock.lastCall?.[0].data.email).toBeUndefined();
  });

  it('should report a generic failure when the create request fails for a reason other than the password', async () => {
    mocks.mutateAsync.mockRejectedValue(new Error('Network Error'));
    fillAndSubmit();
    await waitFor(() => expect(lastNotification()).toMatchObject({ message: 'Failed to create user', type: 'error' }));
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('should explain a password the server rejected, so the admin knows to choose another', async () => {
    const headers = new AxiosHeaders();
    mocks.mutateAsync.mockRejectedValue(
      new AxiosError('Bad Request', '400', { headers }, null, {
        config: { headers },
        data: { code: 'PASSWORD_IN_DATA_BREACH' },
        headers: {},
        status: 400,
        statusText: 'Bad Request'
      })
    );
    fillAndSubmit();
    await waitFor(() => {
      expect(lastNotification()?.message).toBe('This password has appeared in a known data breach and cannot be used');
    });
  });

  it('should confirm the creation and return to the users list when mail is disabled', async () => {
    fillAndSubmit();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: '..' }));
    expect(lastNotification()).toMatchObject({ type: 'success' });
  });

  it('should not offer a welcome email language when mail is disabled', () => {
    renderPage();
    expect(screen.queryByTestId('welcome-email-language')).toBeNull();
  });

  it('should confirm the creation without email details when the welcome email reports delivery as disabled', async () => {
    mocks.isMailEnabled = true;
    fillAndSubmit();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: '..' }));
    expect(lastNotification()?.title).toBeUndefined();
  });

  it('should send the welcome email in the language the admin chose', async () => {
    mocks.isMailEnabled = true;
    const form = renderPage();
    fireEvent.keyDown(screen.getByTestId('welcome-email-language'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: 'French' }));
    fillCredentials(form);
    choosePermissionLevel(form, 'ADMIN');
    submit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.mutateAsync.mock.lastCall?.[0].language).toBe('fr');
  });

  // The mail page only authors the welcome template in the active languages, so offering another
  // would send a language whose copy nobody can edit.
  it('should offer the welcome email only in the languages the instance has enabled', () => {
    mocks.activeLanguages = ['en', 'fr'];
    mocks.isMailEnabled = true;
    renderPage();
    fireEvent.keyDown(screen.getByTestId('welcome-email-language'), { key: 'Enter' });
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toStrictEqual(['English', 'French']);
  });

  // The picker opens on the interface language, which the instance may since have disabled.
  it('should send in an enabled language when the interface language is no longer one of them', async () => {
    mocks.activeLanguages = ['fr'];
    mocks.isMailEnabled = true;
    fillAndSubmit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.mutateAsync.mock.lastCall?.[0].language).toBe('fr');
  });

  it('should name the recipient of a welcome email that was sent', async () => {
    mocks.isMailEnabled = true;
    mocks.mutateAsync.mockResolvedValue({ welcomeEmail: welcomeEmail() });
    fillAndSubmit();
    await waitFor(() => {
      expect(lastNotification()).toMatchObject({
        message: 'A welcome email was sent to jdoe@example.org.',
        title: 'Welcome Email Sent',
        type: 'success'
      });
    });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '..' });
  });

  it('should still confirm a sent welcome email whose recipient the server did not echo', async () => {
    mocks.isMailEnabled = true;
    mocks.mutateAsync.mockResolvedValue({ welcomeEmail: welcomeEmail({ recipient: null }) });
    fillAndSubmit();
    await waitFor(() => expect(lastNotification()?.message).toBe('A welcome email was sent.'));
  });

  it('should explain why a welcome email failed', async () => {
    mocks.isMailEnabled = true;
    mocks.mutateAsync.mockResolvedValue({
      welcomeEmail: welcomeEmail({ error: 'HOST_NOT_FOUND', status: 'FAILED' })
    });
    fillAndSubmit();
    await waitFor(() => {
      expect(lastNotification()).toMatchObject({
        message: 'The mail server could not be found — check the host name.',
        title: 'Welcome Email Failed',
        type: 'error'
      });
    });
  });

  it('should show a failed welcome email for manual sending instead of leaving the page', async () => {
    mocks.isMailEnabled = true;
    mocks.mutateAsync.mockResolvedValue({ welcomeEmail: welcomeEmail({ status: 'FAILED' }) });
    fillAndSubmit();
    const dialog = await screen.findByTestId('welcome-email-fallback');
    expect(within(dialog).getByText('Welcome to Open Data Capture, jdoe.')).toBeTruthy();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('should show the welcome message without an error when the user has no email address', async () => {
    mocks.isMailEnabled = true;
    mocks.mutateAsync.mockResolvedValue({ welcomeEmail: welcomeEmail({ recipient: null, status: 'NO_RECIPIENT' }) });
    fillAndSubmit();
    await screen.findByTestId('welcome-email-fallback');
    expect(notifications()).toHaveLength(0);
  });

  it('should return to the users list once the admin is done with the welcome message', async () => {
    mocks.isMailEnabled = true;
    mocks.mutateAsync.mockResolvedValue({ welcomeEmail: welcomeEmail({ status: 'NO_RECIPIENT' }) });
    fillAndSubmit();
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '..' });
    expect(screen.queryByTestId('welcome-email-fallback')).toBeNull();
  });

  it('should return to the users list when the welcome message is dismissed', async () => {
    mocks.isMailEnabled = true;
    mocks.mutateAsync.mockResolvedValue({ welcomeEmail: welcomeEmail({ status: 'NO_RECIPIENT' }) });
    fillAndSubmit();
    fireEvent.keyDown(await screen.findByTestId('welcome-email-fallback'), { key: 'Escape' });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '..' });
  });

  it('should not copy a stale welcome message while the dialog closes', async () => {
    animateDialogExit();
    const writeText = stubClipboardWrite();
    mocks.isMailEnabled = true;
    mocks.mutateAsync.mockResolvedValue({ welcomeEmail: welcomeEmail({ status: 'NO_RECIPIENT' }) });
    fillAndSubmit();
    const doneButton = await screen.findByRole('button', { name: 'Done' });
    const copyButton = screen.getByRole('button', { name: 'Copy Message' });
    fireEvent.click(doneButton);
    fireEvent.click(copyButton);
    expect(writeText).toHaveBeenCalledWith('');
  });

  it('should rate the strength of the password as it is typed', () => {
    const form = renderPage();
    type(form, 'password', STRONG_PASSWORD);
    expect(form.querySelector('.bg-green-500')).toBeTruthy();
  });

  it('should fill both password fields with a generated passphrase', () => {
    const form = renderPage();
    fireEvent.click(screen.getByLabelText('Generate Passphrase'));
    expect(field(form, 'password').value.split('-')).toHaveLength(5);
    expect(field(form, 'confirmPassword').value).toBe(field(form, 'password').value);
  });

  it('should reveal a generated passphrase, since a password nobody can read cannot be relayed', () => {
    const form = renderPage();
    fireEvent.click(screen.getByLabelText('Generate Passphrase'));
    expect(field(form, 'password').type).toBe('text');
  });

  it('should force a password reset for a user created with a generated passphrase', async () => {
    const form = renderPage();
    type(form, 'username', 'jdoe');
    type(form, 'firstName', 'Jane');
    type(form, 'lastName', 'Doe');
    fireEvent.click(screen.getByLabelText('Generate Passphrase'));
    choosePermissionLevel(form, 'ADMIN');
    submit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.mutateAsync.mock.lastCall?.[0].data).toMatchObject({ mustResetPassword: true, username: 'jdoe' });
  });

  it('should reject a weak password before contacting the server', async () => {
    fillAndSubmit({ confirmPassword: 'password', password: 'password' });
    await waitFor(() => expect(errorMessages()).toContain('Insufficient password strength'));
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('should reject a password that matches the username regardless of case', async () => {
    fillAndSubmit({ username: STRONG_PASSWORD.toUpperCase() });
    await waitFor(() => expect(errorMessages()).toContain('Password must not be the same as the username'));
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('should reject a confirmation that does not match the password', async () => {
    fillAndSubmit({ confirmPassword: `${STRONG_PASSWORD}x` });
    await waitFor(() => expect(errorMessages()).toContain('Passwords must match'));
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('should not offer groups until a permission level is chosen', () => {
    mocks.groups = [{ id: 'group-1', name: 'Group One' }];
    renderPage();
    expect(screen.queryByText('Group One')).toBeNull();
  });

  it('should not offer groups to an administrator, who is not confined to any', () => {
    mocks.groups = [{ id: 'group-1', name: 'Group One' }];
    const form = renderPage();
    choosePermissionLevel(form, 'ADMIN');
    expect(screen.queryByText('Group One')).toBeNull();
  });

  it('should offer every group to a user below administrator', () => {
    mocks.groups = [
      { id: 'group-1', name: 'Group One' },
      { id: 'group-2', name: 'Group Two' }
    ];
    const form = renderPage();
    choosePermissionLevel(form, 'STANDARD');
    expect(screen.getByLabelText('Group One')).toBeTruthy();
    expect(screen.getByLabelText('Group Two')).toBeTruthy();
  });

  it('should require a group for an enabled user below administrator', async () => {
    const form = renderPage();
    fillCredentials(form);
    choosePermissionLevel(form, 'STANDARD');
    submit();
    await waitFor(() => {
      expect(errorMessages()).toContain('A user who is not an administrator must belong to at least one group');
    });
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('should require a group again once every chosen group is cleared', async () => {
    mocks.groups = [{ id: 'group-1', name: 'Group One' }];
    const form = renderPage();
    fillCredentials(form);
    choosePermissionLevel(form, 'STANDARD');
    fireEvent.click(screen.getByLabelText('Group One'));
    fireEvent.click(screen.getByLabelText('Group One'));
    submit();
    await waitFor(() => {
      expect(errorMessages()).toContain('A user who is not an administrator must belong to at least one group');
    });
  });

  it('should label the submit button with the action the page is titled for', () => {
    renderPage();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add User' }).type).toBe('submit');
  });

  it('should word the login status as Enabled or Disabled under one Status label, as when managing a user', () => {
    const form = renderPage();
    const labelFor = (id: string) => form.querySelector(`label[for="${id}"]`)?.textContent;
    expect(labelFor('disabled-false')).toBe('Enabled');
    expect(labelFor('disabled-true')).toBe('Disabled');
    expect(screen.getByText('Status')).toBeTruthy();
  });

  it('should create a disabled user below administrator with no group, since such an account only attributes uploaded data', async () => {
    const form = renderPage();
    fillCredentials(form);
    choosePermissionLevel(form, 'STANDARD');
    fireEvent.click(form.querySelector('#disabled-true')!);
    submit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.mutateAsync.mock.lastCall?.[0].data).toMatchObject({ disabled: true, groupIds: [] });
  });

  it('should submit the groups chosen for a user below administrator', async () => {
    mocks.groups = [{ id: 'group-1', name: 'Group One' }];
    const form = renderPage();
    fillCredentials(form);
    choosePermissionLevel(form, 'STANDARD');
    fireEvent.click(screen.getByLabelText('Group One'));
    submit();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
    expect(mocks.mutateAsync.mock.lastCall?.[0].data.groupIds).toEqual(['group-1']);
  });

  describe('permission set', () => {
    const PERMISSION_SETS = [
      { id: 'set-1', name: 'Research Assistant' },
      { id: 'set-2', name: 'Coordinator' }
    ];

    const fillStandardUser = () => {
      mocks.groups = [{ id: 'group-1', name: 'Group One' }];
      const form = renderPage();
      fillCredentials(form);
      choosePermissionLevel(form, 'STANDARD');
      fireEvent.click(screen.getByLabelText('Group One'));
      return form;
    };

    const submittedPermissionSetId = async () => {
      await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled());
      return mocks.mutateAsync.mock.lastCall?.[0].data.permissionSetId;
    };

    beforeEach(() => {
      mocks.permissionSets = PERMISSION_SETS;
    });

    it('should offer every permission set, and none, to a user below administrator', () => {
      const form = renderPage();
      choosePermissionLevel(form, 'STANDARD');
      fireEvent.keyDown(screen.getByTestId('permissionSetId-select-trigger'), { key: 'Enter' });
      expect(screen.getByTestId('permissionSetId-select-item-set-1').textContent).toBe('Research Assistant');
      expect(screen.getByTestId('permissionSetId-select-item-set-2').textContent).toBe('Coordinator');
      expect(screen.getByTestId('permissionSetId-select-item-__none__').textContent).toBe('None');
    });

    it('should not offer a permission set until a permission level is chosen', () => {
      renderPage();
      expect(screen.queryByTestId('permissionSetId-select-trigger')).toBeNull();
    });

    it('should not offer a permission set to an administrator, who already holds every permission', () => {
      const form = renderPage();
      choosePermissionLevel(form, 'ADMIN');
      expect(screen.queryByTestId('permissionSetId-select-trigger')).toBeNull();
    });

    it('should not offer a permission set when none exists', () => {
      mocks.permissionSets = [];
      const form = renderPage();
      choosePermissionLevel(form, 'STANDARD');
      expect(screen.queryByTestId('permissionSetId-select-trigger')).toBeNull();
    });

    it('should create the user holding the permission set chosen', async () => {
      const form = fillStandardUser();
      fireEvent.change(field(form, 'permissionSetId'), { target: { value: 'set-2' } });
      submit();
      expect(await submittedPermissionSetId()).toBe('set-2');
    });

    it('should create the user without a permission set when none is chosen', async () => {
      const form = fillStandardUser();
      fireEvent.change(field(form, 'permissionSetId'), { target: { value: '__none__' } });
      submit();
      expect(await submittedPermissionSetId()).toBeUndefined();
    });

    it('should drop a permission set chosen before the level became administrator, which the API would refuse', async () => {
      const form = fillStandardUser();
      fireEvent.change(field(form, 'permissionSetId'), { target: { value: 'set-1' } });
      choosePermissionLevel(form, 'ADMIN');
      submit();
      expect(await submittedPermissionSetId()).toBeUndefined();
    });
  });
});
