import { useEffect } from 'react';

import type { IDisposable } from 'monaco-editor';

import type { MonacoType } from '@/components/Editor/types';
import type { EditorFile } from '@/models/editor-file.model';
import { useAppStore } from '@/store';
import { getModelPath, inferFileType } from '@/utils/file';

type FilesByPath = ReadonlyMap<string, EditorFile>;

/**
 * Keeps monaco's models in step with the store's files. Every JavaScript and TypeScript file has a model,
 * opened or not, so that it is type-checked; the others get theirs when they are first opened.
 */
export function useEditorModelSync(monaco: MonacoType | null) {
  useEffect(() => {
    if (!monaco) {
      return;
    }
    const disposedVersions = new Map<string, number>();
    let recheckLib: IDisposable | null = null;
    let syncedFiles: FilesByPath = new Map();

    /** Monaco checks a file when it changes, and every file when a library does. This library is empty. */
    const recheckFiles = () => {
      recheckLib?.dispose();
      recheckLib = monaco.typescript.typescriptDefaults.addExtraLib('', 'recheck.d.ts');
    };

    const syncFiles = (files: FilesByPath) => {
      const previousFiles = syncedFiles;
      // Assigned first, because setting the value of the model on screen updates the store, which leads back here
      syncedFiles = files;
      let isRecheckNeeded = false;
      for (const path of previousFiles.keys()) {
        if (!files.has(path)) {
          const model = monaco.editor.getModel(monaco.Uri.parse(path));
          if (model) {
            disposedVersions.set(path, model.getVersionId());
            model.dispose();
          }
        }
      }
      for (const [path, file] of files) {
        if (file === previousFiles.get(path)) {
          continue;
        }
        const uri = monaco.Uri.parse(path);
        const model = monaco.editor.getModel(uri);
        if (model) {
          // What is typed in the editor is in its model already, and setting it again would clear the undo history
          if (model.getValue() !== file.content) {
            model.setValue(file.content);
          }
          continue;
        }
        const fileType = inferFileType(file.name);
        if (fileType === 'javascript' || fileType === 'typescript') {
          const createdModel = monaco.editor.createModel(file.content, fileType, uri);
          // The language worker would take the new file for the deleted one, and repeat what it reported for that
          if (createdModel.getVersionId() === disposedVersions.get(path)) {
            createdModel.setValue(file.content);
          }
          // Add File makes an empty file, and checking what imports it now would report errors that stay once it is filled
          isRecheckNeeded ||= file.content !== '';
        }
      }
      if (isRecheckNeeded) {
        // Each file was checked as its model was created, when the worker did not have the later ones yet
        recheckFiles();
      }
    };

    const syncStore = () => {
      const { files, selectedInstrument } = useAppStore.getState();
      syncFiles(new Map(files.map((file) => [getModelPath(selectedInstrument.id, file.name), file])));
    };

    syncStore();
    const unsubscribe = useAppStore.subscribe(syncStore);
    return () => {
      unsubscribe();
      syncFiles(new Map());
      recheckLib?.dispose();
    };
  }, [monaco]);
}
