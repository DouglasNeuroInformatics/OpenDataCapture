import { isRedirect } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/forbidden';

import '@/services/i18n';

type Loader = (ctx: {
  context: { queryClient: { ensureQueryData: (options: object) => Promise<unknown> } };
}) => unknown;

const mocks = vi.hoisted(() => {
  const state: { accessToken: null | string } = { accessToken: 'token-123' };
  return { logout: vi.fn(), state };
});

vi.mock('@/hooks/useSetupStateQuery', () => ({
  setupStateQueryOptions: () => ({ queryKey: ['setup-state'] }),
  useSetupStateQuery: () => ({ data: { activeLanguages: ['en', 'fr'] } })
}));
vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (selector: (store: { logout: typeof mocks.logout }) => unknown) => selector({ logout: mocks.logout }),
    { getState: () => mocks.state }
  )
}));

const ForbiddenPage = Route.options.component!;

/** Where the guard redirects to, or null when it lets the page load. */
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
    mocks.state.accessToken = 'token-123';
  });

  afterEach(cleanup);

  it('should tell a signed-in user that their account may not use the page', () => {
    render(<ForbiddenPage />);
    expect(screen.getByRole('heading', { name: 'Access Denied' })).toBeTruthy();
  });

  it('should let the user sign out, since nothing else here is theirs to use', () => {
    render(<ForbiddenPage />);
    fireEvent.click(screen.getByTestId('forbidden-sign-out'));
    expect(mocks.logout).toHaveBeenCalledOnce();
  });

  it('should show itself to a signed-in user', () => {
    expect(guardRedirect()).toBeNull();
  });

  // Signing out reloads the page in place, so this is where the signed-out visitor lands.
  it('should send a signed-out visitor on to sign in', () => {
    mocks.state.accessToken = null;
    expect(guardRedirect()).toBe('/auth/login');
  });

  it('should prefetch the setup state, which names the languages the page may be shown in', async () => {
    const ensureQueryData = vi.fn(() => Promise.resolve());
    await (Route.options.loader as Loader)({ context: { queryClient: { ensureQueryData } } });
    expect(ensureQueryData).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['setup-state'] }));
  });
});
