import { useEffect } from 'react';

import type { MonacoType } from '@/components/Editor/types';
import { useAppStore } from '@/store';
import type { AppStore, EditorError } from '@/store/types';
import { getModelPath } from '@/utils/file';

const TYPE_CHECKED_MARKER_OWNERS: string[] = ['javascript', 'typescript'];

/**
 * Markers are keyed by model, and monaco holds models the instrument does not own: the runtime
 * declarations and `globals.d.ts`. Asking file by file is what keeps those out of the result.
 */
const collectEditorErrors = (
  monaco: MonacoType,
  { files, selectedInstrument }: Pick<AppStore, 'files' | 'selectedInstrument'>
): EditorError[] => {
  return files.flatMap(({ name: filename }) => {
    return monaco.editor
      .getModelMarkers({ resource: monaco.Uri.parse(getModelPath(selectedInstrument.id, filename)) })
      .filter(
        (marker) => marker.severity === monaco.MarkerSeverity.Error && TYPE_CHECKED_MARKER_OWNERS.includes(marker.owner)
      )
      .map((marker) => ({ filename, line: marker.startLineNumber, message: marker.message }));
  });
};

export function useEditorErrorSync(monaco: MonacoType | null) {
  const setEditorErrors = useAppStore((store) => store.setEditorErrors);
  useEffect(() => {
    if (!monaco) {
      return;
    }
    const refresh = () => {
      setEditorErrors(collectEditorErrors(monaco, useAppStore.getState()));
    };
    refresh();
    const markersListener = monaco.editor.onDidChangeMarkers(refresh);
    const unsubscribeFromFiles = useAppStore.subscribe((store) => store.files, refresh);
    return () => {
      markersListener.dispose();
      unsubscribeFromFiles();
      setEditorErrors([]);
    };
  }, [monaco]);
}
