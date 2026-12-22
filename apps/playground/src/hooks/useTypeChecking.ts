import { useEffect } from 'react';

import * as monaco from 'monaco-editor';

import { useEditorErrorSync } from './useEditorErrorSync';
import { useEditorModelSync } from './useEditorModelSync';
import { useRuntime } from './useRuntime';

/** Type-checks the instrument for as long as it can be uploaded, whether or not the editor shows a file. */
export function useTypeChecking() {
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
