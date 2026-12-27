import React, { useRef } from 'react';

import { Button } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { RefreshCwIcon } from 'lucide-react';
import { match } from 'ts-pattern';

import { Dropzone } from './Dropzone';
import { ErrorBox } from './ErrorBox';
import {
  createFileInstrumentContentStore,
  FileInstrumentContentStoreContext,
  selectIsSubmitted,
  useFileInstrumentContentStore
} from './store';
import { UploadProgressBar } from './UploadProgressBar';

import type { FileInstrumentContentProps } from './types';

const _FileInstrumentContent: React.FC = () => {
  const actions = useFileInstrumentContentStore((store) => store.actions);
  const fileGroups = useFileInstrumentContentStore((store) => store.props.instrument.content.fileGroups);
  const isReading = useFileInstrumentContentStore((store) => store.readingGroups.length > 0);
  const isSubmitted = useFileInstrumentContentStore(selectIsSubmitted);
  const status = useFileInstrumentContentStore((store) => store.status);

  const { t } = useTranslation();

  return (
    <div className="mx-auto mt-6 flex w-full flex-col gap-12">
      <div className="flex flex-col gap-12" inert={status !== 'READY'}>
        {fileGroups.map((_, index) => (
          <Dropzone index={index} key={index} />
        ))}
      </div>
      <div className="flex flex-col gap-6">
        {match(status)
          .with('PENDING', () => <UploadProgressBar />)
          .with('FAILED', () => (
            <ErrorBox
              issues={[
                t({
                  en: 'Submit again to retry with the same files. To choose other files, leave this page and start the instrument again.',
                  es: 'Vuelva a enviar para reintentar con los mismos archivos. Para elegir otros, salga de esta página e inicie el instrumento de nuevo.',
                  fr: "Soumettez à nouveau pour réessayer avec les mêmes fichiers. Pour en choisir d'autres, quittez cette page et recommencez l'instrument."
                })
              ]}
              title={t({
                en: 'Something Went Wrong',
                es: 'Algo salió mal',
                fr: "Une erreur s'est produite"
              })}
            />
          ))
          .otherwise(() => null)}
        <Button
          className="flex items-center gap-2"
          disabled={isReading || isSubmitted}
          type="button"
          variant="primary"
          onClick={() => void actions.submit()}
        >
          {t('libui.form.submit')}
          {status === 'PENDING' && <RefreshCwIcon className="animate-spin" />}
        </Button>
      </div>
    </div>
  );
};

export const FileInstrumentContent: React.FC<FileInstrumentContentProps> = (props) => {
  const storeRef = useRef(createFileInstrumentContentStore(props));
  return (
    <FileInstrumentContentStoreContext.Provider value={{ store: storeRef.current }}>
      <_FileInstrumentContent />
    </FileInstrumentContentStoreContext.Provider>
  );
};
