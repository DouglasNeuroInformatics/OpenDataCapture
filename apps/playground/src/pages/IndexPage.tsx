import { LanguageToggle, Separator, Spinner, ThemeToggle } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { isFullscreenShareURL } from '@opendatacapture/playground-url';
import esbuildWasmUrl from 'esbuild-wasm/esbuild.wasm?url';
import { match } from 'ts-pattern';

import { Header } from '@/components/Header';
import { MainContent } from '@/components/MainContent';
import { Viewer } from '@/components/Viewer';
import { useLocationHref } from '@/hooks/useLocationHref';
import { useShareLink } from '@/hooks/useShareLink';

const { initialize } = await import('esbuild-wasm');
await initialize({
  wasmURL: esbuildWasmUrl
});

const IndexPage = () => {
  const href = useLocationHref();
  const shareLink = useShareLink(href);
  const { t } = useTranslation();

  const isFullscreen = isFullscreenShareURL(new URL(href));

  if (isFullscreen) {
    return (
      <div className="flex h-screen w-screen flex-col overflow-hidden">
        <div className="flex items-center justify-end gap-2 px-4 py-2">
          <ThemeToggle className="h-9 w-9" />
          <LanguageToggle
            align="end"
            options={{
              en: 'English',
              fr: 'Français'
            }}
            triggerClassName="h-9 w-9"
          />
        </div>
        <Separator />
        <main className="mx-auto w-full max-w-3xl grow overflow-hidden px-4 py-4">
          {match(shareLink)
            .with({ status: 'ready' }, ({ files }) => <Viewer files={files} />)
            .with({ status: 'none' }, () => <Viewer />)
            .with({ status: 'loading' }, () => <Spinner />)
            .with({ status: 'error' }, () => (
              <p className="text-muted-foreground text-center">
                {t({
                  en: 'This share link could not be opened.',
                  fr: "Ce lien de partage n'a pas pu être ouvert."
                })}
              </p>
            ))
            .exhaustive()}
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden px-4">
      <Header />
      <Separator />
      <MainContent />
    </div>
  );
};

export default IndexPage;
