import { use, useState } from 'react';

import { Spinner } from '@douglasneuroinformatics/libui/components';
import { useInterval, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { BundlerInput } from '@opendatacapture/instrument-bundler';
import { bundle } from '@opendatacapture/instrument-bundler';
import { match, P } from 'ts-pattern';

import { useFilesRef } from '@/hooks/useFilesRef';
import type { EditorFile } from '@/models/editor-file.model';
import { fetchPlaygroundConfig } from '@/preview/config';
import { resolvePreviewOrigin } from '@/preview/protocol';
import type { PreviewErrorStage } from '@/preview/protocol';
import { useAppStore } from '@/store';
import type { TranspilerSlice } from '@/store/types';
import { editorFileToInput, hashFiles, resolveIndexFilename } from '@/utils/file';

import { CompileErrorFallback } from './CompileErrorFallback';
import { PreviewFrame } from './PreviewFrame';
import { PreviewOriginError } from './PreviewOriginError';
import { RuntimeErrorFallback } from './RuntimeErrorFallback';

// `use` needs the same promise on every render, so the config is requested once, as the module loads.
const playgroundConfig = fetchPlaygroundConfig();

/** An error the preview frame reported, kept with the bundle it belongs to so a rebuild clears it. */
type PreviewError = {
  bundle: string;
  error: Error;
  stage: PreviewErrorStage;
};

export type ViewerProps = {
  /** Files to run instead of those in the editor. */
  files?: EditorFile[];
};

export const Viewer = ({ files }: ViewerProps) => {
  const editorFilesRef = useFilesRef();
  const editorIndexFilename = useAppStore((store) => store.indexFilename);
  const refreshInterval = useAppStore((store) => store.settings.refreshInterval);
  const [filesHash, setFilesHash] = useState<string>('');
  const [previewError, setPreviewError] = useState<null | PreviewError>(null);

  const key = useAppStore((store) => store.viewer.key);
  const editorState = useAppStore((store) => store.transpilerState);
  const setEditorState = useAppStore((store) => store.setTranspilerState);
  const [ownState, setOwnState] = useState<TranspilerSlice['transpilerState']>({ status: 'initial' });
  // The store keeps the editor's last build for the viewer that opens next, so a build of other files stays here
  const [state, setState] = files ? [ownState, setOwnState] : [editorState, setEditorState];
  const { t } = useTranslation();

  const previewOrigin = resolvePreviewOrigin(window.location, use(playgroundConfig).previewOrigin);

  const transpile = async (currentFiles: EditorFile[]) => {
    setState({ status: 'building' });
    const inputs: BundlerInput[] = currentFiles.map(editorFileToInput);
    try {
      setState({ bundle: await bundle({ inputs }), status: 'built' });
    } catch (err) {
      setState({
        error:
          err instanceof Error
            ? err
            : new Error(t({ en: 'Unexpected Error', fr: 'Erreur inattendue' }), { cause: err }),
        status: 'error'
      });
    } finally {
      setFilesHash(await hashFiles(currentFiles));
    }
  };

  useInterval(() => {
    const currentFiles = files ?? editorFilesRef.current;
    hashFiles(currentFiles)
      .then((currentHash) => {
        if (currentHash !== filesHash) {
          void transpile(currentFiles);
        }
      })
      .catch(console.error);
  }, refreshInterval);

  const handleSubmit = (data: unknown) => {
    // eslint-disable-next-line no-alert -- the preview has no backend to submit to, so a dialog shows the payload that would be sent
    alert(
      JSON.stringify(
        {
          _message: t({
            en: 'The following data will be submitted',
            fr: 'Les données suivantes seront soumises'
          }),
          data
        },
        null,
        2
      )
    );
  };

  const context = files
    ? { files, indexFilename: resolveIndexFilename(files) }
    : { files: editorFilesRef.current, indexFilename: editorIndexFilename };

  return (
    <div
      className="h-full overflow-y-scroll pr-1.5 lg:pr-3"
      key={key}
      style={{ scrollbarColor: 'var(--muted) var(--background)', scrollbarWidth: 'thin' }}
    >
      {match({ previewOrigin, state })
        .with({ previewOrigin: { status: 'error' } }, ({ previewOrigin }) => (
          <PreviewOriginError reason={previewOrigin.reason} />
        ))
        .with(
          { previewOrigin: { status: 'ok' }, state: { status: 'built' } },
          ({ previewOrigin, state: { bundle } }) => {
            if (previewError?.bundle === bundle) {
              return previewError.stage === 'interpret' ? (
                <CompileErrorFallback context={context} error={previewError.error} />
              ) : (
                <RuntimeErrorFallback context={context} error={previewError.error} />
              );
            }
            return (
              <PreviewFrame
                bundle={bundle}
                previewOrigin={previewOrigin.origin}
                onError={(stage, error) => setPreviewError({ bundle, error, stage })}
                onSubmit={handleSubmit}
              />
            );
          }
        )
        .with({ state: { status: 'error' } }, ({ state }) => <CompileErrorFallback context={context} {...state} />)
        .with({ state: { status: P.union('building', 'initial') } }, () => <Spinner />)
        .exhaustive()}
    </div>
  );
};
