import { useEffect, useRef, useState } from 'react';

import { useTheme, useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { useEditorErrorSync } from '@/hooks/useEditorErrorSync';
import { useEditorModelSync } from '@/hooks/useEditorModelSync';
import { useFilesRef } from '@/hooks/useFilesRef';
import { useRuntime } from '@/hooks/useRuntime';
import type { EditorFile } from '@/models/editor-file.model';
import { useAppStore } from '@/store';
import { getImageMIMEType, getModelPath, inferFileType, isBase64EncodedFileType } from '@/utils/file';

import { EditorPanePlaceholder } from './EditorPanePlaceholder';
import { MonacoEditor } from './MonacoEditor';

import type { MonacoEditorType, MonacoType } from './types';

export const EditorPane = () => {
  const selectedFilename = useAppStore((store) => store.selectedFilename);
  const selectedInstrumentId = useAppStore((store) => store.selectedInstrument.id);
  const updateFile = useAppStore((store) => store.updateFile);

  const [theme] = useTheme();
  const [isMounted, setIsMounted] = useState(false);
  const { t } = useTranslation();
  const { libs } = useRuntime('v1');

  const monacoRef = useRef<MonacoType | null>(null);

  const [defaultFile, setDefaultFile] = useState<(EditorFile & { path: string }) | null>(null);
  const filesRef = useFilesRef();

  useEditorModelSync(isMounted ? monacoRef.current : null);
  useEditorErrorSync(isMounted ? monacoRef.current : null);

  useEffect(() => {
    const monaco = monacoRef.current;
    if (!(monaco && isMounted)) {
      return;
    }
    Object.keys(libs).forEach((filename) => {
      const uri = monaco.Uri.parse(filename);
      if (!monaco.editor.getModel(uri)) {
        monaco.typescript.javascriptDefaults.addExtraLib(libs[filename]!, filename);
        monaco.typescript.typescriptDefaults.addExtraLib(libs[filename]!, filename);
        monaco.editor.createModel(libs[filename]!, 'typescript', uri);
      }
    });
  }, [isMounted, libs]);

  useEffect(() => {
    const selectedFile = filesRef.current.find((file) => file.name === selectedFilename);
    if (!selectedFilename) {
      return;
    } else if (!selectedFile) {
      console.error(
        `Failed to find selected filename '${selectedFilename}' from files: ${filesRef.current.map((file) => `'${file.name}'`).join(', ')}`
      );
      return;
    }
    setDefaultFile({
      content: selectedFile.content,
      name: selectedFilename,
      path: getModelPath(selectedInstrumentId, selectedFilename)
    });
  }, [selectedFilename, selectedInstrumentId]);

  const handleEditorDidMount = (_editor: MonacoEditorType, monaco: MonacoType) => {
    monacoRef.current = monaco;
    setIsMounted(true);
  };

  if (!defaultFile) {
    return (
      <EditorPanePlaceholder>{t({ en: 'No File Selected', fr: 'Aucun fichier sélectionné' })}</EditorPanePlaceholder>
    );
  }

  const fileType = inferFileType(defaultFile.name);
  if (!fileType) {
    return (
      <EditorPanePlaceholder>
        {t({
          en: `Error: Invalid file type for "${defaultFile.name}"`,
          fr: `Erreur : Type de fichier invalide pour "${defaultFile.name}"`
        })}
      </EditorPanePlaceholder>
    );
  } else if (fileType === 'asset') {
    if (isBase64EncodedFileType(defaultFile.name)) {
      return (
        <div className="flex h-full w-full items-center justify-center">
          <img
            alt={`Rendering of ${defaultFile.name}`}
            className="h-auto max-w-96"
            src={`data:${getImageMIMEType(defaultFile.name)};base64,${defaultFile.content}`}
          />
        </div>
      );
    }
    return (
      <EditorPanePlaceholder>
        {t({ en: 'Cannot Display Binary Asset', fr: "Impossible d'afficher l'actif binaire" })}
      </EditorPanePlaceholder>
    );
  }

  return (
    <MonacoEditor
      className="h-full min-h-144 w-full"
      defaultLanguage={fileType satisfies 'css' | 'html' | 'javascript' | 'json' | 'typescript'}
      defaultValue={defaultFile.content}
      key={defaultFile.path}
      options={{
        automaticLayout: true,
        codeLens: false,
        colorDecorators: true,
        contextmenu: false,
        fixedOverflowWidgets: true,
        minimap: {
          enabled: false
        },
        quickSuggestions: true,
        quickSuggestionsDelay: 10,
        scrollBeyondLastLine: false,
        showDeprecated: true,
        stickyScroll: {
          enabled: false
        },
        suggest: {
          showDeprecated: false
        },
        suggestOnTriggerCharacters: true,
        tabCompletion: 'on',
        tabSize: 2
      }}
      path={defaultFile.path}
      theme={`odc-${theme}`}
      onChange={(content) => {
        updateFile(defaultFile.name, { content });
      }}
      onMount={handleEditorDidMount}
    />
  );
};
