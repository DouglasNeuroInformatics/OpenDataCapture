import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { $UpdateSetupStateData } from '@opendatacapture/schemas/setup';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApplicationSettings } from '../ApplicationSettings';

import type { SettingsTabValue } from '../tabs';
import type { AutosaveSetupState } from '../types';

import '@/services/i18n';

const mocks = vi.hoisted(() => ({
  MailTab: vi.fn((_: object) => <div data-testid="mail-tab" />),
  patch: vi.fn<(url: string, data: $UpdateSetupStateData) => Promise<object>>()
}));

vi.mock('axios', () => ({ default: { patch: mocks.patch } }));
vi.mock('../FeaturesTab', () => ({
  FeaturesTab: ({ autosave }: { autosave: AutosaveSetupState }) => (
    <button
      data-testid="features-change"
      type="button"
      onClick={() => autosave({ isExperimentalFeaturesEnabled: true })}
    />
  )
}));
vi.mock('../InterfaceTab', () => ({
  InterfaceTab: ({ autosave }: { autosave: AutosaveSetupState }) => (
    <button data-testid="interface-change" type="button" onClick={() => autosave({ tableColorMode: 'text' })} />
  )
}));
vi.mock('../MailTab', () => ({ MailTab: mocks.MailTab }));
vi.mock('../SubjectIdentificationTab', () => ({ SubjectIdentificationTab: () => null }));

const renderSettings = ({
  onTabChange = vi.fn(),
  tab
}: { onTabChange?: (tab: SettingsTabValue) => void; tab?: SettingsTabValue } = {}) => {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ApplicationSettings tab={tab} onTabChange={onTabChange} />
    </QueryClientProvider>
  );
};

const tabLabels = () => [...screen.getAllByRole('tab')].map((tab) => tab.textContent);

const isShown = (tab: SettingsTabValue) => !screen.getByTestId<HTMLDivElement>(`settings-panel-${tab}`).hidden;

const elapse = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));

/** Makes a change whose save is held, and returns how to complete it either way. */
const makeChange = async (tab: 'features' | 'interface') => {
  const save = Promise.withResolvers<object>();
  mocks.patch.mockReturnValueOnce(save.promise);
  fireEvent.click(screen.getByTestId(`${tab}-change`));
  // React Query notifies observers on a zero-delay timeout.
  await elapse(0);
  return {
    fail: () => {
      save.reject(new Error('Forbidden'));
      return elapse(0);
    },
    succeed: () => {
      save.resolve({});
      return elapse(0);
    }
  };
};

describe('ApplicationSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    i18n.changeLanguage('en');
    vi.useRealTimers();
  });

  describe('tabs', () => {
    // In French the sorted order differs from the order the tabs are written in, so this one
    // assertion tells a sorted list from an unsorted one.
    it('should list the tabs by their translated label, so they read alphabetically in every language', () => {
      i18n.changeLanguage('fr');
      renderSettings();
      expect(tabLabels()).toStrictEqual(['Courriel', 'Fonctionnalités', 'Identification des sujets', 'Interface']);
    });

    // In French the first tab by label is not the first written, so this tells the two orders apart.
    it('should open the first tab in label order when the address names none', () => {
      i18n.changeLanguage('fr');
      renderSettings();
      expect(isShown('mail')).toBe(true);
      expect(isShown('features')).toBe(false);
    });

    it('should open the tab the address names', () => {
      renderSettings({ tab: 'mail' });
      expect(isShown('mail')).toBe(true);
      expect(isShown('features')).toBe(false);
    });

    it('should report the chosen tab rather than switch by itself, so the address holds the choice', () => {
      const onTabChange = vi.fn();
      renderSettings({ onTabChange });
      // Radix tabs activate on mouse down, not click.
      fireEvent.mouseDown(screen.getByTestId('settings-tab-mail'), { button: 0 });
      expect(onTabChange).toHaveBeenCalledWith('mail');
      expect(isShown('features')).toBe(true);
    });

    it('should keep a tab that is not shown mounted, so a form not yet saved survives a look at another tab', () => {
      renderSettings({ tab: 'features' });
      expect(screen.getByTestId('mail-tab')).toBeTruthy();
    });

    it('should give an explicit-save tab no autosave, since it saves through its own button', () => {
      renderSettings();
      expect(mocks.MailTab.mock.lastCall?.[0]).toStrictEqual({});
    });
  });

  describe('autosave', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('should save the change an each-change tab reports', async () => {
      renderSettings({ tab: 'interface' });
      await makeChange('interface');
      expect(mocks.patch).toHaveBeenCalledWith('/v1/setup', { tableColorMode: 'text' });
    });

    it('should show that a change is saving while the request is in flight', async () => {
      renderSettings();
      await makeChange('features');
      expect(screen.getByTestId('save-status-saving')).toBeTruthy();
    });

    it('should confirm a change once it has saved', async () => {
      renderSettings();
      const change = await makeChange('features');
      await change.succeed();
      expect(screen.getByTestId('save-status-saved')).toBeTruthy();
    });

    it('should not confirm a change while another is still saving', async () => {
      renderSettings();
      const first = await makeChange('features');
      const second = await makeChange('interface');
      await first.succeed();
      expect(screen.getByTestId('save-status-saving')).toBeTruthy();
      await second.succeed();
      expect(screen.getByTestId('save-status-saved')).toBeTruthy();
    });

    it('should clear the saved confirmation after two seconds', async () => {
      renderSettings();
      const change = await makeChange('features');
      await change.succeed();
      await elapse(2000);
      expect(screen.queryByTestId('save-status-saved')).toBeNull();
    });

    it('should not let the timer of an earlier save clear the confirmation of a later one', async () => {
      renderSettings();
      const first = await makeChange('features');
      await first.succeed();
      await elapse(1500);
      const second = await makeChange('features');
      await second.succeed();
      await elapse(1000);
      expect(screen.getByTestId('save-status-saved')).toBeTruthy();
    });

    it('should keep a failed save on screen, so the admin knows the change never landed', async () => {
      renderSettings();
      const change = await makeChange('features');
      await change.fail();
      await elapse(10_000);
      expect(screen.getByTestId('save-status-error')).toBeTruthy();
    });

    it('should keep a failed save on screen when a later save succeeds, so the earlier change is not reported as saved', async () => {
      renderSettings();
      const failed = await makeChange('features');
      await failed.fail();
      const saved = await makeChange('interface');
      await saved.succeed();
      expect(screen.getByTestId('save-status-error')).toBeTruthy();
    });

    it('should not let a save already queued for the same setting hide a failure, before the admin can see it', async () => {
      renderSettings();
      const first = await makeChange('features');
      const second = await makeChange('features');
      await first.fail();
      expect(screen.getByTestId('save-status-error')).toBeTruthy();
      await second.succeed();
      expect(screen.getByTestId('save-status-error')).toBeTruthy();
    });

    it('should clear a failure once the admin changes that setting again and it saves', async () => {
      renderSettings();
      const failed = await makeChange('features');
      await failed.fail();
      const retry = await makeChange('features');
      expect(screen.getByTestId('save-status-saving')).toBeTruthy();
      await retry.succeed();
      expect(screen.getByTestId('save-status-saved')).toBeTruthy();
    });
  });
});
