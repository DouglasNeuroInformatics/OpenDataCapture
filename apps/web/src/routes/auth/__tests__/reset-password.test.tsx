import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { MAX_PASSWORD_LENGTH } from '@opendatacapture/schemas/user';
import { isRedirect } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/auth/reset-password';

import '@/services/i18n';

type MutationCallbacks = { onError: (err: unknown) => void; onSuccess: () => void };

type GuardState = {
  accessToken: null | string;
  currentUser: null | { id: string; mustResetPassword: boolean; username: string };
};

const mocks = vi.hoisted(() => {
  const state: GuardState = {
    accessToken: 'token-123',
    currentUser: { id: 'user-1', mustResetPassword: true, username: 'Zebra-Quantum-Lantern-42' }
  };
  return { logout: vi.fn(), mutate: vi.fn(), navigate: vi.fn(), state };
});

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mocks.navigate
}));

vi.mock('@/hooks/useResetPasswordMutation', () => ({ useResetPasswordMutation: () => ({ mutate: mocks.mutate }) }));
vi.mock('@/hooks/useSetupStateQuery', () => ({
  setupStateQueryOptions: () => ({ queryKey: ['setup-state'] }),
  useSetupStateQuery: () => ({ data: { activeLanguages: ['en'] } })
}));
vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (selector: (store: { logout: typeof mocks.logout } & typeof mocks.state) => unknown) => {
      return selector({ ...mocks.state, logout: mocks.logout });
    },
    { getState: () => mocks.state }
  )
}));

const STRONG_PASSWORD = 'Velvet-Quasar-Orchard-Tundra-77';

const renderPage = () => {
  const Component = Route.options.component!;
  return render(<Component />);
};

const fillIn = (password: string, confirmPassword = password) => {
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: confirmPassword } });
};

const submit = () => fireEvent.submit(screen.getByTestId('reset-password-form'));

const respondWith = (outcome: (callbacks: MutationCallbacks) => void) => {
  return mocks.mutate.mockImplementation((_: unknown, callbacks: MutationCallbacks) => outcome(callbacks));
};

/** Where the guard redirects to, or null when it lets the route load. */
const guardRedirect = () => {
  try {
    (Route.options.beforeLoad as () => void)();
  } catch (err) {
    if (isRedirect(err)) {
      return err.options.to;
    }
    throw err;
  }
  return null;
};

describe('Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useNotificationsStore.setState({ notifications: [] });
    mocks.state.accessToken = 'token-123';
    mocks.state.currentUser = { id: 'user-1', mustResetPassword: true, username: 'Zebra-Quantum-Lantern-42' };
  });

  afterEach(cleanup);

  describe('guard', () => {
    it('should send a visitor who is not signed in to the login page', () => {
      mocks.state.accessToken = null;
      expect(guardRedirect()).toBe('/auth/login');
    });

    it('should send a user who has no reset pending to the dashboard', () => {
      mocks.state.currentUser = { id: 'user-1', mustResetPassword: false, username: 'jane' };
      expect(guardRedirect()).toBe('/dashboard');
    });

    it('should send a token without a decoded user to the dashboard', () => {
      mocks.state.currentUser = null;
      expect(guardRedirect()).toBe('/dashboard');
    });

    it('should let a user who must reset their password through', () => {
      expect(guardRedirect()).toBeNull();
    });
  });

  it('should prefetch the setup state before rendering', async () => {
    const ensureQueryData = vi.fn().mockResolvedValue({});
    const loader = Route.options.loader as (opts: {
      context: { queryClient: { ensureQueryData: (options: unknown) => Promise<unknown> } };
    }) => Promise<unknown>;
    await loader({ context: { queryClient: { ensureQueryData } } });
    expect(ensureQueryData).toHaveBeenCalledWith({ queryKey: ['setup-state'] });
  });

  it('should reject a weak password before it reaches the server', async () => {
    renderPage();
    fillIn('password');
    submit();
    expect(await screen.findByText('Insufficient password strength')).toBeTruthy();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it('should reject a password longer than an account can be given before it reaches the server, so the form says why', async () => {
    renderPage();
    fillIn(STRONG_PASSWORD.padEnd(MAX_PASSWORD_LENGTH + 1, '-k9Zq'));
    submit();
    expect(await screen.findByText(new RegExp(`${MAX_PASSWORD_LENGTH} characters`))).toBeTruthy();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it('should reject a password that matches the username regardless of case', async () => {
    renderPage();
    fillIn('zebra-quantum-lantern-42');
    submit();
    expect(await screen.findByText('Password must not be the same as the username')).toBeTruthy();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it('should reject a confirmation that differs from the password', async () => {
    renderPage();
    fillIn(STRONG_PASSWORD, `${STRONG_PASSWORD}!`);
    submit();
    expect(await screen.findByText('Passwords must match')).toBeTruthy();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it('should show the strength of the password as it is typed', () => {
    const { container } = renderPage();
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: STRONG_PASSWORD } });
    expect(container.querySelector('.bg-green-500')).toBeTruthy();
  });

  it('should set the new password for the signed-in user', async () => {
    renderPage();
    fillIn(STRONG_PASSWORD);
    submit();
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalled());
    expect(mocks.mutate.mock.lastCall?.[0]).toEqual({ id: 'user-1', password: STRONG_PASSWORD });
  });

  it('should replace the form with a prompt to sign in again once the password is changed', async () => {
    respondWith(({ onSuccess }) => onSuccess());
    renderPage();
    fillIn(STRONG_PASSWORD);
    submit();
    expect(await screen.findByTestId('reset-password-success')).toBeTruthy();
    expect(screen.queryByTestId('reset-password-form')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign Out' })).toBeNull();
  });

  it('should sign the user out when they choose to sign in again', async () => {
    respondWith(({ onSuccess }) => onSuccess());
    renderPage();
    fillIn(STRONG_PASSWORD);
    submit();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign In' }));
    expect(mocks.logout).toHaveBeenCalledOnce();
  });

  it('should notify the user with a fallback message when the change fails', async () => {
    respondWith(({ onError }) => onError(new Error('Network Error')));
    renderPage();
    fillIn(STRONG_PASSWORD);
    submit();
    await waitFor(() => expect(useNotificationsStore.getState().notifications).toHaveLength(1));
    expect(useNotificationsStore.getState().notifications[0]).toMatchObject({
      message: 'Failed to change password',
      type: 'error'
    });
    expect(screen.getByTestId('reset-password-form')).toBeTruthy();
  });

  it('should let a user who does not want to choose a password now sign out', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    expect(mocks.logout).toHaveBeenCalledOnce();
  });

  it('should stay put while the reset is still owed', () => {
    renderPage();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('should open the dashboard once a new token lifts the reset, as when the user signs in through the password dialog over this page', () => {
    const { rerender } = renderPage();
    mocks.state.currentUser = { id: 'user-1', mustResetPassword: false, username: 'Zebra-Quantum-Lantern-42' };
    const Component = Route.options.component!;
    rerender(<Component />);
    expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith({ to: '/dashboard' });
  });
});
