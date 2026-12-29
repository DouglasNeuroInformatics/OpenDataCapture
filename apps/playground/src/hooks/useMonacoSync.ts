import { useEffect } from 'react';

import * as monaco from 'monaco-editor';

import { useEditorErrorSync } from './useEditorErrorSync';
import { useEditorModelSync } from './useEditorModelSync';
import { useRuntime } from './useRuntime';

/** Keeps monaco and the store in step, and the instrument type-checked, whether or not the editor shows a file. */
export function useMonacoSync() {
  const { libs } = useRuntime('v1');

  useEffect(() => {
    Object.keys(libs).forEach((filename) => {
      const uri = monaco.Uri.parse(filename);
      if (!monaco.editor.getModel(uri)) {
        monaco.typescript.javascriptDefaults.addExtraLib(libs[filename]!, filename);
        monaco.typescript.typescriptDefaults.addExtraLib(libs[filename]!, filename);
        monaco.editor.createModel(libs[filename]!, 'typescript', uri);
      }
    });
  }, [libs]);

  useEditorModelSync(monaco);
  useEditorErrorSync(monaco);
}
