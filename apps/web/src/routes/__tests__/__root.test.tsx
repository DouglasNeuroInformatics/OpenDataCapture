import { useContext } from 'react';

import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MotionConfigContext } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/__root';

// Test scaffolding rather than copy, so it is not translated -- `jsx-no-literals` still applies here.
const PAGE_TEXT = 'Index Page';

const mocks = vi.hoisted(() => ({
  localizeValidationErrors: vi.fn(() => Promise.resolve())
}));

vi.mock('@/components/ConnectivityBanner', () => ({
  ConnectivityBanner: () => <div data-testid="connectivity-banner" />
}));
vi.mock('@/components/InactivityWarning', () => ({
  InactivityWarning: () => <div data-testid="inactivity-warning" />
}));
vi.mock('@/components/ReauthenticationDialog', () => ({
  ReauthenticationDialog: () => <div data-testid="reauthentication-dialog" />
}));
// It listens on the window and the store as soon as it is imported.
vi.mock('@/services/token-renewal', () => ({}));
vi.mock('@/services/zod', () => ({
  localizeValidationErrors: mocks.localizeValidationErrors
}));

const IndexPage = () => {
  const { reducedMotion } = useContext(MotionConfigContext);
  return <p data-reduced-motion={reducedMotion}>{PAGE_TEXT}</p>;
};

const renderRootRoute = () => {
  const indexRoute = createRoute({
    component: IndexPage,
    getParentRoute: () => Route,
    path: '/'
  });
  const router = createRouter({
    context: { queryClient: new QueryClient() },
    history: createMemoryHistory(),
    routeTree: Route.addChildren([indexRoute])
  });
  render(<RouterProvider router={router} />);
};

const importRootRouteFresh = async () => {
  vi.resetModules();
  // The translator and axios interceptors are process-wide singletons, which a second import would set up twice.
  vi.doMock('@/services/i18n', () => ({}));
  vi.doMock('@/services/axios', () => ({}));
  await import('@/routes/__root');
};

describe('Route', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.doUnmock('@/services/i18n');
    vi.doUnmock('@/services/axios');
    mocks.localizeValidationErrors.mockClear();
  });

  it('should render the matched child route', async () => {
    renderRootRoute();
    expect(await screen.findByText(PAGE_TEXT)).toBeTruthy();
  });

  it('should have every page follow the reduced-motion setting of the operating system', async () => {
    renderRootRoute();
    expect((await screen.findByText(PAGE_TEXT)).getAttribute('data-reduced-motion')).toBe('user');
  });

  it('should render the connectivity banner above every page', async () => {
    renderRootRoute();
    expect(await screen.findByTestId('connectivity-banner')).toBeTruthy();
  });

  it.each(['inactivity-warning', 'reauthentication-dialog'])(
    'should render the %s above every page, so it shows wherever the token runs out',
    async (testId) => {
      renderRootRoute();
      expect(await screen.findByTestId(testId)).toBeTruthy();
    }
  );

  it('should localize validation errors as soon as the app loads', async () => {
    mocks.localizeValidationErrors.mockClear();
    await importRootRouteFresh();
    expect(mocks.localizeValidationErrors).toHaveBeenCalledOnce();
  });

  it('should log a failure to localize validation errors rather than crash the app', async () => {
    const error = new Error('Failed to load translations');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.localizeValidationErrors.mockRejectedValueOnce(error);
    await importRootRouteFresh();
    await waitFor(() => expect(consoleError).toHaveBeenCalledWith(error));
  });
});
