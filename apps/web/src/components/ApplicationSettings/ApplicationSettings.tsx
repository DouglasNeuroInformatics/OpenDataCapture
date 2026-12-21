import { useCallback, useRef, useState } from 'react';
import type React from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { SaveStatus } from '@/components/SaveStatus';
import { SectionTabs } from '@/components/SectionTabs';
import { useUpdateSetupStateMutation } from '@/hooks/useUpdateSetupStateMutation';
import { sortByLabel } from '@/utils/sort-by-label';

import { SETTINGS_TABS } from './tabs';

import type { SettingsTabValue } from './tabs';
import type { AutosaveSetupState } from './types';

const useSetupStateAutosave = () => {
  // A failed autosave belongs beside the control the admin changed, not on the router error boundary.
  const { isPending, mutateAsync } = useUpdateSetupStateMutation({ throwOnError: false });
  const [failedSettings, setFailedSettings] = useState<readonly string[]>([]);
  const [isSavedShown, setIsSavedShown] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // `mutateAsync` is referentially stable across renders, so callbacks that depend on `autosave` stay stable too.
  // Its promise settles for every save, where the callbacks given to `mutate` run only for the latest one.
  const autosave: AutosaveSetupState = useCallback(
    (data) => {
      const settings = Object.keys(data);
      // Only changing a setting again clears its failure. Once the page has gone back to the stored value,
      // nothing else tells the admin their change was lost, so no other save may hide it.
      setFailedSettings((failed) => failed.filter((setting) => !settings.includes(setting)));
      void mutateAsync(data).then(
        () => {
          clearTimeout(savedTimerRef.current);
          setIsSavedShown(true);
          savedTimerRef.current = setTimeout(() => setIsSavedShown(false), 2000);
        },
        () => setFailedSettings((failed) => [...failed, ...settings])
      );
    },
    [mutateAsync]
  );

  const getSaveState = (): React.ComponentProps<typeof SaveStatus>['state'] => {
    if (failedSettings.length > 0) {
      return 'error';
    } else if (isPending) {
      return 'saving';
    }
    return isSavedShown ? 'saved' : 'idle';
  };

  return { autosave, saveState: getSaveState() };
};

type ApplicationSettingsProps = {
  onTabChange: (tab: SettingsTabValue) => void;
  /** Absent for the default tab, which is the first in label order. */
  tab: SettingsTabValue | undefined;
};

export const ApplicationSettings = ({ onTabChange, tab }: ApplicationSettingsProps) => {
  const { t } = useTranslation();
  const { autosave, saveState } = useSetupStateAutosave();

  const tabs = sortByLabel(SETTINGS_TABS.map((entry) => ({ ...entry, label: t(entry.label) })));
  // With no seed, `reduce` returns the first tab typed as present, which `tabs[0]` is not.
  const selectedTab = tab ?? tabs.reduce((first) => first).value;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6" data-testid="application-settings">
      <SectionTabs data-testid="settings-tab" tabs={tabs} value={selectedTab} onValueChange={onTabChange} />
      {/* Every tab stays mounted, so a form not yet saved in one survives a look at another. */}
      {tabs.map((entry) => (
        <div data-testid={`settings-panel-${entry.value}`} hidden={entry.value !== selectedTab} key={entry.value}>
          {entry.saves === 'each-change' ? <entry.Content autosave={autosave} /> : <entry.Content />}
        </div>
      ))}
      <SaveStatus state={saveState} />
    </div>
  );
};
