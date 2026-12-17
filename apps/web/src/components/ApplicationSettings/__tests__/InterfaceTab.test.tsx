import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { ActiveLanguages, SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import type { DisplayTimeZone, TableColorMode } from '@opendatacapture/schemas/setup';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InterfaceTab } from '../InterfaceTab';

import type { AutosaveSetupState } from '../types';

import '@/services/i18n';

type SetupStateData = {
  activeLanguages: ActiveLanguages;
  displayTimeZone: DisplayTimeZone;
  seriesCompletionAnimation: SeriesCompletionAnimation;
  tableColorMode: TableColorMode;
};

const mocks = vi.hoisted(() => {
  const state: { setupState: SetupStateData } = {
    setupState: {
      activeLanguages: ['en'],
      displayTimeZone: 'UTC',
      seriesCompletionAnimation: 'confetti',
      tableColorMode: 'tags'
    }
  };
  return {
    autosave: vi.fn<AutosaveSetupState>(),
    state
  };
});

vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({ data: mocks.state.setupState })
}));

const renderTab = () => render(<InterfaceTab autosave={mocks.autosave} />);

const savedData = () => mocks.autosave.mock.calls.map(([data]) => data);

describe('InterfaceTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.setupState = {
      activeLanguages: ['en'],
      displayTimeZone: 'UTC',
      seriesCompletionAnimation: 'confetti',
      tableColorMode: 'tags'
    };
  });

  afterEach(() => {
    cleanup();
    i18n.changeLanguage('en');
  });

  // In French the sorted order differs from the order the settings are written in.
  it('should order the settings by their translated label', () => {
    i18n.changeLanguage('fr');
    renderTab();
    expect(screen.getAllByTestId('settings-section').map((section) => section.firstChild?.textContent)).toStrictEqual([
      'Animation à la fin d’une série',
      'Fuseau horaire',
      'Langues',
      'Texte coloré dans les tableaux'
    ]);
  });

  describe('languages', () => {
    it('should check each active language', () => {
      mocks.state.setupState.activeLanguages = ['en', 'fr'];
      renderTab();
      expect(screen.getByTestId('active-language-en').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByTestId('active-language-es').getAttribute('aria-checked')).toBe('false');
    });

    it('should save an activated language in canonical order, regardless of the order it was clicked', () => {
      mocks.state.setupState.activeLanguages = ['fr'];
      renderTab();
      fireEvent.click(screen.getByTestId('active-language-en'));
      expect(savedData()).toEqual([{ activeLanguages: ['en', 'fr'] }]);
    });

    it('should save the remaining languages when one is deactivated', () => {
      mocks.state.setupState.activeLanguages = ['en', 'fr'];
      renderTab();
      fireEvent.click(screen.getByTestId('active-language-en'));
      expect(savedData()).toEqual([{ activeLanguages: ['fr'] }]);
    });

    it('should not let the only active language be deactivated', () => {
      renderTab();
      expect(screen.getByTestId<HTMLButtonElement>('active-language-en').disabled).toBe(true);
    });

    // In English the sorted order differs from the canonical `LANGUAGES` order, so this one
    // assertion tells a sorted list from an unsorted one.
    it('should list the languages by their translated name, so a long list is scannable', () => {
      renderTab();
      expect(
        [...screen.getByTestId('active-languages').querySelectorAll('label')].map((label) => label.textContent)
      ).toStrictEqual(['English', 'French', 'Spanish']);
    });

    it('should never save an empty language list, even when the stored list repeats its only language', () => {
      mocks.state.setupState.activeLanguages = ['en', 'en'];
      renderTab();
      fireEvent.click(screen.getByTestId('active-language-en'));
      expect(mocks.autosave).not.toHaveBeenCalled();
    });
  });

  it('should show the current time zone and save a change immediately', () => {
    renderTab();
    const select = screen.getByRole('combobox', { name: 'Time Zone' });
    expect(select.textContent).toBe('UTC');
    fireEvent.keyDown(select, { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: 'Local Time' }));
    expect(savedData()).toEqual([{ displayTimeZone: 'local' }]);
  });

  describe('table colors', () => {
    it('should show the saved mode', () => {
      mocks.state.setupState.tableColorMode = 'none';
      renderTab();
      expect(screen.getByTestId('table-color-mode-select').textContent).toContain('Disabled');
    });

    it('should autosave the chosen mode, since the setting has no submit button', () => {
      renderTab();
      fireEvent.keyDown(screen.getByTestId('table-color-mode-select'), { key: 'Enter' });
      fireEvent.click(screen.getByTestId('table-color-mode-option-text'));
      expect(savedData()).toEqual([{ tableColorMode: 'text' }]);
    });
  });

  describe('series completion animation', () => {
    it('should show the animation the instance has saved', () => {
      mocks.state.setupState.seriesCompletionAnimation = 'balloons';
      renderTab();
      expect(screen.getByTestId('series-completion-animation-select').textContent).toContain('Balloons');
    });

    it('should autosave the chosen animation, since the setting has no submit button', () => {
      renderTab();
      fireEvent.keyDown(screen.getByTestId('series-completion-animation-select'), { key: 'Enter' });
      fireEvent.click(screen.getByTestId('series-completion-animation-select-option-fireworks'));
      expect(savedData()).toEqual([{ seriesCompletionAnimation: 'fireworks' }]);
    });

    it('should save turning the celebration off, which is what a study with vulnerable subjects needs', () => {
      renderTab();
      fireEvent.keyDown(screen.getByTestId('series-completion-animation-select'), { key: 'Enter' });
      fireEvent.click(screen.getByTestId('series-completion-animation-select-option-none'));
      expect(savedData()).toEqual([{ seriesCompletionAnimation: 'none' }]);
    });

    it('should explain the setting where an administrator can read it before choosing', () => {
      renderTab();
      const help = screen.getByRole('button', { name: 'What this does' });
      expect(help.closest('section')?.textContent).toContain('Series Completion Animation');
    });

    it('should play the saved animation on the page when the preview is pressed', () => {
      mocks.state.setupState.seriesCompletionAnimation = 'ripple';
      renderTab();
      fireEvent.click(screen.getByTestId('series-completion-animation-preview-button'));
      expect(screen.getByTestId('completion-ripple')).toBeTruthy();
    });
  });
});
