import { useEffect, useRef, useState } from 'react';

import { useNotificationsStore, useOnClickOutside, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { PencilIcon, TrashIcon } from 'lucide-react';

import { useAppStore } from '@/store';

import { ContextMenu } from '../ContextMenu';
import { EditorFileIcon } from './EditorFileIcon';
import { EditorInput } from './EditorInput';

export type EditorFileButtonProps = {
  filename: string;
  isActive: boolean;
  onDelete: () => void;
};

export const EditorFileButton = ({ filename, isActive, onDelete }: EditorFileButtonProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const isRenameChosenRef = useRef(false);
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const indexFilename = useAppStore((store) => store.indexFilename);
  const selectFile = useAppStore((store) => store.selectFile);
  const [displayFilename, setDisplayFilename] = useState(filename);
  const [isRenaming, setIsRenaming] = useState(false);
  const renameFile = useAppStore((store) => store.renameFile);
  const { t } = useTranslation();

  const rename = () => {
    const result = renameFile(filename, displayFilename);
    if (result.status === 'error') {
      addNotification({
        message:
          result.reason === 'already-exists'
            ? t({ en: `File already exists: ${displayFilename}`, fr: `Le fichier existe déjà : ${displayFilename}` })
            : t({
                en: `Unsupported file extension: ${displayFilename}`,
                fr: `Extension de fichier non prise en charge : ${displayFilename}`
              }),
        title: t({ en: 'File Not Renamed', fr: 'Fichier non renommé' }),
        type: 'error'
      });
      setDisplayFilename(filename);
    }
    setIsRenaming(false);
  };

  useOnClickOutside(inputRef, rename);

  useEffect(() => {
    if (isRenaming) {
      inputRef.current?.focus();
    }
  }, [isRenaming]);

  useEffect(() => {
    setDisplayFilename(filename);
  }, [filename]);

  return (
    <ContextMenu>
      <ContextMenu.Trigger asChild>
        <button
          className={cn(
            'flex w-full items-center gap-2 p-2 text-sm',
            isActive && 'bg-slate-100 dark:bg-slate-700',
            filename === indexFilename && 'font-medium'
          )}
          type="button"
          onClick={() => selectFile(filename)}
        >
          <EditorFileIcon filename={displayFilename} />
          <EditorInput
            readOnly={!isRenaming}
            ref={inputRef}
            value={displayFilename}
            onChange={(event) => setDisplayFilename(event.target.value)}
            onKeyUp={(event) => {
              if (event.code === 'Enter') {
                rename();
              }
            }}
          />
        </button>
      </ContextMenu.Trigger>
      <ContextMenu.Content
        className="w-64"
        onCloseAutoFocus={(event) => {
          // The menu takes the focus whenever the mouse moves over it, even while it fades out, so
          // the name becomes editable, and focused, only once the menu is gone.
          if (isRenameChosenRef.current) {
            isRenameChosenRef.current = false;
            event.preventDefault();
            setIsRenaming(true);
          }
        }}
      >
        <ContextMenu.Item
          onSelect={() => {
            onDelete();
          }}
        >
          <TrashIcon />
          <span className="ml-2 text-sm">{t({ en: 'Delete', fr: 'Supprimer' })}</span>
        </ContextMenu.Item>
        <ContextMenu.Item
          onSelect={() => {
            isRenameChosenRef.current = true;
          }}
        >
          <PencilIcon />
          <span className="ml-2 text-sm">{t({ en: 'Rename', fr: 'Renommer' })}</span>
        </ContextMenu.Item>
      </ContextMenu.Content>
    </ContextMenu>
  );
};
