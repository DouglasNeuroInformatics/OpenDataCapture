import React from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { ErrorPage, LoadingPage, RootProvider } from '@opendatacapture/react-core';
import { ErrorBoundary } from 'react-error-boundary';

const IndexPage = React.lazy(() => import('./pages/IndexPage'));

export const App = () => {
  const { t } = useTranslation();
  return (
    <React.Suspense
      fallback={
        <LoadingPage
          subtitle={t({
            en: 'Please Be Patient, This May Take a While',
            fr: 'Veuillez patienter, cela peut prendre un certain temps'
          })}
          title={t({ en: 'Loading Editor and Toolchain', fr: "Chargement de l'éditeur et des outils" })}
        />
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
