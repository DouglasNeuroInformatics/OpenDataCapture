import React from 'react';

import { ErrorPage, LoadingPage, RootProvider } from '@opendatacapture/react-core';
import { ErrorBoundary } from 'react-error-boundary';

const IndexPage = React.lazy(() => import('./pages/IndexPage'));

export const App = () => {
  return (
    <React.Suspense
      fallback={
        <LoadingPage subtitle="Please Be Patient, This May Take a While" title="Loading Editor and Toolchain" />
      }
    >
      <RootProvider>
        <ErrorBoundary FallbackComponent={ErrorPage}>
          <IndexPage />
        </ErrorBoundary>
      </RootProvider>
    </React.Suspense>
  );
};
