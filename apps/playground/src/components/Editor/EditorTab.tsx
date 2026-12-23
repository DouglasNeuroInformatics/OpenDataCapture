import type { Ref } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { XIcon } from 'lucide-react';

import { useAppStore } from '@/store';

export type EditorTabProps = {
  filename: string;
  onClose: () => void;
  selectButtonRef?: Ref<HTMLButtonElement>;
};

export const EditorTab = ({ filename, onClose, selectButtonRef }: EditorTabProps) => {
  const selectFile = useAppStore((store) => store.selectFile);
  const selectedFilename = useAppStore((store) => store.selectedFilename);
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'flex w-full max-w-56 border-l border-slate-900/10 text-sm last:border-r dark:border-slate-100/25',
        filename === selectedFilename && 'bg-slate-100 shadow-xs dark:bg-slate-700'
      )}
    >
      <button
        aria-current={filename === selectedFilename}
        className="grow truncate py-1.5 pr-10 pl-4 text-left"
        ref={selectButtonRef}
        type="button"
        onClick={() => selectFile(filename)}
      >
        {filename}
      </button>
      <button
        aria-label={t({ en: `Close ${filename}`, fr: `Fermer ${filename}` })}
        className="group pr-4 pl-2"
        type="button"
        onClick={onClose}
      >
        <span className="block rounded-md p-0.5 group-hover:bg-slate-200 dark:group-hover:bg-slate-600">
          <XIcon style={{ height: '14px', width: '14px' }} />
        </span>
      </button>
    </div>
  );
};
