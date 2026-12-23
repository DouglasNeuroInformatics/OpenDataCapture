import { useEffect } from 'react';

import type { IDisposable } from 'monaco-editor';

import type { MonacoType } from '@/components/Editor/types';
import type { EditorFile } from '@/models/editor-file.model';
import { useAppStore } from '@/store';
import { getModelPath, inferFileType } from '@/utils/file';

type FilesByURI = ReadonlyMap<string, EditorFile>;

/**
 * Keeps monaco's models and the store's files in step, both ways. Every JavaScript and TypeScript file has a
 * model, opened or not, so that it is type-checked; the others get theirs when they are first opened.
 */
export function useEditorModelSync(monaco: MonacoType) {
  useEffect(() => {
    const disposedVersions = new Map<string, number>();
    let recheckLib: IDisposable | null = null;
    let syncedFiles: FilesByURI = new Map();

    /** Monaco checks a file when it changes, and every file when a library does. This library is empty. */
    const recheckFiles = () => {
      recheckLib?.dispose();
      recheckLib = monaco.typescript.typescriptDefaults.addExtraLib('', 'recheck.d.ts');
    };

    // On the models and not on the editor, because Rename Symbol also edits files that no editor shows
    const modelListener = monaco.editor.onDidCreateModel((model) => {
      const file = syncedFiles.get(model.uri.toString());
      if (!file) {
        return;
      }
      // Monaco drops this listener when it disposes the model
      model.onDidChangeContent(({ isFlush }) => {
        // Only setValue flushes a model, and only this hook calls it, with what the store holds already
        if (!isFlush) {
          useAppStore.getState().updateFile(file.name, { content: model.getValue() });
        }
      });
    });

    const syncFiles = (files: FilesByURI) => {
      const previousFiles = syncedFiles;
      // Assigned first, because the listener above looks up each model created below
      syncedFiles = files;
      let isRecheckNeeded = false;
      for (const uri of previousFiles.keys()) {
        if (!files.has(uri)) {
          const model = monaco.editor.getModel(monaco.Uri.parse(uri));
          if (model) {
            disposedVersions.set(uri, model.getVersionId());
            model.dispose();
          }
        }
      }
      for (const [uri, file] of files) {
        if (file === previousFiles.get(uri)) {
          continue;
        }
        const model = monaco.editor.getModel(monaco.Uri.parse(uri));
        if (model) {
          // What is typed in the editor is in its model already, and setting it again would clear the undo history
          if (model.getValue() !== file.content) {
            model.setValue(file.content);
          }
          continue;
        }
        const fileType = inferFileType(file.name);
        if (fileType === 'javascript' || fileType === 'typescript') {
          const createdModel = monaco.editor.createModel(file.content, fileType, monaco.Uri.parse(uri));
          // The language worker would take the new file for the deleted one, and repeat what it reported for that
          if (createdModel.getVersionId() === disposedVersions.get(uri)) {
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
      syncFiles(
        new Map(
          files.map((file) => [monaco.Uri.parse(getModelPath(selectedInstrument.id, file.name)).toString(), file])
        )
      );
    };

    syncStore();
    const unsubscribe = useAppStore.subscribe(syncStore);
    return () => {
      unsubscribe();
      syncFiles(new Map());
      modelListener.dispose();
      recheckLib?.dispose();
    };
  }, [monaco]);
}
