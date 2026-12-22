import { useRef, useState } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { extractInputFileExtension } from '@opendatacapture/instrument-bundler';
import { Columns3Icon, FilePlusIcon, FileUpIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';

import { useAppStore } from '@/store';
import { isImageLikeFileExtension } from '@/utils/file';
import { loadEditorFilesFromNative } from '@/utils/load';

import { FileUploadDialog } from '../FileUploadDialog';
import { DeleteFileDialog } from './DeleteFileDialog';
import { EditorAddFileButton } from './EditorAddFileButton';
import { EditorButton } from './EditorButton';
import { EditorFileButton } from './EditorFileButton';
import { EditorPane } from './EditorPane';
import { EditorPanePlaceholder } from './EditorPanePlaceholder';
import { EditorTab } from './EditorTab';

import './setup';

export const Editor = () => {
  const [isAddingFile, setIsAddingFile] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [isFileUploadDialogOpen, setIsFileUploadDialogOpen] = useState(false);
  const [isDeleteFileDialogOpen, setIsDeleteFileDialogOpen] = useState(false);
  const { t } = useTranslation();

  const addFile = useAppStore((store) => store.addFile);
  const addFiles = useAppStore((store) => store.addFiles);
  const closeFile = useAppStore((store) => store.closeFile);
  const openFilenames = useAppStore((store) => store.openFilenames);
  const filenames = useAppStore(
    useShallow((store) => {
      return store.files
        .map((file) => file.name)
        .toSorted((a, b) => {
          if (a === store.indexFilename) {
            return -1;
          } else if (b === store.indexFilename) {
            return 1;
          }
          const aIsImgLike = isImageLikeFileExtension(a);
          const bIsImgLike = isImageLikeFileExtension(b);
          if (aIsImgLike && !bIsImgLike) {
            return 1;
          } else if (bIsImgLike && !aIsImgLike) {
            return -1;
          }
          return a.localeCompare(b);
        });
    })
  );

  const selectedFilename = useAppStore((store) => store.selectedFilename);
  const deleteFilenameRef = useRef<null | string>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement | null>());
  const viewFilesRef = useRef<HTMLButtonElement>(null);

  const closeTab = (filename: string) => {
    const index = openFilenames.indexOf(filename);
    const neighbour = openFilenames[index + 1] ?? openFilenames[index - 1];
    closeFile(filename);
    // The button that was pressed goes away with its tab, and would leave the focus on the page itself
    const nextFilename = filename === selectedFilename ? useAppStore.getState().selectedFilename : neighbour;
    (nextFilename ? tabRefs.current.get(nextFilename) : viewFilesRef.current)?.focus();
  };

  return (
    <div className="flex h-full w-full flex-col border border-r-0 bg-slate-50 dark:bg-slate-800">
      <div className="flex w-full border-b">
        <EditorButton
          icon={<Columns3Icon />}
          ref={viewFilesRef}
          tip={t({ en: 'View Files', fr: 'Voir les fichiers' })}
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        />
        <EditorButton
          icon={<FilePlusIcon />}
          tip={t({ en: 'Add File', fr: 'Ajouter un fichier' })}
          onClick={() => {
            setIsSidebarOpen(true);
            setIsAddingFile(true);
          }}
        />
        <EditorButton
          icon={<FileUpIcon />}
          tip={t({ en: 'Upload Files', fr: 'Téléverser des fichiers' })}
          onClick={() => {
            setIsFileUploadDialogOpen(true);
          }}
        />
        {openFilenames.map((filename) => (
          <EditorTab
            filename={filename}
            key={filename}
            selectButtonRef={(element) => void tabRefs.current.set(filename, element)}
            onClose={() => closeTab(filename)}
          />
        ))}
      </div>
      <div className="flex h-full overflow-hidden">
        <motion.div
          animate={{ width: isSidebarOpen ? 320 : 0 }}
          className="h-full shrink-0 overflow-scroll border-r border-slate-900/10 shadow-xs dark:border-slate-100/25"
          initial={{ width: 0 }}
        >
          <div className="h-full w-full">
            {filenames.map((filename) => (
              <EditorFileButton
                filename={filename}
                isActive={filename === selectedFilename && !isAddingFile}
                key={filename}
                onDelete={() => {
                  deleteFilenameRef.current = filename;
                  setIsDeleteFileDialogOpen(true);
                }}
              />
            ))}
            {isAddingFile && (
              <EditorAddFileButton
                onBlur={() => setIsAddingFile(false)}
                onSubmit={(filename) => {
                  const ext = extractInputFileExtension(filename);
                  if (ext) {
                    addFile({
                      content: '',
                      name: filename
                    });
                  }
                  setIsAddingFile(false);
                }}
              />
            )}
          </div>
        </motion.div>
        {openFilenames.length ? (
          <EditorPane />
        ) : (
          <EditorPanePlaceholder>
            {t({ en: 'No File Selected', fr: 'Aucun fichier sélectionné' })}
          </EditorPanePlaceholder>
        )}
      </div>
      <DeleteFileDialog
        filename={deleteFilenameRef.current}
        isOpen={isDeleteFileDialogOpen}
        setIsOpen={setIsDeleteFileDialogOpen}
      />
      <FileUploadDialog
        accept={{
          'application/json': ['.json'],
          'audio/mpeg': ['.mp3'],
          'image/jpeg': ['.jpg', '.jpeg'],
          'image/png': ['.png'],
          'image/webp': ['.webp'],
          'text/css': ['.css'],
          'text/html': ['.html'],
          'text/plain': ['.js', '.jsx', '.ts', '.tsx'],
          'video/mp4': ['.mp4']
        }}
        isOpen={isFileUploadDialogOpen}
        setIsOpen={setIsFileUploadDialogOpen}
        title={t({ en: 'Upload Files', fr: 'Téléverser des fichiers' })}
        onSubmit={async (files) => {
          const editorFiles = await loadEditorFilesFromNative(files);
          addFiles(editorFiles);
          setIsFileUploadDialogOpen(false);
        }}
        onValidate={(files: File[]) => {
          for (const file of files) {
            if (filenames.includes(file.name)) {
              return {
                message: t({ en: `File already exists: ${file.name}`, fr: `Le fichier existe déjà : ${file.name}` }),
                result: 'error'
              };
            }
          }
          return { result: 'success' };
        }}
      />
    </div>
  );
};
