import type { ReactNode } from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { QueryClient, QueryClientProvider, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import type { UseSuspenseQueryOptions } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppErrorComponent } from '@/components/AppErrorComponent';
import { useAppStore } from '@/store';
import { GroupAccessDeniedError } from '@/utils/group-access';

import '@/services/i18n';

vi.mock('@/config', () => ({
  config: {
    dev: {},
    meta: { contactEmail: '', docsUrl: '', githubRepoUrl: '', licenseUrl: '' },
    setup: { apiBaseUrl: '', isGatewayEnabled: true }
  }
}));

const networkError = new AxiosError('Network Error', AxiosError.ERR_NETWORK);

type PageOptions = { component?: () => ReactNode; loader?: () => Promise<unknown> };

/** Opens a page of a real router, since it is the router that decides what a failed page recovers from. */
const renderPage = async (toOptions: (queryClient: QueryClient) => PageOptions) => {
  // The app's own defaults, under which a failed query throws while its component renders.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: true } } });
  const rootRoute = createRootRoute({ component: Outlet });
  const pageRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', ...toOptions(queryClient) });
  const router = createRouter({
    defaultErrorComponent: AppErrorComponent,
    history: createMemoryHistory(),
    routeTree: rootRoute.addChildren([pageRoute])
  });
  await act(async () => {
    await router.load();
  });
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  return { router, unmount };
};

const renderFailedPage = (error: Error) => renderPage(() => ({ loader: () => Promise.reject(error) }));

describe('AppErrorComponent', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useAppStore.setState({ isOnline: true });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('should show the terminal error page for a genuine application error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await renderFailedPage(new Error('Cannot read properties of undefined'));
    expect(screen.getByTestId('error-page')).toBeTruthy();
  });

  it('should tell a user denied a page why, rather than show an error report, so the navigation around it stays of use', async () => {
    await renderFailedPage(new GroupAccessDeniedError());
    expect(screen.queryByTestId('error-page')).toBeNull();
    expect(screen.getByTestId('access-denied')).toBeTruthy();
  });

  it('should show a connection problem rather than the error page for a transient network failure', async () => {
    await renderFailedPage(networkError);
    expect(screen.queryByTestId('error-page')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Connection Problem' })).toBeTruthy();
  });

  it('should describe an unreachable server when the browser is online', async () => {
    await renderFailedPage(networkError);
    expect(screen.getByText(/We couldn't reach the server/)).toBeTruthy();
  });

  it('should promise automatic reconnection when the browser is offline', async () => {
    useAppStore.setState({ isOnline: false });
    await renderFailedPage(networkError);
    expect(screen.getByText(/You appear to be offline/)).toBeTruthy();
  });

  describe('retrying', () => {
    const request = vi.fn<() => Promise<string>>();
    const pageQuery = { queryFn: request, queryKey: ['page'] } satisfies UseSuspenseQueryOptions<string>;

    const failures = [
      {
        failure: 'loader',
        toOptions: (queryClient: QueryClient): PageOptions => ({
          component: () => <p>{useSuspenseQuery(pageQuery).data}</p>,
          loader: () => queryClient.ensureQueryData(pageQuery)
        })
      },
      { failure: 'component', toOptions: (): PageOptions => ({ component: () => <p>{useQuery(pageQuery).data}</p> }) }
    ];
    const triggers = [
      { retry: () => fireEvent.click(screen.getByRole('button', { name: 'Try Again' })), trigger: 'the button' },
      { retry: () => act(() => void window.dispatchEvent(new Event('online'))), trigger: 'the browser coming online' }
    ];
    const cases = failures.flatMap((failure) => triggers.map((trigger) => ({ ...failure, ...trigger })));

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      request.mockReset().mockRejectedValueOnce(networkError).mockResolvedValue('Page content');
    });

    it.each(cases)(
      'should show the page whose $failure failed once $trigger retries it',
      async ({ retry, toOptions }) => {
        await renderPage(toOptions);
        await screen.findByRole('heading', { name: 'Connection Problem' });
        retry();
        expect(await screen.findByText('Page content')).toBeTruthy();
        expect(screen.queryByRole('heading', { name: 'Connection Problem' })).toBeNull();
      }
    );

    it.each(cases)(
      'should offer another try when $trigger retries a page whose $failure fails again',
      async ({ retry, toOptions }) => {
        request.mockRejectedValueOnce(networkError);
        await renderPage(toOptions);
        await screen.findByRole('heading', { name: 'Connection Problem' });
        retry();
        await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
        fireEvent.click(await screen.findByRole('button', { name: 'Try Again' }));
        expect(await screen.findByText('Page content')).toBeTruthy();
      }
    );

    it('should stop listening for the browser coming online once unmounted', async () => {
      const { router, unmount } = await renderFailedPage(networkError);
      const invalidate = vi.spyOn(router, 'invalidate');
      unmount();
      window.dispatchEvent(new Event('online'));
      expect(invalidate).not.toHaveBeenCalled();
    });
  });
});
